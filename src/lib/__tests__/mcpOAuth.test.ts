import { describe, expect, it } from 'vitest';

import {
  buildProtectedResourceMetadata,
  buildWwwAuthenticate,
  checkOAuthAccessClaims,
  decodeJwtPayload,
  isProtectedResourceMetadataPath,
  isSuperAdminLike,
  readBearer,
} from '../../../supabase/functions/_shared/mcp_oauth';

const SUPABASE_URL = 'https://ref.supabase.co';
const NOW = Date.UTC(2026, 11, 17, 12);

function fakeJwt(payload: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'ES256', typ: 'JWT' })}.${encode(payload)}.assinatura`;
}

const validClaims = {
  iss: `${SUPABASE_URL}/auth/v1`,
  aud: 'authenticated',
  role: 'authenticated',
  sub: 'user-1',
  exp: NOW / 1000 + 3600,
  client_id: 'client-1',
};

describe('metadados de recurso protegido', () => {
  it('aponta o Supabase Auth como servidor de autorização do recurso /functions/v1/mcp', () => {
    expect(buildProtectedResourceMetadata(`${SUPABASE_URL}/`)).toMatchObject({
      resource: `${SUPABASE_URL}/functions/v1/mcp`,
      authorization_servers: [`${SUPABASE_URL}/auth/v1`],
      bearer_methods_supported: ['header'],
    });
  });

  it('reconhece o caminho com e sem prefixo da função', () => {
    expect(isProtectedResourceMetadataPath('/mcp/.well-known/oauth-protected-resource')).toBe(true);
    expect(isProtectedResourceMetadataPath('/functions/v1/mcp/.well-known/oauth-protected-resource/')).toBe(true);
    expect(isProtectedResourceMetadataPath('/.well-known/oauth-protected-resource/functions/v1/mcp')).toBe(true);
    expect(isProtectedResourceMetadataPath('/mcp')).toBe(false);
  });

  it('monta o WWW-Authenticate com resource_metadata', () => {
    expect(buildWwwAuthenticate(SUPABASE_URL)).toBe(
      `Bearer resource_metadata="${SUPABASE_URL}/functions/v1/mcp/.well-known/oauth-protected-resource"`,
    );
    expect(buildWwwAuthenticate(SUPABASE_URL, 'invalid_token', 'Token "ilegível"')).toContain('error="invalid_token", error_description="Token ilegivel"');
  });
});

describe('readBearer', () => {
  it('separa o token pessoal do JWT OAuth', () => {
    const pessoal = `siages_mcp_${'a'.repeat(64)}`;
    expect(readBearer(`Bearer ${pessoal}`)).toEqual({ kind: 'siages_mcp', token: pessoal });
    expect(readBearer('Bearer aaa.bbb.ccc')).toEqual({ kind: 'oauth', token: 'aaa.bbb.ccc' });
    expect(readBearer('Bearer qualquer-coisa')).toBeNull();
    expect(readBearer(null)).toBeNull();
  });
});

describe('checkOAuthAccessClaims', () => {
  it('aceita token OAuth do Supabase Auth com client_id', () => {
    const claims = decodeJwtPayload(fakeJwt(validClaims));
    expect(checkOAuthAccessClaims(claims, SUPABASE_URL, NOW)).toEqual({ ok: true, userId: 'user-1', clientId: 'client-1' });
  });

  it('recusa sessão comum do site (sem client_id)', () => {
    const { client_id: _ignored, ...semCliente } = validClaims;
    expect(checkOAuthAccessClaims(semCliente, SUPABASE_URL, NOW).ok).toBe(false);
  });

  it('recusa emissor diferente, expirado ou papel anônimo', () => {
    expect(checkOAuthAccessClaims({ ...validClaims, iss: 'https://outro.supabase.co/auth/v1' }, SUPABASE_URL, NOW).ok).toBe(false);
    expect(checkOAuthAccessClaims({ ...validClaims, exp: NOW / 1000 - 1 }, SUPABASE_URL, NOW).ok).toBe(false);
    expect(checkOAuthAccessClaims({ ...validClaims, role: 'anon' }, SUPABASE_URL, NOW).ok).toBe(false);
    expect(checkOAuthAccessClaims(decodeJwtPayload('nao.e.jwt'), SUPABASE_URL, NOW).ok).toBe(false);
  });
});

describe('isSuperAdminLike', () => {
  it('segue o mesmo critério do frontend', () => {
    expect(isSuperAdminLike('outro@ifrn.edu.br', { role: 'superadmin' })).toBe(true);
    expect(isSuperAdminLike('outro@ifrn.edu.br', {})).toBe(false);
  });
});
