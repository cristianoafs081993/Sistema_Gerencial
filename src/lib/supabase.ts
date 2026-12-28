
import { createClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from './env';
import { observedFetch } from './supabaseFetchObserver';
import { createGeminiKeyAwareFetch } from './geminiKeyRequired';
import { createExtensionTokenAwareFetch } from './extensionAuthToken';

const { url: supabaseUrl, anonKey: supabaseAnonKey } = getSupabaseEnv();

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  // Observabilidade de uso: mede funções e RPCs sem alterar as chamadas.
  // Também avisa quando uma função de IA pede a chave do Gemini do usuário
  // e reaproveita o JWT efêmero da extensão em iframes cross-origin sem sessão própria.
  global: { fetch: createGeminiKeyAwareFetch(createExtensionTokenAwareFetch(observedFetch, supabaseAnonKey)) },
});
