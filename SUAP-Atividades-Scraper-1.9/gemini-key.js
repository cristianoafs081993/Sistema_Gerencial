/**
 * Chave de API do Gemini do usuário, cadastrada pelo menu da conta no popup da extensão.
 * Usa as mesmas RPCs da tela do SIAGES (src/services/geminiKey.ts): a chave vai para o
 * Supabase Vault por ai_salvar_minha_chave e nunca volta para a extensão, só os 4 últimos
 * caracteres. Nada daqui grava a chave no chrome.storage nem em log.
 */
(function (scope) {
  const HELP_URL = 'https://aistudio.google.com/app/apikey';
  const MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1';
  const REQUIRED_CODE = 'GEMINI_KEY_REQUIRED';

  function normalizeStatus(raw) {
    const row = raw && typeof raw === 'object' ? raw : {};
    return {
      hasKey: row.has_key === true,
      keyHint: typeof row.key_hint === 'string' && row.key_hint ? row.key_hint : null,
      updatedAt: typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : null,
      usesSharedKey: row.uses_shared_key === true,
      enforced: row.enforced === true,
      required: row.required === true,
    };
  }

  function sanitize(value) {
    return String(value ?? '').trim();
  }

  function validateFormat(value) {
    const key = sanitize(value);
    if (!key) return 'Cole a sua chave de API do Gemini.';
    if (/\s/.test(key)) return 'A chave não pode conter espaços.';
    if (key.length < 20 || key.length > 200 || !/^[A-Za-z0-9_.-]+$/.test(key)) {
      return 'Isso não parece uma chave de API do Gemini. Copie a chave inteira no Google AI Studio.';
    }
    return null;
  }

  /** Testa a chave direto no Google (consulta gratuita da lista de modelos). */
  async function verifyWithGoogle(value, fetchImpl) {
    const key = sanitize(value);
    let response;
    try {
      response = await fetchImpl(MODELS_URL, { method: 'GET', headers: { 'x-goog-api-key': key } });
    } catch {
      return { ok: false, message: 'Não foi possível falar com o Google para testar a chave. Verifique a conexão e tente de novo.' };
    }
    if (response.ok) return { ok: true };
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      return { ok: false, message: 'O Google recusou essa chave. Confira se copiou a chave inteira e se ela está ativa no Google AI Studio.' };
    }
    if (response.status === 429) {
      return { ok: false, message: 'O Google limitou as consultas dessa chave agora. Aguarde um pouco e tente de novo.' };
    }
    return { ok: false, message: `O Google não confirmou a chave (HTTP ${response.status}). Tente de novo em instantes.` };
  }

  function describeStatus(status) {
    if (!status) return 'Consultando a sua chave…';
    if (status.hasKey) return `Sua chave terminada em ${status.keyHint || '••••'} está salva e é usada nos recursos de IA.`;
    if (status.usesSharedKey) return 'Você usa a chave institucional. Se preferir, pode cadastrar a sua própria chave.';
    if (status.required) return 'Você ainda não cadastrou uma chave. Sem ela, os recursos de IA ficam indisponíveis para a sua conta.';
    return 'Você ainda não cadastrou uma chave. Em breve ela será necessária para usar os recursos de IA.';
  }

  /** Mensagem para quem chamou uma função de IA sem chave cadastrada (HTTP 403, code GEMINI_KEY_REQUIRED). */
  function requiredMessage() {
    return 'Para usar a IA do SIAGES, cadastre sua chave de API do Gemini no menu da sua conta na extensão, em "Chave do Gemini (IA)".';
  }

  function isRequiredPayload(status, payload) {
    return status === 403 && Boolean(payload) && typeof payload === 'object' && payload.code === REQUIRED_CODE;
  }

  /**
   * fetchRpc(nome, corpo) chama /rest/v1/rpc/<nome> com a sessão da extensão e devolve o JSON.
   * fetchImpl é usado só para testar a chave no Google antes de salvar.
   */
  function createClient({ fetchRpc, fetchImpl }) {
    if (typeof fetchRpc !== 'function') throw new Error('fetchRpc é obrigatório.');
    const googleFetch = typeof fetchImpl === 'function' ? fetchImpl : (...args) => fetch(...args);
    return Object.freeze({
      status: async () => normalizeStatus(await fetchRpc('ai_minha_chave_status', {})),
      save: async (value) => {
        const formatError = validateFormat(value);
        if (formatError) throw new Error(formatError);
        const verification = await verifyWithGoogle(value, googleFetch);
        if (!verification.ok) throw new Error(verification.message);
        return normalizeStatus(await fetchRpc('ai_salvar_minha_chave', { p_api_key: sanitize(value) }));
      },
      remove: async () => normalizeStatus(await fetchRpc('ai_apagar_minha_chave', {})),
    });
  }

  scope.SiagesGeminiKey = Object.freeze({
    HELP_URL,
    REQUIRED_CODE,
    normalizeStatus,
    validateFormat,
    verifyWithGoogle,
    describeStatus,
    requiredMessage,
    isRequiredPayload,
    createClient,
  });
})(globalThis);
