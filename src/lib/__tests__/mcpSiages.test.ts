import { describe, expect, it } from 'vitest';

import {
  diasAteVencer,
  extractLicitacaoItens,
  isAtaVigente,
  pncpLink,
  summarizeOrcamento,
} from '../../../supabase/functions/_shared/mcp_siages';

describe('summarizeOrcamento', () => {
  const atividades = [
    { valor_total: '1000.00', natureza_despesa: '339030' },
    { valor_total: 500, natureza_despesa: '339039' },
  ];
  const empenhos = [
    { valor: '300', status: 'pendente', tipo: 'exercicio', data_empenho: '2026-03-01', valor_liquidado_oficial: '100', valor_pago_oficial: '50', natureza_despesa: '339030' },
    { valor: 200, status: 'pago', tipo: 'exercicio', data_empenho: '2026-05-10', valor_liquidado: 200, valor_pago_oficial: 200, natureza_despesa: '339039' },
    { valor: 999, status: 'cancelado', tipo: 'exercicio', data_empenho: '2026-06-01', natureza_despesa: '339030' },
    { valor: 400, status: 'pendente', tipo: 'exercicio', data_empenho: '2025-12-20', natureza_despesa: '339030' },
    { valor: 800, status: 'pendente', tipo: 'rap', data_empenho: '2024-02-01', rap_inscrito: 800, rap_a_liquidar: 300, rap_liquidado: 500, rap_pago: 450 },
  ];

  it('soma o exercício do ano sem cancelados e separa restos a pagar', () => {
    const resumo = summarizeOrcamento({ atividades, empenhos, ano: 2026, groupBy: null });
    expect(resumo.exercicio).toEqual({
      planejado: 1500,
      empenhado: 500,
      liquidado: 300,
      pago: 250,
      saldo_a_empenhar: 1000,
      percentual_empenhado: 33.33,
      quantidade_empenhos: 2,
    });
    expect(resumo.restos_a_pagar).toEqual({ quantidade_empenhos: 1, inscrito: 800, a_liquidar: 300, liquidado: 500, pago: 450 });
    expect(resumo).not.toHaveProperty('por_grupo');
  });

  it('prefere o liquidado oficial do SIAFI ao calculado', () => {
    const resumo = summarizeOrcamento({
      atividades: [],
      empenhos: [{ valor: 100, status: 'pendente', tipo: 'exercicio', data_empenho: '2026-01-01', valor_liquidado: 10, valor_liquidado_oficial: 0 }],
      ano: 2026,
      groupBy: null,
    });
    expect(resumo.exercicio.liquidado).toBe(0);
    expect(resumo.exercicio.percentual_empenhado).toBeNull();
  });

  it('agrupa por natureza de despesa, ordenado pelo empenhado', () => {
    const resumo = summarizeOrcamento({ atividades, empenhos, ano: 2026, groupBy: 'natureza_despesa' });
    expect(resumo.por_grupo?.map((grupo) => [grupo.natureza_despesa, grupo.planejado, grupo.empenhado])).toEqual([
      ['339030', 1000, 300],
      ['339039', 500, 200],
    ]);
  });

  it('sem ano, considera todos os empenhos do exercício', () => {
    expect(summarizeOrcamento({ atividades, empenhos, ano: null, groupBy: null }).exercicio.empenhado).toBe(900);
  });
});

describe('licitações e atas', () => {
  it('monta o link do PNCP a partir do número de controle', () => {
    expect(pncpLink('10877412000168-1-000123/2026')).toBe('https://pncp.gov.br/app/editais/10877412000168/2026/123');
    expect(pncpLink('invalido')).toBeNull();
  });

  it('extrai itens baixados do PNCP com limite', () => {
    const raw = { itens: [{ numeroItem: 1, descricao: 'Toner', quantidade: 10, valorUnitarioEstimado: 99.9 }, { numeroItem: 2 }] };
    const { itens, total } = extractLicitacaoItens(raw, 1);
    expect(total).toBe(2);
    expect(itens).toEqual([expect.objectContaining({ numero_item: 1, descricao: 'Toner', quantidade: 10, valor_unitario_estimado: 99.9 })]);
    expect(extractLicitacaoItens(null)).toEqual({ itens: [], total: 0 });
  });

  it('calcula vigência e dias para vencer', () => {
    expect(isAtaVigente('2026-11-28T00:00:00Z', '2026-11-28')).toBe(true);
    expect(isAtaVigente('2026-11-27', '2026-11-28')).toBe(false);
    expect(isAtaVigente(null, '2026-11-28')).toBe(false);
    expect(diasAteVencer('2026-12-08T12:00:00Z', Date.parse('2026-11-28T12:00:00Z'))).toBe(10);
  });
});
