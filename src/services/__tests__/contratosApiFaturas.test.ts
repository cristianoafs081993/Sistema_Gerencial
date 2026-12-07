import { beforeEach, describe, expect, it, vi } from 'vitest';

type Call = { ids?: string[]; from: number; to: number; select?: string };

const state = vi.hoisted(() => ({
  calls: [] as Call[],
  rowsByContract: new Map<string, number>(),
}));

vi.mock('@/lib/supabase', () => {
  const buildQuery = () => {
    const query: Record<string, unknown> & { ids?: string[]; selected?: string } = {};
    query.select = (select: string) => {
      query.selected = select;
      return query;
    };
    query.in = (_column: string, ids: string[]) => {
      query.ids = ids;
      return query;
    };
    query.gte = () => query;
    query.lte = () => query;
    query.order = () => query;
    query.range = (from: number, to: number) => {
      state.calls.push({ ids: query.ids, from, to, select: query.selected });
      const resumo = query.selected?.includes('rd_contratante') ?? false;
      const all = (query.ids ?? []).flatMap((id) =>
        Array.from({ length: state.rowsByContract.get(id) ?? 0 }, (_, index) =>
          resumo
            ? {
                id: `${id}-${index}`,
                contrato_api_id: id,
                rd_contratante: index === 0 ? '158155 - REITORIA' : '158366 - OUTRO CAMPUS',
                rd_numero: `NF-${index}`,
                rd_tipo: null,
                rd_dados_empenho: [{ numero_empenho: '2026NE000001' }],
              }
            : { id: `${id}-${index}`, contrato_api_id: id, raw_data: {} },
        ),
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

  it('no modo resumo busca só os campos usados do raw_data e remonta o objeto', async () => {
    state.rowsByContract.set('c1', 2);

    const faturas = await contratosApiService.getFaturasApi(['c1'], undefined, '158155', { resumo: true });

    expect(state.calls[0].select).not.toMatch(/(^|, )raw_data(,|$)/);
    expect(state.calls[0].select).toContain('rd_dados_empenho:raw_data->dados_empenho');
    // a segunda fatura é de outra unidade contratante e fica de fora, como no modo completo
    expect(faturas).toHaveLength(1);
    expect(faturas[0]).toEqual({
      id: 'c1-0',
      contrato_api_id: 'c1',
      raw_data: {
        contratante: '158155 - REITORIA',
        numero: 'NF-0',
        dados_empenho: [{ numero_empenho: '2026NE000001' }],
      },
    });
  });
});
