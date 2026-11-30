import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type QueueItem = { source: string; kind: string; name: string; context: string; uses: number; last_used_at: string };
type UsageModule = {
  SOURCE: string;
  QUEUE_KEY: string;
  hostContext: (url: string) => string;
  normalizeName: (value: unknown) => string | null;
  paletteResultName: (result: unknown) => string | null;
  createUsageTelemetry: (deps: Record<string, unknown>) => {
    track: (event: { kind: string; name?: string; url?: string }) => Promise<{ ok: boolean }>;
    flush: () => Promise<{ ok: boolean; sent: number }>;
  };
};

const NOW = Date.parse('2026-11-30T15:00:00Z');

function loadModule() {
  const scope: Record<string, unknown> = {};
  new Function('globalThis', readFileSync(extensionFixturePath('usage-telemetry.js'), 'utf8'))(scope);
  return scope.SiagesUsageTelemetry as UsageModule;
}

function setup({ token = 'token' as string | null, now = () => NOW, fail = false } = {}) {
  const mod = loadModule();
  const values: Record<string, unknown> = {};
  const storage = {
    get: vi.fn(async (key: string) => (key in values ? { [key]: structuredClone(values[key]) } : {})),
    set: vi.fn(async (entries: Record<string, unknown>) => {
      Object.assign(values, structuredClone(entries));
    }),
  };
  const fetchRest = vi.fn(async (_path: string, _token: string, _options: { method: string; body: string }) => {
    if (fail) throw new Error('HTTP 500');
    return null;
  });
  const api = mod.createUsageTelemetry({ storage, getAccessToken: async () => token, fetchRest, now });
  const queue = () => (values[mod.QUEUE_KEY] as { items: Record<string, QueueItem> } | undefined)?.items ?? {};
  return { mod, api, fetchRest, queue, values };
}

describe('usage-telemetry da extensao', () => {
  it('classifica o sistema pela URL da aba', () => {
    const { mod } = setup();
    expect(mod.hostContext('https://suap.ifrn.edu.br/processo_eletronico/processo/123/')).toBe('suap');
    expect(mod.hostContext('https://siafi.tesouro.gov.br/siafi2026/')).toBe('siafi');
    expect(mod.hostContext('https://contratos.comprasnet.gov.br/apropriacao/fatura-form/1')).toBe('comprasnet');
    expect(mod.hostContext('https://www.siages.com.br/empenhos')).toBe('siages');
    expect(mod.hostContext('https://www.google.com/search?q=x')).toBe('google');
    expect(mod.hostContext('nao-e-url')).toBe('outro');
  });

  it('nomeia o comando da paleta sem levar dados da pagina', () => {
    const { mod } = setup();
    expect(mod.paletteResultName({ type: 'action', data: { id: 'action-siafi-ddf055' } })).toBe('action-siafi-ddf055');
    expect(mod.paletteResultName({ type: 'process_action', data: { id: 'proc-upload-atalho-nf' } })).toBe('proc-upload-atalho-nf');
    expect(mod.paletteResultName({ type: 'screen', data: { id: 'empenhos' } })).toBe('screen:empenhos');
    // Empenho, contrato e documento: só o tipo, nunca o número.
    expect(mod.paletteResultName({ type: 'empenho', data: { numero: '2026NE000110', id: 'x' } })).toBe('empenho');
    expect(mod.normalizeName('/atenção ção')).toBe('/atencao cao');
    expect(mod.normalizeName('')).toBeNull();
  });

  it('agrega por dia, comando e sistema e envia o lote com a sessao da extensao', async () => {
    const { api, fetchRest, queue } = setup();
    await api.track({ kind: 'palette_command', name: 'encdg', url: 'https://suap.ifrn.edu.br/x' });
    await api.track({ kind: 'palette_command', name: 'encdg', url: 'https://suap.ifrn.edu.br/y' });
    await api.track({ kind: 'text_snippet', name: '/cn', url: 'https://suap.ifrn.edu.br/y' });
    expect(await api.track({ kind: 'desconhecido', name: 'x' })).toEqual({ ok: false });

    // O primeiro evento dispara o envio (fila nunca enviada); os seguintes esperam o intervalo.
    await vi.waitFor(() => expect(fetchRest).toHaveBeenCalledTimes(1));
    await api.flush();
    expect(Object.keys(queue())).toHaveLength(0);
    const sent = fetchRest.mock.calls.flatMap((call) => JSON.parse((call[2] as { body: string }).body).p_payload.features) as QueueItem[];
    const total = (name: string) => sent.filter((f) => f.name === name).reduce((sum, f) => sum + f.uses, 0);
    expect(fetchRest.mock.calls[0][0]).toBe('rpc/record_usage_batch');
    expect(total('encdg')).toBe(2);
    expect(total('/cn')).toBe(1);
    expect(sent.every((f) => f.source === 'extension' && f.context === 'suap')).toBe(true);
  });

  it('sem login ou com falha no envio, mantem a fila para a proxima vez', async () => {
    const offline = setup({ token: null });
    await offline.api.track({ kind: 'keyboard_command', name: 'open-command-palette', url: 'https://siafi.tesouro.gov.br/' });
    await offline.api.flush();
    expect(offline.fetchRest).not.toHaveBeenCalled();
    expect(Object.values(offline.queue())[0]).toMatchObject({ uses: 1, context: 'siafi' });

    const failing = setup({ fail: true });
    await failing.api.track({ kind: 'palette_open', name: 'ctrl_k', url: 'https://suap.ifrn.edu.br/' });
    await expect(failing.api.flush()).rejects.toThrow('HTTP 500');
    expect(Object.values(failing.queue())[0]).toMatchObject({ uses: 1 });
  });

  it('descarta itens com mais de 7 dias', async () => {
    let now = NOW;
    const { api, queue } = setup({ token: null, now: () => now });
    await api.track({ kind: 'palette_open', name: 'ctrl_k', url: 'https://suap.ifrn.edu.br/' });
    now = NOW + 8 * 24 * 60 * 60 * 1000;
    await api.track({ kind: 'palette_open', name: 'ctrl_k', url: 'https://siafi.tesouro.gov.br/' });
    expect(Object.values(queue())).toHaveLength(1);
    expect(Object.values(queue())[0].context).toBe('siafi');
  });

  it('paleta e expansor de texto avisam o service worker', () => {
    const palette = readFileSync(extensionFixturePath('command-palette.js'), 'utf8');
    const expander = readFileSync(extensionFixturePath('text-expander.js'), 'utf8');
    expect(palette).toContain("reportPaletteUsage('palette_command', result);");
    expect(palette).toContain("reportPaletteUsage('palette_open');");
    expect(palette).toContain("source: 'siages-usage-telemetry'");
    expect(expander).toContain("kind: 'text_snippet', name: String(trigger || '')");
    expect(expander.match(/reportSnippetUsage\(result\.trigger\);/g)).toHaveLength(2);
  });
});
