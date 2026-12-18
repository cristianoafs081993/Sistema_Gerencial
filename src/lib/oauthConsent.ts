// Apoio da tela de consentimento OAuth (/oauth/consentimento), usada quando alguém conecta o
// SIAGES ao Claude, ao ChatGPT ou a outro cliente MCP com o próprio login.

export const OAUTH_CONSENT_PATH = '/oauth/consentimento';

const SCOPE_LABELS: Record<string, string> = {
  openid: 'Confirmar quem você é',
  email: 'Ver seu e-mail',
  profile: 'Ver seu nome',
  phone: 'Ver seu telefone',
  offline_access: 'Manter a conexão ativa sem pedir login de novo',
};

export function describeScopes(scope: string | null | undefined): string[] {
  const scopes = String(scope || '').split(/\s+/).filter(Boolean);
  const labels = scopes.map((item) => SCOPE_LABELS[item] || item);
  return Array.from(new Set(labels));
}

export type RedirectInfo = {
  host: string;
  /** Endereço local (localhost/127.0.0.1): qualquer programa do computador pode receber o código. */
  isLoopback: boolean;
};

export function describeRedirect(redirectUri: string | null | undefined): RedirectInfo | null {
  if (!redirectUri) return null;
  try {
    const url = new URL(redirectUri);
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const isLoopback = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    return { host: url.host, isLoopback };
  } catch {
    return null;
  }
}

/** Só segue para endereços http(s); evita javascript: e afins vindos da resposta. */
export function isSafeRedirectUrl(value: string | null | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
