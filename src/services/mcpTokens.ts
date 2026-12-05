import { getSupabaseEnv } from '@/lib/env';
import { supabase } from '@/lib/supabase';

export type McpToken = {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export type CreatedMcpToken = { id: string; token: string; tokenPrefix: string; expiresAt: string };

type McpTokenRow = {
  id: string;
  name: string;
  token_prefix: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

export function mcpServerUrl() {
  return `${getSupabaseEnv().url.replace(/\/$/, '')}/functions/v1/mcp`;
}

export function mcpTokenStatus(token: Pick<McpToken, 'expiresAt' | 'revokedAt'>, nowMs = Date.now()): 'ativo' | 'expirado' | 'revogado' {
  if (token.revokedAt) return 'revogado';
  return Date.parse(token.expiresAt) > nowMs ? 'ativo' : 'expirado';
}

/** Comando para conectar o Claude Code ao servidor MCP do SIAGES. */
export function buildClaudeCodeCommand(url: string, token: string) {
  return `claude mcp add --transport http siages ${url} --header "Authorization: Bearer ${token}"`;
}

export async function listMcpTokens(): Promise<McpToken[]> {
  const { data, error } = await supabase
    .from('mcp_access_tokens')
    .select('id,name,token_prefix,created_at,expires_at,last_used_at,revoked_at')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data || []) as McpTokenRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    tokenPrefix: row.token_prefix,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
  }));
}

export async function createMcpToken(name: string, validDays: number): Promise<CreatedMcpToken> {
  const { data, error } = await supabase.rpc('create_mcp_token', { token_name: name.trim(), valid_days: validDays });
  if (error) throw new Error(error.message);
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; token: string; token_prefix: string; expires_at: string } | null;
  if (!row?.token) throw new Error('O servidor não devolveu o token.');
  return { id: row.id, token: row.token, tokenPrefix: row.token_prefix, expiresAt: row.expires_at };
}

export async function revokeMcpToken(id: string) {
  const { error } = await supabase.rpc('revoke_mcp_token', { target_id: id });
  if (error) throw new Error(error.message);
}
