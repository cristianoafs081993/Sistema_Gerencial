import { beforeEach, describe, expect, it, vi } from 'vitest';

type Call = { ids?: string[]; from: number; to: number };

const state = vi.hoisted(() => ({
  calls: [] as Call[],
  rowsByContract: new Map<string, number>(),
}));

vi.mock('@/lib/supabase', () => {
  const buildQuery = () => {
    const query: Record<string, unknown> & { ids?: string[] } = {};
    query.select = () => query;
    query.in = (_column: string, ids: string[]) => {
      query.ids = ids;
      return query;
    };
    query.gte = () => query;
    query.lte = () => query;
    query.order = () => query;
    query.range = (from: number, to: number) => {
      state.calls.push({ ids: query.ids, from, to });
      const all = (query.ids ?? []).flatMap((id) =>
        Array.from({ length: state.rowsByContract.get(id) ?? 0 }, (_, index) => ({
          id: `${id}-${index}`,
          contrato_api_id: id,
          raw_data: {},
        })),
      );
      return Promise.resolve({ data: all.slice(from, to + 1), error: null });
    };
    return query;
  };
  return { supabase: { from: () => buildQuery() } };
});

import { contratosApiService } from '@/services/contratosApi';

describe('contratosApiService.getFaturasApi', () => {
  beforeEach(() => {
    state.calls = [];
    state.rowsByContract = new Map();
  });

  it('consulta em lotes de 100 contratos e pagina alem de 1000 faturas sem cortar o total', async () => {
    const ids = Array.from({ length: 250 }, (_, index) => `c${index}`);
    ids.forEach((id) => state.rowsByContract.set(id, 6));

    const faturas = await contratosApiService.getFaturasApi(ids, { dataEmissaoInicio: '2026-01-01' }, '158369');

    expect(faturas).toHaveLength(250 * 6);
    const lotes = new Set(state.calls.map((call) => call.ids?.length));
    expect(lotes).toEqual(new Set([100, 50]));
    // o lote de 100 contratos tem 600 faturas: cabe em uma página
    expect(state.calls).toHaveLength(3);
  });

  it('busca a página seguinte quando o lote passa de 1000 faturas', async () => {
    state.rowsByContract.set('grande', 1500);

    const faturas = await contratosApiService.getFaturasApi(['grande'], undefined, '158155');

    expect(faturas).toHaveLength(1500);
    expect(state.calls.map((call) => [call.from, call.to])).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });
});
