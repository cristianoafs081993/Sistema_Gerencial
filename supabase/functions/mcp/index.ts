import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

import {
  JSON_RPC_ERRORS,
  dispatchMcpMessage,
  isCachedSessionFresh,
  isMcpTokenUsable,
  readMcpBearerToken,
  type McpTokenRow,
} from '../_shared/mcp_protocol.ts';
import { MCP_TOOLS, type McpContext } from './tools.ts';

// Servidor MCP do SIAGES (fase 1, somente leitura).
// Transporte streamable HTTP sem estado: cada POST traz uma mensagem JSON-RPC e recebe um JSON.
// Autenticação: token pessoal `siages_mcp_...` (RPC create_mcp_token) no cabeçalho Authorization.
// O token é trocado por uma sessão Supabase do próprio dono (magic link gerado no servidor, como em
// extension-session-handoff), e as tools leem com esse JWT: a RLS do site vale igual aqui.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, x-client-info, apikey',
  'Access-Control-Expose-Headers': 'mcp-protocol-version',
};

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  });
}

function unauthorized(message: string) {
  return json(
    { jsonrpc: '2.0', id: null, error: { code: -32001, message } },
    401,
    { 'WWW-Authenticate': 'Bearer realm="siages-mcp", error="invalid_token"' },
  );
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

type AuthResult =
  | { ok: true; ctx: McpContext; tokenId: string }
  | { ok: false; response: Response };

async function mintUserSession(admin: SupabaseClient, supabaseUrl: string, anonKey: string, email: string) {
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const hashedToken = linkData?.properties?.hashed_token;
  if (linkError || !hashedToken) throw new Error(`generateLink falhou: ${linkError?.message || 'sem token'}`);

  const anon = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: hashedToken });
  const session = data?.session;
  if (error || !session?.access_token) throw new Error(`verifyOtp falhou: ${error?.message || 'sem sessão'}`);

  const expiresAt = session.expires_at
    ? new Date(session.expires_at * 1000).toISOString()
    : new Date(Date.now() + 55 * 60 * 1000).toISOString();
  return { accessToken: session.access_token, expiresAt };
}

async function authenticate(req: Request): Promise<AuthResult> {
  const token = readMcpBearerToken(req.headers.get('Authorization'));
  if (!token) return { ok: false, response: unauthorized('Envie o token pessoal do SIAGES (siages_mcp_...) como Bearer.') };

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return { ok: false, response: json({ error: 'Função sem configuração do Supabase.' }, 500) };
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: tokenRow, error: tokenError } = await admin
    .from('mcp_access_tokens')
    .select('id,user_id,expires_at,revoked_at')
    .eq('token_hash', await sha256Hex(token))
    .maybeSingle();
  if (tokenError) {
    console.error('Falha ao validar token MCP:', tokenError);
    return { ok: false, response: json({ error: 'Erro ao validar o token.' }, 500) };
  }
  if (!isMcpTokenUsable(tokenRow as McpTokenRow | null)) return { ok: false, response: unauthorized('Token inválido, expirado ou revogado.') };
  const row = tokenRow as McpTokenRow;

  const { data: userData, error: userError } = await admin.auth.admin.getUserById(row.user_id);
  const user = userData?.user;
  if (userError || !user) return { ok: false, response: unauthorized('Usuário do token não existe mais.') };
  const bannedUntil = (user as { banned_until?: string | null }).banned_until;
  if (bannedUntil && new Date(bannedUntil).getTime() > Date.now()) return { ok: false, response: unauthorized('Conta bloqueada.') };
  if (!user.email) return { ok: false, response: json({ error: 'A conta não tem e-mail para abrir sessão.' }, 400) };

  const { data: cached } = await admin.from('mcp_session_cache').select('access_token,expires_at').eq('token_id', row.id).maybeSingle();
  let accessToken = cached && isCachedSessionFresh(cached.expires_at as string) ? cached.access_token as string : '';

  if (!accessToken) {
    try {
      const session = await mintUserSession(admin, supabaseUrl, anonKey, user.email.toLowerCase());
      accessToken = session.accessToken;
      await admin.from('mcp_session_cache').upsert({
        token_id: row.id,
        access_token: session.accessToken,
        expires_at: session.expiresAt,
        updated_at: new Date().toISOString(),
      });
    } catch (error) {
      console.error('Falha ao abrir sessão MCP:', error);
      return { ok: false, response: json({ error: 'Não foi possível abrir a sessão do usuário.' }, 500) };
    }
  }

  // Sem await: last_used_at é informativo e não deve atrasar a resposta.
  admin.from('mcp_access_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', row.id).then(({ error }) => {
    if (error) console.error('Falha ao atualizar last_used_at:', error);
  });

  const userDb = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  return {
    ok: true,
    tokenId: row.id,
    ctx: {
      userDb,
      adminDb: admin,
      userId: user.id,
      email: user.email,
      appMetadata: (user.app_metadata || {}) as Record<string, unknown>,
    },
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  // Sem stream SSE iniciado pelo servidor nem sessão para encerrar.
  if (req.method === 'GET' || req.method === 'DELETE') {
    return new Response(null, { status: 405, headers: { ...corsHeaders, Allow: 'POST, OPTIONS' } });
  }
  if (req.method !== 'POST') return json({ error: 'Método não suportado' }, 405);

  let message: unknown;
  try {
    message = await req.json();
  } catch {
    return json({ jsonrpc: '2.0', id: null, error: { code: JSON_RPC_ERRORS.parse, message: 'JSON inválido.' } }, 400);
  }
  if (Array.isArray(message)) {
    return json({ jsonrpc: '2.0', id: null, error: { code: JSON_RPC_ERRORS.invalidRequest, message: 'Lotes JSON-RPC não são suportados.' } }, 400);
  }

  const auth = await authenticate(req);
  if (!auth.ok) return auth.response;
  const { ctx, tokenId } = auth;

  const response = await dispatchMcpMessage(message, {
    tools: MCP_TOOLS,
    ctx,
    onToolCall: async (event) => {
      const { error } = await ctx.adminDb.from('mcp_audit_log').insert({
        user_id: ctx.userId,
        token_id: tokenId,
        method: event.method,
        tool: event.tool,
        arguments: event.arguments,
        ok: event.ok,
        error: event.error,
        duration_ms: Math.round(event.durationMs),
      });
      if (error) throw error;
    },
  });

  if (response === null) return new Response(null, { status: 202, headers: corsHeaders });
  return json(response);
});
