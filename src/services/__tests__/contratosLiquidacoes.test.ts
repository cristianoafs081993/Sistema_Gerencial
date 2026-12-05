// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  buildLiquidacoesFromFaturaEmpenhos,
  fetchLiquidacoesPorEmpenhos,
  type FaturaEmpenhoDbRow,
} from '@/services/contratosLiquidacoes';

function row(overrides: Partial<FaturaEmpenhoDbRow> = {}): FaturaEmpenhoDbRow {
  return {
    id: 'fe-1',
    numero_empenho: '2026NE000010',
    valor_empenho: '1000.50',
    subelemento: '37',
    empenho: { unidade_gestora: '158366' },
    fatura: {
      api_fatura_id: 501,
      numero_instrumento_cobranca: 'NF 12',
      situacao: 'Pago',
      valor_bruto: '300',
      valor_liquido: '290.10',
      data_emissao: '2026-03-10',
      data_vencimento: '2026-03-20',
      data_pagamento: '2026-03-25',
      processo: '23035.000001/2026-01',
      contratante: '158366 - IFRN/CAMPUS NATAL-CENTRAL',
      data_liquidacao: '2026-03-22',
    },
    contrato: { api_contrato_id: 9001, numero: '00012/2025', objeto: 'Limpeza' },
    ...overrides,
  };
}

function mockClient(rows: FaturaEmpenhoDbRow[]) {
  const calls: { table: string; keys: string[] }[] = [];
  const client = {
    from: vi.fn((table: string) => {
      const builder = {
        select: () => builder,
        in: (_column: string, keys: string[]) => {
          calls.push({ table, keys });
          return builder;
        },
        order: () => builder,
        range: async () => ({ data: rows, error: null }),
      };
      return builder;
    }),
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe('buildLiquidacoesFromFaturaEmpenhos', () => {
  it('mapeia fatura, contrato e empenho para a linha de liquidação', () => {
    const [liquidacao] = buildLiquidacoesFromFaturaEmpenhos([row()], '158366');

    expect(liquidacao).toEqual({
      contrato_api_id: 9001,
      contrato_numero: '00012/2025',
      contrato_objeto: 'Limpeza',
      fatura_id: 501,
      numero_instrumento_cobranca: 'NF 12',
      situacao: 'Pago',
      valor_bruto: 300,
      valor_liquido: 290.1,
      data_emissao: '2026-03-10',
      data_vencimento: '2026-03-20',
      data_pagamento: '2026-03-25',
      data_liquidacao: '2026-03-22',
      processo: '23035.000001/2026-01',
      empenho_numero: '2026NE000010',
      valor_empenho: 1000.5,
      subelemento: '37',
    });
  });

  it('ignora empenho de mesmo número emitido por outra UG', () => {
    const rows = [
      row(),
      row({ id: 'fe-2', empenho: { unidade_gestora: '158887' }, fatura: { ...row().fatura!, api_fatura_id: 777 } }),
    ];

    const result = buildLiquidacoesFromFaturaEmpenhos(rows, '158366');

    expect(result.map((item) => item.fatura_id)).toEqual([501]);
  });

  it('sem empenho vinculado, usa a UG contratante da fatura', () => {
    const rows = [
      row({ empenho: null }),
      row({ id: 'fe-2', empenho: null, fatura: { ...row().fatura!, api_fatura_id: 777, contratante: '158155 - IF DO RN' } }),
    ];

    expect(buildLiquidacoesFromFaturaEmpenhos(rows, '158366').map((item) => item.fatura_id)).toEqual([501]);
    expect(buildLiquidacoesFromFaturaEmpenhos(rows, '158155').map((item) => item.fatura_id)).toEqual([777]);
  });

  it('remove duplicadas e ordena da fatura mais recente para a mais antiga', () => {
    const antiga = row({ id: 'fe-2', fatura: { ...row().fatura!, api_fatura_id: 400, data_emissao: '2026-01-05' } });
    const result = buildLiquidacoesFromFaturaEmpenhos([antiga, row(), row({ id: 'fe-3' })], '158366');

    expect(result.map((item) => item.fatura_id)).toEqual([501, 400]);
  });
});

describe('fetchLiquidacoesPorEmpenhos', () => {
  it('consulta o banco pelas variações do número do empenho, sem chamar a API pública', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { client, calls } = mockClient([row()]);

    const result = await fetchLiquidacoesPorEmpenhos(client, ['15836626435 2026NE000010'], '158366');

    expect(result).toHaveLength(1);
    expect(calls[0].table).toBe('contratos_api_fatura_empenhos');
    expect(calls[0].keys).toContain('2026NE000010');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('não consulta nada quando não há empenho válido', async () => {
    const { client } = mockClient([]);

    await expect(fetchLiquidacoesPorEmpenhos(client, ['', '  '], '158366')).resolves.toEqual([]);
    expect(client.from).not.toHaveBeenCalled();
  });
});
