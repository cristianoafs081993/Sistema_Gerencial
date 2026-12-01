import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type Datasets = Record<string, unknown[] | null>;
type CacheModule = {
  DATA_TTL_MS: number;
  DETAIL_TTL_MS: number;
  buildPaletteQueries: (campus: string) => Record<string, [string, string]>;
  createMemoryStorage: () => unknown;
  createPaletteDataCache: (deps: Record<string, unknown>) => {
    getData: (options: { campusUasg: string; force?: boolean; waitFresh?: boolean }) => Promise<{ datasets: Datasets; stale: boolean; cached?: boolean; partial?: boolean }>;
    getContractDetail: (options: { contractId: string; force?: boolean }) => Promise<{ detail: Datasets; cached: boolean }>;
    clear: () => Promise<void>;
  };
};

const mod = (() => {
  const scope: Record<string, unknown> = {};
  new Function('globalThis', readFileSync(extensionFixturePath('palette-data-cache.js'), 'utf8'))(scope);
  return scope.SiagesPaletteDataCache as CacheModule;
})();

function setup({ userKey = 'user-1', failTable = '' }: { userKey?: string; failTable?: string } = {}) {
  let clock = Date.parse('2026-12-01T12:00:00Z');
  const auth = { token: 'token', userKey };
  const fetchJson = vi.fn(async (table: string, query: string) => {
    if (table === failTable) throw new Error('falhou');
    return [{ table, query }];
  });
  const cache = mod.createPaletteDataCache({
    storage: mod.createMemoryStorage(),
    getAuth: async () => auth,
    fetchJson,
    now: () => clock,
  });
  return { cache, fetchJson, auth, advance: (ms: number) => { clock += ms; } };
}

describe('cache compartilhado da paleta', () => {
  it('consulta o Supabase uma vez e serve as próximas páginas do cache', async () => {
    const { cache, fetchJson } = setup();
    const first = await cache.getData({ campusUasg: '158366' });
    expect(first.stale).toBe(false);
    expect(fetchJson).toHaveBeenCalledTimes(3);

    const second = await cache.getData({ campusUasg: '158366' });
    expect(second.cached).toBe(true);
    expect(second.datasets).toEqual(first.datasets);
    expect(fetchJson).toHaveBeenCalledTimes(3);
  });

  it('junta pedidos simultâneos de várias abas numa só consulta', async () => {
    const { cache, fetchJson } = setup();
    await Promise.all([1, 2, 3].map(() => cache.getData({ campusUasg: '158366' })));
    expect(fetchJson).toHaveBeenCalledTimes(3);
  });

  it('entrega o dado vencido na hora e atualiza em segundo plano', async () => {
    const { cache, fetchJson, advance } = setup();
    await cache.getData({ campusUasg: '158366' });
    advance(mod.DATA_TTL_MS + 1);

    const stale = await cache.getData({ campusUasg: '158366' });
    expect(stale.stale).toBe(true);
    expect(stale.cached).toBe(true);
    const fresh = await cache.getData({ campusUasg: '158366', waitFresh: true });
    expect(fresh.stale).toBe(false);
    expect(fetchJson).toHaveBeenCalledTimes(6);

    await cache.getData({ campusUasg: '158366' });
    expect(fetchJson).toHaveBeenCalledTimes(6);
  });

  it('não reaproveita o cache de outro campus, de outra conta ou quando forçado', async () => {
    const { cache, fetchJson, auth } = setup();
    await cache.getData({ campusUasg: '158366' });
    await cache.getData({ campusUasg: '158372' });
    expect(fetchJson).toHaveBeenCalledTimes(6);

    auth.userKey = 'user-2';
    await cache.getData({ campusUasg: '158372' });
    expect(fetchJson).toHaveBeenCalledTimes(9);

    await cache.getData({ campusUasg: '158372', force: true });
    expect(fetchJson).toHaveBeenCalledTimes(12);

    await cache.clear();
    await cache.getData({ campusUasg: '158372' });
    expect(fetchJson).toHaveBeenCalledTimes(15);
  });

  it('não grava resultado parcial e completa com o que já tinha', async () => {
    const ok = setup();
    await ok.cache.getData({ campusUasg: '158366' });

    const failing = setup({ failTable: 'contratos_api' });
    const partial = await failing.cache.getData({ campusUasg: '158366' });
    expect(partial.partial).toBe(true);
    expect(partial.datasets.contratosApi).toBeNull();
    await failing.cache.getData({ campusUasg: '158366' });
    expect(failing.fetchJson).toHaveBeenCalledTimes(6);
  });

  it('recusa campus inválido', async () => {
    const { cache, fetchJson } = setup();
    await expect(cache.getData({ campusUasg: '1; drop' })).rejects.toThrow('Campus inválido');
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it('filtra os contratos da API por campus no servidor', () => {
    const [table, query] = mod.buildPaletteQueries('158366').contratosApi;
    expect(table).toBe('contratos_api');
    const params = new URLSearchParams(query);
    expect(params.get('or')).toBe('(unidade_codigo.is.null,unidade_codigo.eq.158366,unidade_origem_codigo.eq.158366,unidade_codigo.eq.158155)');
    expect(params.get('situacao_derivada')).toBe('eq.true');
  });

  it('guarda o detalhe do contrato por alguns minutos', async () => {
    const { cache, fetchJson, advance } = setup();
    const first = await cache.getContractDetail({ contractId: 'abc-123' });
    expect(first.cached).toBe(false);
    expect(Object.keys(first.detail)).toEqual(['faturas', 'itens', 'empenhos', 'historicos']);
    expect(fetchJson).toHaveBeenCalledTimes(4);

    const second = await cache.getContractDetail({ contractId: 'abc-123' });
    expect(second.cached).toBe(true);
    expect(fetchJson).toHaveBeenCalledTimes(4);

    advance(mod.DETAIL_TTL_MS + 1);
    await cache.getContractDetail({ contractId: 'abc-123' });
    expect(fetchJson).toHaveBeenCalledTimes(8);
    await expect(cache.getContractDetail({ contractId: 'id=eq.1' })).rejects.toThrow('Contrato inválido');
  });
});
