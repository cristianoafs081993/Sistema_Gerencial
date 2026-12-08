import { supabase } from '@/lib/supabase';

// Marca de leitura das notificações do sino, guardada por usuário no Supabase para valer
// em qualquer navegador ou aparelho. O localStorage continua como cópia local rápida.
const TABLE = 'user_notification_reads';

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

export const notificationReadsService = {
  /** Retorna a última marcação de leitura do usuário em ms (0 quando não há). */
  async getLastRead(): Promise<number> {
    const userId = await currentUserId();
    if (!userId) return 0;
    const { data, error } = await supabase
      .from(TABLE)
      .select('last_read_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data?.last_read_at) return 0;
    const time = new Date(data.last_read_at as string).getTime();
    return Number.isFinite(time) ? time : 0;
  },

  /** Salva a marcação de leitura do usuário. Falhas são silenciosas para não travar o sino. */
  async setLastRead(timestamp: number): Promise<void> {
    const userId = await currentUserId();
    if (!userId) return;
    await supabase
      .from(TABLE)
      .upsert(
        { user_id: userId, last_read_at: new Date(timestamp).toISOString(), updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
  },
};
