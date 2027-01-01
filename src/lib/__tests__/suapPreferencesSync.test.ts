import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type Bundle = {
  preferences: Record<string, unknown>;
  custom_despacho_models: Array<{ id: string; nome: string; destinatario: string; assunto: string; texto: string }>;
  deduction_patterns: Record<string, unknown>;
};

type RemoteRow = (Bundle & { updated_at: string }) | null;

type PreferencesSyncModule = {
  TABLE: string;
  PREFERENCES_KEY: string;
  CUSTOM_MODELS_KEY: string;
  DEDUCTION_PATTERNS_KEY: string;
  STATE_KEY: string;
  OWNER_KEY: string;
  signature: (bundle: unknown) => string;
  createPreferencesSync: (deps: Record<string, unknown>) => {
    reconcile: () => Promise<{
      ok: boolean;
      skipped?: string;
      pushed?: boolean;
      pulled?: boolean;
      accountSwitched?: boolean;
      error?: string;
    }>;
    reconcileIfStale: () => Promise<{ ok: boolean; skipped?: string }>;
  };
};

const NOW = Date.parse('2027-01-01T14:30:00Z');

function createStorage(values: Record<string, unknown>) {
  return {
    get: vi.fn(async (key: string) => (key in values ? { [key]: values[key] } : {})),
    set: vi.fn(async (entries: Record<string, unknown>) => { Object.assign(values, entries); }),
    remove: vi.fn(async (key: string) => { delete values[key]; }),
  };
}

function loadModule(): PreferencesSyncModule {
  const scope: Record<string, unknown> = {};
  new Function('globalThis', readFileSync(extensionFixturePath('preferences-sync.js'), 'utf8'))(scope);
  return scope.SiagesPreferencesSync as PreferencesSyncModule;
}

function setup({
  syncInit = {},
  localInit = {},
  remote = null,
  token = 'token-user-a',
  userId = 'user-a',
}: {
  syncInit?: Record<string, unknown>;
  localInit?: Record<string, unknown>;
  remote?: RemoteRow;
  token?: string | null;
  userId?: string | null;
}) {
  const mod = loadModule();
  const syncValues: Record<string, unknown> = { ...syncInit };
  const localValues: Record<string, unknown> = { ...localInit };
  let remoteRow = remote;
  const fetchRest = vi.fn(async (path: string, _token: string, options?: { method?: string; body?: string }) => {
    if (options?.method === 'POST') {
      const parsed = JSON.parse(options.body!) as Bundle;
      remoteRow = { ...parsed, updated_at: new Date(NOW).toISOString() };
      return null;
    }
    expect(path).toContain('extension_user_preferences');
    return remoteRow ? [remoteRow] : [];
  });
  const api = mod.createPreferencesSync({
    syncStorage: createStorage(syncValues),
    localStorage: createStorage(localValues),
    getAccessToken: async () => token,
    getUserId: async () => userId,
    fetchRest,
    now: () => NOW,
  });
  return { mod, api, syncValues, localValues, fetchRest, getRemote: () => remoteRow };
}

