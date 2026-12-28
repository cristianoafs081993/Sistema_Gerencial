let activeExtensionAccessToken: string | null = null;

/**
 * Define em memória o JWT efêmero recebido da extensão para o iframe atual (sem persistir em storage
 * e sem refresh token). Usado apenas quando o iframe não tem sessão própria por isolamento de storage.
 */
export function setExtensionAccessToken(accessToken: string | null) {
  activeExtensionAccessToken = accessToken?.trim() || null;
}

export function getExtensionAccessToken(): string | null {
  return activeExtensionAccessToken;
}

/**
 * Injeta o JWT efêmero da extensão em chamadas REST/RPC/Functions do cliente Supabase padrão
 * quando a requisição sairia apenas com a anon key (iframe cross-origin sem sessão própria).
 */
export function createExtensionTokenAwareFetch(baseFetch: typeof fetch, anonKey: string): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const token = activeExtensionAccessToken;
    if (!token) return baseFetch(input, init);

    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (/\/auth\/v1\//.test(url)) return baseFetch(input, init);

    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    const currentAuth = headers.get('Authorization');
    if (!currentAuth || currentAuth === `Bearer ${anonKey}`) {
      headers.set('Authorization', `Bearer ${token}`);
      return baseFetch(input, { ...init, headers });
    }
    return baseFetch(input, init);
  };
}
