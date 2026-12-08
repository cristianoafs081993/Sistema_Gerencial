// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
let remoteRow: { last_read_at: string } | null = null;
const upserts: unknown[] = [];

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => void store.set(key, value),
  },
}));

vi.mock('../../mobile/src/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: async () => ({ data: remoteRow, error: null }),
        upsert: async (row: unknown) => {
          upserts.push(row);
          return { error: null };
        },
      };
      return builder;
    },
  },
}));

import { loadLastRead, saveLastRead } from '../../mobile/src/services/notificationReads';

describe('mobile — leitura das notificações', () => {
  beforeEach(() => {
    store.clear();
    remoteRow = null;
    upserts.length = 0;
  });

  it('salva no aparelho e no servidor', async () => {
    const ts = new Date('2026-12-08T12:00:00Z').getTime();
    await saveLastRead(ts);
    expect(store.get('siages-notifications-last-read')).toBe(String(ts));
    expect(upserts).toEqual([expect.objectContaining({ user_id: 'u1', last_read_at: '2026-12-08T12:00:00.000Z' })]);
  });

  it('usa a marcação mais recente entre aparelho e servidor', async () => {
    store.set('siages-notifications-last-read', String(new Date('2026-12-01T00:00:00Z').getTime()));
    remoteRow = { last_read_at: '2026-12-05T00:00:00Z' };
    expect(await loadLastRead()).toBe(new Date('2026-12-05T00:00:00Z').getTime());
  });

  it('retorna 0 quando nunca marcou como lidas', async () => {
    expect(await loadLastRead()).toBe(0);
  });
});
