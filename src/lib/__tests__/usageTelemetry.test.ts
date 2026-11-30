import { describe, expect, it, vi } from 'vitest';

import {
  describeClient,
  resolveUsageSessionId,
  USAGE_SESSION_IDLE_MS,
  USAGE_SESSION_STORAGE_KEY,
  UsageTracker,
  type UsageBatchPayload,
} from '@/lib/usageTelemetry';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    values,
  };
}

function setup() {
  let now = Date.parse('2026-11-30T12:00:00Z');
  let ids = 0;
  const storage = memoryStorage();
  const sent: UsageBatchPayload[] = [];
  const send = vi.fn(async (payload: UsageBatchPayload) => {
    sent.push(payload);
  });
  const tracker = new UsageTracker({
    send,
    storage,
    now: () => now,
    randomId: () => `00000000-0000-4000-8000-00000000000${++ids}`,
    client: { device_type: 'desktop', browser: 'Chrome', os: 'Windows' },
  });
  const advance = (ms: number, tick = true) => {
    // Simula o setInterval de 15 s.
    const step = 15_000;
    let remaining = ms;
    while (remaining > 0) {
      const delta = Math.min(step, remaining);
      now += delta;
      remaining -= delta;
      if (tick) tracker.tick();
    }
  };
  return { tracker, storage, sent, send, advance, setNow: (value: number) => (now = value), getNow: () => now };
}

describe('describeClient', () => {
  it('identifica dispositivo, navegador e sistema', () => {
    expect(describeClient('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0')).toEqual({
      device_type: 'desktop', browser: 'Edge', os: 'Windows',
    });
    expect(describeClient('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1')).toEqual({
      device_type: 'mobile', browser: 'Safari', os: 'iOS',
    });
    expect(describeClient('Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 Chrome/130.0 Safari/537.36').device_type).toBe('tablet');
  });
});

describe('resolveUsageSessionId', () => {
  it('reaproveita a sessao entre abas e recarregamentos e renova apos 30 min parado', () => {
    const storage = memoryStorage();
    const first = resolveUsageSessionId(storage, 1_000, () => 'a');
    expect(first).toEqual({ id: 'a', isNew: true });
    expect(resolveUsageSessionId(storage, 1_000 + USAGE_SESSION_IDLE_MS, () => 'b')).toEqual({ id: 'a', isNew: false });
    expect(resolveUsageSessionId(storage, 2_000 + USAGE_SESSION_IDLE_MS, () => 'c')).toEqual({ id: 'c', isNew: true });
    storage.setItem(USAGE_SESSION_STORAGE_KEY, '{corrompido');
    expect(resolveUsageSessionId(storage, 3_000, () => 'd').id).toBe('d');
  });
});

describe('UsageTracker', () => {
  it('abre a sessao com os dados do navegador e conta a visita da tela inicial', async () => {
    const { tracker, sent } = setup();
    tracker.setScreen('dashboard');
    tracker.start();
    await Promise.resolve();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      session_id: '00000000-0000-4000-8000-000000000001',
      client: { browser: 'Chrome' },
      screens: [{ screen_id: 'dashboard', visits: 1, active_seconds: 0 }],
    });
  });

  it('conta tempo ativo por tela so com a aba visivel e interacao recente', async () => {
    const { tracker, sent, advance } = setup();
    tracker.setScreen('dashboard');
    tracker.start();
    await tracker.flush();

    advance(60_000); // 1 min ativo no dashboard
    tracker.setScreen('empenhos');
    advance(30_000); // 30 s em empenhos
    tracker.setVisible(false);
    advance(120_000); // aba escondida: não conta
    tracker.setVisible(true);
    advance(30_000); // +30 s em empenhos
    advance(6 * 60_000); // parado mais de 5 min: só os primeiros 5 min contam
    await tracker.flush();

    const batch = sent.at(-1)!;
    const byScreen = Object.fromEntries(batch.screens.map((s) => [s.screen_id, s]));
    expect(byScreen.dashboard).toMatchObject({ active_seconds: 60, visits: 0 });
    expect(byScreen.empenhos.visits).toBe(1);
    expect(byScreen.empenhos.active_seconds).toBe(30 + 30 + 5 * 60 - 30);
    expect(batch.client).toBeUndefined();
  });

  it('nao manda sinal vazio com a aba parada e renova a sessao ao voltar depois de 30 min', async () => {
    const { tracker, sent, send, advance } = setup();
    tracker.setScreen('dashboard');
    tracker.start();
    await tracker.flush();
    advance(10 * 60_000);
    await tracker.flush();
    const calls = send.mock.calls.length;
    advance(40 * 60_000);
    await tracker.flush();
    expect(send.mock.calls.length).toBe(calls); // parado: nada enviado

    tracker.markActivity();
    advance(15_000);
    await tracker.flush();
    expect(sent.at(-1)!.session_id).toBe('00000000-0000-4000-8000-000000000002');
  });

  it('agrega funcoes e exportacoes e limita erros repetidos', async () => {
    const { tracker, sent } = setup();
    tracker.setScreen('contratos');
    tracker.start();
    await tracker.flush();
    tracker.recordFeature({ kind: 'edge_function', name: 'gerar-etp-comprasnet', ok: true, durationMs: 1200 });
    tracker.recordFeature({ kind: 'edge_function', name: 'gerar-etp-comprasnet', ok: false, durationMs: 800 });
    tracker.recordFeature({ kind: 'export', name: 'xlsx', context: 'contratos' });
    for (let i = 0; i < 5; i += 1) tracker.recordError({ kind: 'js_error', message: 'TypeError: x' });
    for (let i = 0; i < 40; i += 1) tracker.recordError({ kind: 'js_error', message: `erro ${i}` });
    await tracker.flush();

    const batch = sent.at(-1)!;
    expect(batch.features).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'edge_function', name: 'gerar-etp-comprasnet', uses: 2, failures: 1, total_duration_ms: 2000, max_duration_ms: 1200 }),
      expect.objectContaining({ kind: 'export', name: 'xlsx', context: 'contratos', uses: 1 }),
    ]));
    expect(batch.errors.filter((e) => e.message === 'TypeError: x')).toHaveLength(1);
    expect(batch.errors).toHaveLength(20);
    expect(batch.errors[0].screen_id).toBe('contratos');
  });

  it('no logout envia o fim da sessao e esquece o id; o proximo login abre outra', async () => {
    const { tracker, sent, storage } = setup();
    tracker.setScreen('dashboard');
    tracker.start();
    await tracker.flush();
    await tracker.end('logout');
    expect(sent.at(-1)!.end_reason).toBe('logout');
    expect(storage.values.has(USAGE_SESSION_STORAGE_KEY)).toBe(false);
    expect(tracker.isStarted).toBe(false);

    tracker.setScreen('dashboard');
    tracker.start();
    await tracker.flush();
    expect(sent.at(-1)!.session_id).toBe('00000000-0000-4000-8000-000000000002');
  });

  it('falha no envio nunca vira erro para a tela', async () => {
    const tracker = new UsageTracker({ send: async () => { throw new Error('offline'); }, storage: memoryStorage() });
    tracker.setScreen('dashboard');
    tracker.start();
    await expect(tracker.flush()).resolves.toBeUndefined();
  });
});
