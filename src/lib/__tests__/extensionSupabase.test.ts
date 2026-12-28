import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createExtensionTokenAwareFetch,
  getExtensionAccessToken,
  setExtensionAccessToken,
} from '@/lib/extensionSupabase';

describe('extensionSupabase token-aware fetch', () => {
  const anonKey = 'anon-key-test';

  afterEach(() => {
    setExtensionAccessToken(null);
  });

  it('injeta o JWT efemero da extensao quando a chamada sairia com a anon key', async () => {
    const baseFetch = vi.fn(async () => new Response('[]', { status: 200 }));
    const wrapped = createExtensionTokenAwareFetch(baseFetch as unknown as typeof fetch, anonKey);
    setExtensionAccessToken('ext-jwt-abc');

    await wrapped('https://example.supabase.co/rest/v1/empenhos?select=*', {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    });

    const [, init] = baseFetch.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ext-jwt-abc');
    expect(getExtensionAccessToken()).toBe('ext-jwt-abc');
  });

  it('preserva o token de uma sessao web real e nunca altera chamadas de /auth/v1/', async () => {
    const baseFetch = vi.fn(async () => new Response('{}', { status: 200 }));
    const wrapped = createExtensionTokenAwareFetch(baseFetch as unknown as typeof fetch, anonKey);
    setExtensionAccessToken('ext-jwt-abc');

    await wrapped('https://example.supabase.co/rest/v1/empenhos', {
      headers: { Authorization: 'Bearer web-session-jwt' },
    });
    await wrapped('https://example.supabase.co/auth/v1/user', {
      headers: { Authorization: `Bearer ${anonKey}` },
    });

    const [, firstInit] = baseFetch.mock.calls[0] as [string, RequestInit];
    const [, secondInit] = baseFetch.mock.calls[1] as [string, RequestInit];
    expect(new Headers(firstInit.headers).get('Authorization')).toBe('Bearer web-session-jwt');
    expect(new Headers(secondInit.headers).get('Authorization')).toBe(`Bearer ${anonKey}`);
  });

  it('injeta o token em Edge Functions e volta a nao alterar nada quando limpo', async () => {
    const baseFetch = vi.fn(async () => new Response('{}', { status: 200 }));
    const wrapped = createExtensionTokenAwareFetch(baseFetch as unknown as typeof fetch, anonKey);
    setExtensionAccessToken('ext-jwt-fn');

    await wrapped('https://example.supabase.co/functions/v1/gerar-lista-verificacao', {
      headers: { Authorization: `Bearer ${anonKey}` },
    });
    expect(new Headers((baseFetch.mock.calls[0] as [string, RequestInit])[1].headers).get('Authorization')).toBe('Bearer ext-jwt-fn');

    setExtensionAccessToken(null);
    await wrapped('https://example.supabase.co/rest/v1/empenhos', {
      headers: { Authorization: `Bearer ${anonKey}` },
    });
    expect(new Headers((baseFetch.mock.calls[1] as [string, RequestInit])[1].headers).get('Authorization')).toBe(`Bearer ${anonKey}`);
  });
});
