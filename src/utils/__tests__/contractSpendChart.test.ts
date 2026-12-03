import { describe, expect, it } from 'vitest';
import {
  CONTRACT_SPEND_COLORS,
  CONTRACT_SPEND_OTHERS_KEY,
  buildContractSpendChart,
  getContractShortName,
  getContractSpendDataKey,
  getContractSpendInvoiceName,
} from '@/utils/contractSpendChart';

const period = { startDate: '2026-01-01', endDate: '2026-12-31' };
const today = new Date('2026-04-15T12:00:00');

const contratos = Array.from({ length: 7 }, (_, index) => ({
  id: `c${index + 1}`,
  numero: `0000${index + 1}/2025`,
  fornecedor_nome: `FORNECEDOR ${index + 1} LTDA`,
}));

// c1 gasta mais, c7 gasta menos.
const faturas = contratos.flatMap((contrato, index) => [
  { contrato_api_id: contrato.id, data_emissao: '2026-01-10', situacao: 'Pago', valor_liquido: (7 - index) * 1000 },
  {
    contrato_api_id: contrato.id,
    data_emissao: '2026-03-05',
    situacao: contrato.id === 'c6' ? 'Pendente' : 'SIAFI Apropriado',
    valor_liquido: 0,
    valor_bruto: (7 - index) * 100,
  },
]);

