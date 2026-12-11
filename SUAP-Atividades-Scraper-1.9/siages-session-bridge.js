(function () {
  // Oferece à extensão a sessão do site do SIAGES aberto, para ela entrar sem pedir login de novo.
  // O background só usa o token para pedir ao servidor uma sessão própria da extensão, e só quando
  // ela ainda não tem sessão e o usuário não saiu dela de propósito. O token do site não é guardado.
  const SOURCE = 'siages-site-session';
  const SUAP_CALLBACK_PAGE_SOURCE = 'siages-extension-suap-callback';
  const SUAP_CALLBACK_READY_SOURCE = 'siages-extension-suap-callback-ready';
  const SUPABASE_AUTH_STORAGE_KEY = 'sb-mnqhwyrzhgykjlyyqodd-auth-token';
  let lastOfferedToken = '';
  let lastSuapCallbackResult = null;

  function postSuapCallbackResult(payload) {
    lastSuapCallbackResult = payload;
    try {
      window.postMessage({ source: SUAP_CALLBACK_PAGE_SOURCE, ...payload }, window.location.origin);
    } catch (_) {}
  }

  function notifyExtensionSuapCallback() {
    try {
      if (window.location.pathname.replace(/\/$/, '') !== '/suap-callback') return;
      const state = new URLSearchParams(window.location.search).get('state') || '';
      if (!state.startsWith('ext:')) return;
    } catch {
      return;
    }

    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.source === SUAP_CALLBACK_READY_SOURCE && lastSuapCallbackResult) {
        postSuapCallbackResult(lastSuapCallbackResult);
      }
    });

    const runtime = globalThis.chrome?.runtime;
    if (!runtime?.sendMessage) return;
    try {
      runtime.sendMessage({ source: SOURCE, type: 'suap-callback', url: window.location.href }, (response) => {
        if (runtime.lastError) {
          postSuapCallbackResult({
            status: 'error',
            message: 'A extensão não respondeu ao retorno do login. Abra o popup da extensão e tente novamente.',
          });
          return;
        }
        if (!response?.ok) {
          postSuapCallbackResult({
            status: 'error',
            message: response?.error || 'Não foi possível concluir o login pelo SUAP.',
          });
          return;
        }
        if (response.handled) {
          postSuapCallbackResult({
            status: response.loginOk === false ? 'error' : 'done',
            message: response.message || '',
          });
          return;
        }
        postSuapCallbackResult({
          status: 'expired',
          message: 'Este retorno de login já expirou ou não corresponde a uma solicitação ativa da extensão.',
        });
      });
    } catch (_) {}
  }

  function readSiteAccessToken() {
    try {
      const raw = localStorage.getItem(SUPABASE_AUTH_STORAGE_KEY);
      if (!raw) return '';
      const parsed = JSON.parse(raw);
      const token = parsed?.access_token || parsed?.currentSession?.access_token || '';
      const expiresAt = Number(parsed?.expires_at || parsed?.currentSession?.expires_at || 0);
      if (typeof token !== 'string' || !token) return '';
      if (expiresAt && expiresAt <= Date.now() / 1000 + 30) return '';
      return token;
    } catch {
      return '';
    }
  }

  function offerSiteSession() {
    const accessToken = readSiteAccessToken();
    if (!accessToken || accessToken === lastOfferedToken) return;
    const runtime = globalThis.chrome?.runtime;
    if (!runtime?.sendMessage) return;
    lastOfferedToken = accessToken;
    try {
      runtime.sendMessage({ source: SOURCE, type: 'site-session', accessToken }, () => {
        void runtime.lastError; // contexto invalidado ou extensão recarregada: silencioso
      });
    } catch (_) {}
  }

  notifyExtensionSuapCallback();
  offerSiteSession();
  // O login no site acontece depois da carga da página (SUAP, e-mail ou renovação do token).
  window.addEventListener('storage', (event) => {
    if (event.key === SUPABASE_AUTH_STORAGE_KEY) offerSiteSession();
  });
  window.setInterval(offerSiteSession, 15000);
})();
