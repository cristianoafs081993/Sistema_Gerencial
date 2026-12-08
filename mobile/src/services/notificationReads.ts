import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';

// Mesma marcação de leitura do sino usada no SIAGES web: salva no aparelho e no Supabase,
// para que "Lidas" continue valendo ao reabrir o app ou trocar de aparelho.
const STORAGE_KEY = 'siages-notifications-last-read';
const TABLE = 'user_notification_reads';

const toTimestamp = (value: unknown): number => {
  const time = typeof value === 'string' ? new Date(value).getTime() : Number(value);
  return Number.isFinite(time) && time > 0 ? time : 0;
};

export async function loadLastRead(): Promise<number> {
  let local = 0;
  try {
    local = toTimestamp(await AsyncStorage.getItem(STORAGE_KEY));
  } catch {
    // Sem storage local: usa só o servidor.
  }

  let remote = 0;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (userId) {
      const { data } = await supabase.from(TABLE).select('last_read_at').eq('user_id', userId).maybeSingle();
      remote = toTimestamp(data?.last_read_at);
    }
  } catch {
    // Sem conexão: usa só a marcação local.
  }

  return Math.max(local, remote);
}

export async function saveLastRead(timestamp: number): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, String(timestamp));
  } catch {
    // Ignorar falha de storage local
  }
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) return;
    await supabase.from(TABLE).upsert(
      { user_id: userId, last_read_at: new Date(timestamp).toISOString(), updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  } catch {
    // A marcação local já foi salva.
  }
}