describe('buildContractSpendChart', () => {
  it('destaca os 5 maiores contratos e junta o restante em Outros', () => {
    const chart = buildContractSpendChart(contratos, faturas, { criterion: 'maiores', period, today });

    expect(chart.series.map((serie) => serie.contratoId)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
    expect(chart.series.map((serie) => serie.color)).toEqual(CONTRACT_SPEND_COLORS);
    expect(chart.others).toEqual({ count: 2, total: 2000 + 200 + 1000 + 100 });
    expect(chart.spendByContractId).toMatchObject({ c1: 7700, c6: 2200, c7: 1100 });
    expect(chart.total).toBe(28000 + 2800);
  });

  it('soma as faturas por contrato no mes e preenche meses sem fatura no meio do periodo', () => {
    const chart = buildContractSpendChart(contratos, faturas, { criterion: 'maiores', period, today });

    expect(chart.months.map((month) => month.monthKey)).toEqual(['2026-01', '2026-02', '2026-03']);
    const janeiro = chart.months[0];
    expect(janeiro[getContractSpendDataKey('c1')]).toBe(7000);
    expect(janeiro[CONTRACT_SPEND_OTHERS_KEY]).toBe(2000 + 1000);
    expect(janeiro.total).toBe(28000);
    // usa o valor bruto quando o liquido vem zerado
    expect(chart.months[2][getContractSpendDataKey('c1')]).toBe(700);
    expect(chart.months[1].total).toBe(0);
  });

  it('omite o mes corrente enquanto nao houver fatura emitida nele', () => {
    const chart = buildContractSpendChart(contratos, faturas, {
      criterion: 'maiores',
      period,
      today: new Date('2026-04-02T12:00:00'),
    });
    const comAbril = buildContractSpendChart(
      contratos,
      [...faturas, { contrato_api_id: 'c1', data_emissao: '2026-04-01', valor_liquido: 5 }],
      { criterion: 'maiores', period, today: new Date('2026-04-02T12:00:00') },
    );

    expect(chart.months.map((month) => month.monthKey)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(comAbril.months.map((month) => month.monthKey)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
  });

  it('deixa repasses pontuais fora de 5 maiores e manda para Outros', () => {
    const mensal = (id: string, valor: number) =>
      ['01', '02', '03'].map((mes) => ({ contrato_api_id: id, data_emissao: `2026-${mes}-05`, valor_liquido: valor }));
    const lista = [
      { id: 'limpeza', numero: '00001/2024', fornecedor_nome: 'LIMPEZA' },
      { id: 'vigilancia', numero: '00002/2024', fornecedor_nome: 'VIGILANCIA' },
      { id: 'fundacao', numero: '00003/2026', fornecedor_nome: 'FUNDACAO' },
      { id: 'obra', numero: '00004/2024', fornecedor_nome: 'OBRA' },
    ];
    const chart = buildContractSpendChart(
      lista,
      [
        ...mensal('limpeza', 200),
        ...mensal('vigilancia', 100),
        // repasse único gigante
        { contrato_api_id: 'fundacao', data_emissao: '2026-02-10', valor_liquido: 2000 },
        // 3 meses, mas 90% num mês só
        { contrato_api_id: 'obra', data_emissao: '2026-01-10', valor_liquido: 50 },
        { contrato_api_id: 'obra', data_emissao: '2026-02-10', valor_liquido: 50 },
        { contrato_api_id: 'obra', data_emissao: '2026-03-10', valor_liquido: 900 },
      ],
      { criterion: 'maiores', period, today },
    );

    expect(chart.series.map((serie) => serie.contratoId)).toEqual(['limpeza', 'vigilancia']);
    expect(chart.others).toEqual({ count: 2, total: 3000 });
    expect(chart.excludedOneOff).toBe(2);
    expect(chart.months[1][CONTRACT_SPEND_OTHERS_KEY]).toBe(2050);

    // em Favoritos a escolha é do usuário: o repasse pode aparecer
    const favoritos = buildContractSpendChart(lista, [{ contrato_api_id: 'fundacao', data_emissao: '2026-02-10', valor_liquido: 2000 }], {
      criterion: 'favoritos',
      favoriteIds: new Set(['fundacao']),
      period,
      today,
    });
    expect(favoritos.series.map((serie) => serie.contratoId)).toEqual(['fundacao']);
  });

  it('mostra uma linha por contrato mesmo com varias faturas do mesmo contrato no mes', () => {
    const chart = buildContractSpendChart(
      [{ id: 'x', numero: '00329/2025', fornecedor_nome: 'PRIME CONSULTORIA E ASSESSORIA EMPRESARIAL LTDA' }],
      [
        { contrato_api_id: 'x', data_emissao: '2026-02-01', situacao: 'Pago', valor_liquido: 100 },
        { contrato_api_id: 'x', data_emissao: '2026-02-20', situacao: 'Pago', valor_liquido: 50 },
      ],
      { criterion: 'maiores', period, today },
    );

    expect(chart.series).toHaveLength(1);
    expect(chart.months[1][getContractSpendDataKey('x')]).toBe(150);
  });

  it('usa os favoritos do usuario e mantem a cor de quem ja estava entre os maiores', () => {
    const chart = buildContractSpendChart(contratos, faturas, {
      criterion: 'favoritos',
      favoriteIds: new Set(['c7', 'c2']),
      period,
      today,
    });

    expect(chart.series.map((serie) => serie.contratoId)).toEqual(['c2', 'c7']);
    expect(chart.series[0].color).toBe(CONTRACT_SPEND_COLORS[1]);
    expect(chart.series[1].color).toBe(CONTRACT_SPEND_COLORS[0]);
    expect(chart.others.count).toBe(5);
  });

  it('limita favoritos a 5 e informa quantos atendem ao criterio', () => {
    const chart = buildContractSpendChart(contratos, faturas, {
      criterion: 'favoritos',
      favoriteIds: new Set(contratos.map((contrato) => contrato.id)),
      period,
      today,
    });

    expect(chart.series).toHaveLength(5);
    expect(chart.criterionMatches).toBe(7);
  });

  it('ignora faturas fora do periodo e de contratos que nao estao na lista', () => {
    const chart = buildContractSpendChart(
      contratos.slice(0, 1),
      [
        { contrato_api_id: 'c1', data_emissao: '2025-12-31', valor_liquido: 999 },
        { contrato_api_id: 'outro', data_emissao: '2026-01-10', valor_liquido: 999 },
        { contrato_api_id: 'c1', data_emissao: '2026-01-10T10:00:00Z', valor_liquido: 10 },
      ],
      { criterion: 'maiores', period, today },
    );

    expect(chart.total).toBe(10);
  });
});

describe('getContractShortName', () => {
  it('encurta o nome do fornecedor para a legenda', () => {
    expect(getContractShortName('PRIME CONSULTORIA E ASSESSORIA EMPRESARIAL LTDA')).toBe('PRIME CONSULTORIA');
    expect(getContractShortName('COMPANHIA ENERGETICA DO RIO GRANDE DO NORTE COSERN')).toBe('COMPANHIA ENERGETICA');
    expect(getContractShortName('BRS SUPRIMENTOS CORPORATIVOS S/A')).toBe('BRS SUPRIMENTOS');
    expect(getContractShortName('J & J COMERCIO DE ALIMENTOS LTDA')).toBe('J & J COMERCIO');
    expect(getContractShortName('JAVE YIRE SERVICOS LTDA.')).toBe('JAVE YIRE SERVICOS');
    expect(getContractShortName('', '00001/2026')).toBe('00001/2026');
  });
});

describe('getContractSpendInvoiceName e invoicesByMonth', () => {
  it('monta o nome da fatura a partir de tipo/numero ou fallback seguro', () => {
    expect(
      getContractSpendInvoiceName({
        numero_instrumento_cobranca: '48161',
        raw_data: { tipolistafatura: 'Nota Fiscal' },
      }),
    ).toBe('Nota Fiscal 48161');
    expect(getContractSpendInvoiceName({ numero_instrumento_cobranca: '9910' })).toBe('Fatura 9910');
    expect(getContractSpendInvoiceName({ api_fatura_id: 555 })).toBe('Fatura #555');
    expect(getContractSpendInvoiceName({})).toBe('Fatura sem número');
  });

  it('agrupa faturas detalhadas por mes ordenadas por valor mantendo processo, empenho e observacao', () => {
    const chart = buildContractSpendChart(
      contratos.slice(0, 2),
      [
        {
          id: 'fat-2',
          contrato_api_id: 'c2',
          numero_instrumento_cobranca: '102',
          data_emissao: '2026-04-05',
          situacao: 'Pendente',
          valor_liquido: 500,
          processo: '23057.000222/2026-01',
        },
        {
          id: 'fat-1',
          contrato_api_id: 'c1',
          numero_instrumento_cobranca: '101',
          mes_referencia: '03',
          ano_referencia: '2026',
          data_emissao: '2026-04-12',
          data_pagamento: '2026-04-18',
          situacao: 'Pago',
          valor_liquido: 2000,
          valor_bruto: 2200,
          informacao_complementar: 'Serviço mensal de vigilância',
          raw_data: {
            tipolistafatura: 'Nota Fiscal',
            dados_empenho: [{ numero_empenho: '2026NE000010' }],
          },
        },
      ],
      { criterion: 'maiores', period, today },
    );

    const abril = chart.invoicesByMonth['2026-04'];
    expect(abril).toHaveLength(2);
    expect(abril[0]).toMatchObject({
      id: 'fat-1',
      faturaNome: 'Nota Fiscal 101',
      referencia: '03/2026',
      empenhos: ['2026NE000010'],
      informacaoComplementar: 'Serviço mensal de vigilância',
      valor: 2000,
      valorBruto: 2200,
    });
    expect(abril[1]).toMatchObject({
      id: 'fat-2',
      faturaNome: 'Fatura 102',
      processo: '23057.000222/2026-01',
      valor: 500,
    });
  });
});
