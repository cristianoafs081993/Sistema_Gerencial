
import { createClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from './env';
import { observedFetch } from './supabaseFetchObserver';

const { url: supabaseUrl, anonKey: supabaseAnonKey } = getSupabaseEnv();

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  // Observabilidade de uso: mede funções e RPCs sem alterar as chamadas.
  global: { fetch: observedFetch },
});
