import { supabase } from '@/lib/supabase';

// Chave de API do Gemini de cada usuário. O valor vai para o Supabase Vault pela RPC
// ai_salvar_minha_chave e nunca volta para o navegador: só os 4 últimos caracteres.

export type GeminiKeyStatus = {
  hasKey: boolean;
  keyHint: string | null;
  updatedAt: string | null;
  usesSharedKey: boolean;
  enforced: boolean;
  required: boolean;
};

export const GEMINI_KEY_HELP_URL = 'https://aistudio.google.com/app/apikey';

const GEMINI_MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1';

export function normalizeGeminiKeyStatus(raw: unknown): GeminiKeyStatus {
  const row = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    hasKey: row.has_key === true,
    keyHint: typeof row.key_hint === 'string' && row.key_hint ? row.key_hint : null,
    updatedAt: typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : null,
    usesSharedKey: row.uses_shared_key === true,
    enforced: row.enforced === true,
    required: row.required === true,
  };
}

export function sanitizeGeminiKeyInput(value: string) {
  return value.trim();
}

export function validateGeminiKeyFormat(value: string): string | null {
  const key = sanitizeGeminiKeyInput(value);
  if (!key) return 'Cole a sua chave de API do Gemini.';
  if (/\s/.test(key)) return 'A chave não pode conter espaços.';
  if (key.length < 20 || key.length > 200 || !/^[A-Za-z0-9_.-]+$/.test(key)) {
    return 'Isso não parece uma chave de API do Gemini. Copie a chave inteira no Google AI Studio.';
  }
  return null;
}

/** Testa a chave direto no Google (consulta gratuita da lista de modelos). */
export async function verifyGeminiKeyWithGoogle(
  value: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const key = sanitizeGeminiKeyInput(value);
  let response: Response;
  try {
    response = await fetchImpl(GEMINI_MODELS_URL, {
      method: 'GET',
      headers: { 'x-goog-api-key': key },
    });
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

export async function fetchGeminiKeyStatus(): Promise<GeminiKeyStatus> {
  const { data, error } = await supabase.rpc('ai_minha_chave_status');
  if (error) throw new Error(error.message || 'Não foi possível consultar a sua chave do Gemini.');
  return normalizeGeminiKeyStatus(data);
}

export async function saveGeminiKey(value: string, options: { skipGoogleCheck?: boolean } = {}): Promise<GeminiKeyStatus> {
  const formatError = validateGeminiKeyFormat(value);
  if (formatError) throw new Error(formatError);
  if (!options.skipGoogleCheck) {
    const verification = await verifyGeminiKeyWithGoogle(value);
    if (!verification.ok) throw new Error(verification.message);
  }
  const { data, error } = await supabase.rpc('ai_salvar_minha_chave', { p_api_key: sanitizeGeminiKeyInput(value) });
  if (error) throw new Error(error.message || 'Não foi possível salvar a chave.');
  return normalizeGeminiKeyStatus(data);
}

export async function deleteGeminiKey(): Promise<GeminiKeyStatus> {
  const { data, error } = await supabase.rpc('ai_apagar_minha_chave');
  if (error) throw new Error(error.message || 'Não foi possível apagar a chave.');
  return normalizeGeminiKeyStatus(data);
}
