// Login OAuth do servidor MCP do SIAGES.
//
// O servidor de autorização é o próprio Supabase Auth (OAuth 2.1 com PKCE, registro dinâmico de
// cliente e tela de consentimento em /oauth/consentimento no SIAGES). Aqui fica só o papel de
// "servidor de recurso" da especificação MCP: publicar os metadados de recurso protegido (RFC 9728),
// responder 401 apontando para eles e reconhecer o access token que o Supabase Auth emitiu.
// Sem dependência do runtime Deno: o arquivo é testado pelo Vitest.

import { MCP_TOKEN_PATTERN } from './mcp_protocol.ts';

export const MCP_FUNCTION_PATH = '/functions/v1/mcp';
export const PROTECTED_RESOURCE_METADATA_SUFFIX = '/.well-known/oauth-protected-resource';
/** Escopos padrão do Supabase Auth; não existem escopos próprios do SIAGES. */
export const MCP_OAUTH_SCOPES = ['openid', 'email', 'profile'] as const;

export type BearerKind = 'siages_mcp' | 'oauth';

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, '');
}

/** URL pública do servidor MCP (o "resource" que o Claude e o ChatGPT conhecem). */
export function mcpResourceUrl(supabaseUrl: string) {
  return `${trimTrailingSlash(supabaseUrl)}${MCP_FUNCTION_PATH}`;
}

export function authIssuerUrl(supabaseUrl: string) {
  return `${trimTrailingSlash(supabaseUrl)}/auth/v1`;
}

export function protectedResourceMetadataUrl(supabaseUrl: string) {
  return `${mcpResourceUrl(supabaseUrl)}${PROTECTED_RESOURCE_METADATA_SUFFIX}`;
}

/**
 * A Edge Function recebe o caminho com o nome da função na frente (/mcp/...), e o gateway pode
 * repassar o prefixo /functions/v1. Basta olhar o final do caminho.
 */
export function isProtectedResourceMetadataPath(pathname: string) {
  const path = trimTrailingSlash(pathname);
  return path.endsWith(PROTECTED_RESOURCE_METADATA_SUFFIX) || path.endsWith(`${PROTECTED_RESOURCE_METADATA_SUFFIX}${MCP_FUNCTION_PATH}`);
}

export function buildProtectedResourceMetadata(supabaseUrl: string) {
  return {
    resource: mcpResourceUrl(supabaseUrl),
    authorization_servers: [authIssuerUrl(supabaseUrl)],
    scopes_supported: [...MCP_OAUTH_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'SIAGES',
  };
}

/** Cabeçalho HTTP só aceita ASCII: tira acentos e aspas. */
function quote(value: string) {
  const ascii = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '');
  return `"${ascii}"`;
}

export function buildWwwAuthenticate(supabaseUrl: string, error?: 'invalid_token' | 'insufficient_scope', description?: string) {
  const parts = [`resource_metadata=${quote(protectedResourceMetadataUrl(supabaseUrl))}`];
  if (error) parts.push(`error=${quote(error)}`);
  if (description) parts.push(`error_description=${quote(description)}`);
  return `Bearer ${parts.join(', ')}`;
}

/** Lê o Bearer do cabeçalho e diz se é o token pessoal (siages_mcp_) ou um access token OAuth (JWT). */
export function readBearer(header: string | null): { kind: BearerKind; token: string } | null {
  const match = /^Bearer\s+(\S+)$/i.exec(String(header || '').trim());
  if (!match) return null;
  const token = match[1];
  if (MCP_TOKEN_PATTERN.test(token)) return { kind: 'siages_mcp', token };
  if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return { kind: 'oauth', token };
  return null;
}

/** Decodifica o payload de um JWT sem verificar a assinatura (a verificação é feita pelo Supabase Auth). */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const segment = token.split('.')[1];
  if (!segment) return null;
  try {
    const base64 = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export type OAuthClaimsCheck =
  | { ok: true; userId: string; clientId: string }
  | { ok: false; reason: string };

/**
 * Confere as claims de um access token OAuth do Supabase Auth. Uma sessão comum do site não tem
 * `client_id` e é recusada: o MCP só aceita tokens emitidos para um cliente OAuth.
 */
export function checkOAuthAccessClaims(claims: Record<string, unknown> | null, supabaseUrl: string, nowMs = Date.now()): OAuthClaimsCheck {
  if (!claims) return { ok: false, reason: 'Token ilegível.' };
  if (claims.iss !== authIssuerUrl(supabaseUrl)) return { ok: false, reason: 'Token de outro emissor.' };
  const aud = claims.aud;
  const audiences = Array.isArray(aud) ? aud : [aud];
  if (!audiences.includes('authenticated')) return { ok: false, reason: 'Token sem a audiência esperada.' };
  if (claims.role !== 'authenticated') return { ok: false, reason: 'Token sem papel de usuário.' };
  const exp = typeof claims.exp === 'number' ? claims.exp : 0;
  if (exp * 1000 <= nowMs) return { ok: false, reason: 'Token expirado.' };
  if (typeof claims.sub !== 'string' || !claims.sub) return { ok: false, reason: 'Token sem usuário.' };
  if (typeof claims.client_id !== 'string' || !claims.client_id) {
    return { ok: false, reason: 'Use o login OAuth do conector ou o token pessoal do SIAGES (siages_mcp_...).' };
  }
  return { ok: true, userId: claims.sub, clientId: claims.client_id };
}

/** Mesmo critério de src/lib/authz.ts (isSuperAdminUser). */
export function isSuperAdminLike(email: string | null | undefined, appMetadata: Record<string, unknown> | null | undefined) {
  if (String(email || '').trim().toLowerCase() === 'cristiano.cnrn@gmail.com') return true;
  return appMetadata?.role === 'superadmin' || appMetadata?.is_superadmin === true;
}
