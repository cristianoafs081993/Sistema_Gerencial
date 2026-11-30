import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getUser: vi.fn() }, from: vi.fn() } }));

import { AUDITED_LOGIN_STORAGE_KEY, claimLoginAudit, getAuthSessionKey } from '@/services/auditLog';

function token(claims: Record<string, unknown>) {
  const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256' })}.${encode(claims)}.assinatura`;
}

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v), values };
}

describe('auditoria de login', () => {
  it('le o session_id estavel do JWT do Supabase', () => {
    expect(getAuthSessionKey(token({ sub: 'u', session_id: 'sessao-1' }))).toBe('sessao-1');
    expect(getAuthSessionKey(token({ sub: 'u' }))).toBeNull();
    expect(getAuthSessionKey('invalido')).toBeNull();
    expect(getAuthSessionKey(null)).toBeNull();
  });

  it('audita uma vez por login, nao a cada recarga ou aba nova', () => {
    const storage = memoryStorage();
    expect(claimLoginAudit('sessao-1', storage)).toBe(true);
    expect(claimLoginAudit('sessao-1', storage)).toBe(false); // recarga / outra aba / token renovado
    expect(storage.values.get(AUDITED_LOGIN_STORAGE_KEY)).toBe('sessao-1');
    expect(claimLoginAudit('sessao-2', storage)).toBe(true); // novo login
  });

  it('sem session_id ou sem armazenamento, prefere auditar a perder o login', () => {
    expect(claimLoginAudit(null, memoryStorage())).toBe(true);
    const broken = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => undefined };
    expect(claimLoginAudit('sessao-1', broken)).toBe(true);
  });
});