describe('preferences-sync da extensao', () => {
  it('sobe para o Supabase modelos de despacho, modelos personalizados e padroes SIAFI no primeiro sync', async () => {
    const mod = loadModule();
    const prefs = {
      version: 3,
      despachoModelos: { servico: { assunto: 'Liquidação custom', texto: 'Texto personalizado' } },
      hiddenSummaryBlocks: ['orcamentario'],
    };
    const customModels = [
      { id: 'custom-1', nome: 'Despacho Energia', destinatario: 'DG/CN', assunto: 'Energia', texto: 'Autorizo pagamento' },
    ];
    const patterns = { byCreditor: { '08324196000181': { count: 4 } } };

    const ctx = setup({
      syncInit: {
        [mod.PREFERENCES_KEY]: prefs,
        [mod.CUSTOM_MODELS_KEY]: customModels,
      },
      localInit: {
        [mod.DEDUCTION_PATTERNS_KEY]: patterns,
      },
      remote: null,
    });

    expect(await ctx.api.reconcile()).toMatchObject({ ok: true, pushed: true, pulled: false });
    expect(ctx.getRemote()).toMatchObject({
      preferences: prefs,
      custom_despacho_models: customModels,
      deduction_patterns: patterns,
    });
    expect(ctx.localValues[mod.OWNER_KEY]).toBe('user-a');
  });

  it('puxa automaticamente configuracoes salvas no Supabase ao abrir em outro computador', async () => {
    const mod = loadModule();
    const remoteRow: RemoteRow = {
      preferences: { version: 3, despachoModelos: { aquisicao: { texto: 'Modelo do PC 1' } } },
      custom_despacho_models: [
        { id: 'm1', nome: 'Modelo Extra', destinatario: 'COFIN', assunto: 'Assunto', texto: 'Corpo' },
      ],
      deduction_patterns: { byCreditor: { '11111111000111': { count: 2 } } },
      updated_at: '2027-01-01T12:00:00Z',
    };

    const ctx = setup({ remote: remoteRow });
    expect(await ctx.api.reconcile()).toMatchObject({ ok: true, pulled: true, pushed: false });
    expect(ctx.syncValues[mod.PREFERENCES_KEY]).toEqual(remoteRow.preferences);
    expect(ctx.syncValues[mod.CUSTOM_MODELS_KEY]).toEqual(remoteRow.custom_despacho_models);
    expect(ctx.localValues[mod.DEDUCTION_PATTERNS_KEY]).toEqual(remoteRow.deduction_patterns);
  });

  it('une configuracoes dos dois PCs na primeira sincronizacao sem perder modelos de nenhum lado', async () => {
    const mod = loadModule();
    const ctx = setup({
      syncInit: {
        [mod.PREFERENCES_KEY]: {
          version: 3,
          despachoModelos: { servico: { texto: 'Local servico' } },
          hiddenSummaryBlocks: ['blocA'],
        },
        [mod.CUSTOM_MODELS_KEY]: [
          { id: 'local-1', nome: 'Local', destinatario: '', assunto: '', texto: 'Texto local' },
        ],
      },
      remote: {
        preferences: {
          version: 3,
          despachoModelos: { aquisicao: { texto: 'Remoto aquisicao' } },
          hiddenSummaryBlocks: ['blocB'],
        },
        custom_despacho_models: [
          { id: 'remote-1', nome: 'Remoto', destinatario: '', assunto: '', texto: 'Texto remoto' },
        ],
        deduction_patterns: { byCreditor: { '22222222000122': { count: 3 } } },
        updated_at: '2027-01-01T12:00:00Z',
      },
    });

    const result = await ctx.api.reconcile();
    expect(result).toMatchObject({ ok: true, pushed: true, pulled: true });
    expect(ctx.getRemote()?.preferences).toMatchObject({
      despachoModelos: {
        servico: { texto: 'Local servico' },
        aquisicao: { texto: 'Remoto aquisicao' },
      },
    });
    expect(ctx.getRemote()?.custom_despacho_models.map((m) => m.id)).toEqual(['remote-1', 'local-1']);
  });

  it('em computador compartilhado, troca de conta no SIAGES nunca envia dados do usuario anterior para o novo usuario', async () => {
    const mod = loadModule();
    const dadosUsuarioA = { version: 3, despachoModelos: { servico: { texto: 'Modelo privado de A' } } };
    const ctx = setup({
      syncInit: {
        [mod.PREFERENCES_KEY]: dadosUsuarioA,
        [mod.CUSTOM_MODELS_KEY]: [{ id: 'a1', nome: 'De A', destinatario: '', assunto: '', texto: 'Secreto de A' }],
      },
      localInit: {
        [mod.OWNER_KEY]: 'user-a',
        [mod.DEDUCTION_PATTERNS_KEY]: { byCreditor: { '12345678000199': { count: 9 } } },
      },
      remote: null,
      token: 'token-user-b',
      userId: 'user-b',
    });

    const result = await ctx.api.reconcile();
    expect(result).toMatchObject({ ok: true, pushed: false, pulled: true, accountSwitched: true });
    expect(ctx.getRemote()).toBeNull();
    expect(ctx.syncValues[mod.PREFERENCES_KEY]).toBeUndefined();
    expect(ctx.syncValues[mod.CUSTOM_MODELS_KEY]).toBeUndefined();
    expect(ctx.localValues[mod.DEDUCTION_PATTERNS_KEY]).toBeUndefined();
    expect(ctx.localValues[mod.OWNER_KEY]).toBe('user-b');
  });

  it('grava modelos personalizados grandes em localStorage quando passam de 7,8 KB no sync do Chrome', async () => {
    const mod = loadModule();
    const modelosGrandes = Array.from({ length: 4 }, (_, i) => ({
      id: `big-${i}`,
      nome: `Modelo Grande ${i}`,
      destinatario: 'DG',
      assunto: 'Assunto',
      texto: 'A'.repeat(2500),
    }));
    const ctx = setup({
      remote: {
        preferences: {},
        custom_despacho_models: modelosGrandes,
        deduction_patterns: {},
        updated_at: '2027-01-01T12:00:00Z',
      },
    });

    expect(await ctx.api.reconcile()).toMatchObject({ ok: true, pulled: true });
    expect(ctx.syncValues[mod.CUSTOM_MODELS_KEY]).toBeUndefined();
    expect(ctx.localValues[mod.CUSTOM_MODELS_KEY]).toEqual(modelosGrandes);
  });

  it('respeita intervalo de cache no reconcileIfStale e ignora sem sessao', async () => {
    const mod = loadModule();
    const fresh = setup({
      localInit: { [mod.STATE_KEY]: { signature: 'sig', syncedAt: NOW - 60_000 } },
    });
    expect(await fresh.api.reconcileIfStale()).toEqual({ ok: true, skipped: 'recente' });
    expect(fresh.fetchRest).not.toHaveBeenCalled();

    const anon = setup({ token: null, userId: null });
    expect(await anon.api.reconcile()).toEqual({ ok: false, skipped: 'sem-sessao' });
    expect(anon.fetchRest).not.toHaveBeenCalled();
  });
});
