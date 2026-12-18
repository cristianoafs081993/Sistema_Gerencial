import { describe, expect, it } from 'vitest';

import { describeRedirect, describeScopes, isSafeRedirectUrl } from '../oauthConsent';

describe('oauthConsent', () => {
  it('traduz escopos sem repetir', () => {
    expect(describeScopes('openid email email offline_access')).toEqual([
      'Confirmar quem você é',
      'Ver seu e-mail',
      'Manter a conexão ativa sem pedir login de novo',
    ]);
    expect(describeScopes(undefined)).toEqual([]);
  });

  it('mostra o host de retorno e marca endereço local', () => {
    expect(describeRedirect('https://claude.ai/api/mcp/auth_callback')).toEqual({ host: 'claude.ai', isLoopback: false });
    expect(describeRedirect('http://localhost:3118/callback')).toEqual({ host: 'localhost:3118', isLoopback: true });
    expect(describeRedirect('http://127.0.0.1:5000/callback')?.isLoopback).toBe(true);
    expect(describeRedirect('lixo')).toBeNull();
  });

  it('só redireciona para http(s)', () => {
    expect(isSafeRedirectUrl('https://chatgpt.com/connector_platform_oauth_redirect?code=1')).toBe(true);
    expect(isSafeRedirectUrl('javascript:alert(1)')).toBe(false);
  });
});
