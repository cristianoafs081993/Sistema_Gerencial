// Avisa a interface quando uma Edge Function de IA recusa a chamada por falta da
// chave do Gemini do usuário (resposta 403 com code GEMINI_KEY_REQUIRED).
// O wrapper de fetch nunca altera a requisição nem a resposta.

export const GEMINI_KEY_REQUIRED_CODE = 'GEMINI_KEY_REQUIRED';
export const GEMINI_KEY_REQUIRED_EVENT = 'siages:gemini-key-required';
export const GEMINI_KEY_DIALOG_EVENT = 'siages:gemini-key-dialog';
export const GEMINI_KEY_DEFAULT_MESSAGE =
  'Para usar os recursos de IA do SIAGES, cadastre sua chave de API do Gemini.';

const ANNOUNCE_THROTTLE_MS = 4000;
let lastAnnouncedAt = 0;

export function isGeminiKeyRequiredPayload(payload: unknown): payload is { code: string; error?: string } {
  return Boolean(
    payload &&
      typeof payload === 'object' &&
      (payload as { code?: unknown }).code === GEMINI_KEY_REQUIRED_CODE,
  );
}

function isFunctionsRequest(input: RequestInfo | URL): boolean {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return /\/functions\/v1\//.test(new URL(raw, 'http://localhost').pathname);
  } catch {
    return false;
  }
}

/** Lê uma cópia da resposta; devolve a mensagem quando for falta de chave do Gemini. */
export async function readGeminiKeyRequired(response: Response): Promise<string | null> {
  if (response.status !== 403) return null;
  try {
    const payload = await response.clone().json();
    if (!isGeminiKeyRequiredPayload(payload)) return null;
    return typeof payload.error === 'string' && payload.error ? payload.error : GEMINI_KEY_DEFAULT_MESSAGE;
  } catch {
    return null;
  }
}

export function announceGeminiKeyRequired(message: string = GEMINI_KEY_DEFAULT_MESSAGE, now = Date.now()) {
  if (typeof window === 'undefined') return false;
  if (now - lastAnnouncedAt < ANNOUNCE_THROTTLE_MS) return false;
  lastAnnouncedAt = now;
  window.dispatchEvent(new CustomEvent(GEMINI_KEY_REQUIRED_EVENT, { detail: { message } }));
  return true;
}

/** Use em chamadas feitas com fetch direto (fora do cliente Supabase). */
export async function notifyIfGeminiKeyRequired(response: Response): Promise<boolean> {
  const message = await readGeminiKeyRequired(response);
  if (!message) return false;
  announceGeminiKeyRequired(message);
  return true;
}

export function createGeminiKeyAwareFetch(baseFetch: typeof fetch): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await baseFetch(input, init);
    if (response.status === 403 && isFunctionsRequest(input)) {
      void notifyIfGeminiKeyRequired(response).catch(() => undefined);
    }
    return response;
  };
}

export function openGeminiKeyDialog() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(GEMINI_KEY_DIALOG_EVENT));
}

export function resetGeminiKeyAnnouncementsForTests() {
  lastAnnouncedAt = 0;
}
