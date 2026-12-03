import { describe, expect, it } from 'vitest';

import {
  mapAtaEmpenhos,
  buildAtaItemSearchFilter,
  buildAtaSearchFilter,
  buildItemSaldoSearchFilter,
  mapAtaItemSaldoRow,
  mapAtaRegistroPrecoRow,
  mapAtaRegistroPrecoUnidadeRow,
} from '@/services/atasRegistroPrecos';

describe('atasRegistroPrecosService helpers', () => {
  it('inclui itens materializados na busca principal de atas', () => {
    expect(buildAtaSearchFilter('caf%C_')).toContain('itens_texto_pesquisa.ilike.%caf\\%C\\_%');
  });

  it('busca a correspondencia de item por descricao, codigo e fornecedor', () => {
    const filter = buildAtaItemSearchFilter('Fornecedor');

    expect(filter).toContain('codigo_item.ilike.%Fornecedor%');
    expect(filter).toContain('descricao_item.ilike.%Fornecedor%');
    expect(filter).toContain('fornecedor_nome.ilike.%Fornecedor%');
    expect(filter).toContain('fornecedor_ni.ilike.%Fornecedor%');
  });

  it('inicia linhas agregadas sem correspondencia de item selecionada', () => {
    expect(mapAtaRegistroPrecoRow({
      id: 'ata-1',
      ata_key: '158366-0001/2026',
      numero_ata: '0001/2026',
      unidade_gerenciadora_codigo: '158366',
      updated_at: '2026-05-27T10:00:00.000Z',
    })).toMatchObject({
      itemCorrespondente: null,
    });
  });

  it('mapeia unidades cotistas com quantidade registrada e saldo de empenho', () => {
    const mapped = mapAtaRegistroPrecoUnidadeRow({
      id: 'u-1',
      unidade_item_key: '158366-00001/2026-00001-461517-55806684000105-158369',
      item_key: '158366-00001/2026-00001-461517-55806684000105',
      ata_key: '158366-00001/2026',
      unidade_codigo: '158369',
      unidade_nome: 'INST.FED.DO RN/CAMPUS NATAL - CENTRAL',
      quantidade_autorizada: null,
      quantidade_utilizada: null,
      saldo_quantidade: null,
      raw_data: {
        tipoUnidade: 'PARTICIPANTE',
        numeroItem: '00001',
        quantidadeRegistrada: 150,
        saldoRemanejamentoEmpenho: 150,
      },
    });

    expect(mapped).toMatchObject({
      unidadeCodigo: '158369',
      tipoUnidade: 'PARTICIPANTE',
      numeroItem: '00001',
      quantidadeRegistrada: 150,
      saldoRemanejamento: 150,
    });
  });
});

describe('itens com saldo', () => {
  it('mapeia a linha da view de saldo por item e unidade', () => {
    const mapped = mapAtaItemSaldoRow({
      linha_key: 'k',
      item_key: 'i',
      ata_key: 'a',
      numero_ata: '00002/2026',
      unidade_gerenciadora_codigo: '158366',
      numero_item: '00001',
      dias_para_vencer: 12,
      vigente: true,
      valor_unitario: '124.8',
      quantidade_registrada: '40',
      saldo_empenho: '6',
      percentual_saldo: '0.15',
      valor_saldo: '748.8',
      aceita_adesao: true,
      unidade_codigo: '158366',
      tipo_unidade: 'GERENCIADORA',
    });
    expect(mapped).toMatchObject({
      diasParaVencer: 12,
      valorUnitario: 124.8,
      quantidadeRegistrada: 40,
      saldoEmpenho: 6,
      percentualSaldo: 0.15,
      valorSaldo: 748.8,
      aceitaAdesao: true,
      tipoUnidade: 'GERENCIADORA',
    });
  });

  it('busca itens por descricao, codigo, fornecedor, ata e objeto sem quebrar o filtro do PostgREST', () => {
    const filter = buildItemSaldoSearchFilter('papel, A4 (resma)');
    expect(filter).toContain('descricao_item.ilike.%papel  A4  resma %');
    expect(filter.split(',')).toHaveLength(5);
  });
});

describe('empenhos da ata', () => {
  it('mapeia os vinculos e descarta linhas sem empenho', () => {
    const rows = mapAtaEmpenhos([
<<<<<<< HEAD
      { numeroItem: '00015', empenho: '2026NE000110', ugEmitente: '158373', origem: 'exato', contrato: '00222/2026', dataEmissao: '2026-09-01', quantidade: 1, valorItem: 354.64, valorEmpenho: '354.64', valorLiquidado: 300, valorPago: null, naBaseSiafi: true },
=======
      { numeroItem: '00015', empenho: '2026NE000110', ugEmitente: '158373', origem: 'exato', dataEmissao: '2026-09-01', quantidade: 1, valorItem: 354.64, valorEmpenho: '354.64', valorLiquidado: 300, valorPago: null, naBaseSiafi: true },
>>>>>>> 62384109d59a1568d42506a21c7182e656555b35
      { empenho: '2026NE000200', origem: 'provavel', naBaseSiafi: false },
      { numeroItem: '00001' },
    ]);
    expect(rows).toHaveLength(2);
<<<<<<< HEAD
    expect(rows[0]).toMatchObject({ numeroItem: '00015', origem: 'exato', contrato: '00222/2026', valorEmpenho: 354.64, valorPago: null, naBaseSiafi: true });
=======
    expect(rows[0]).toMatchObject({ numeroItem: '00015', origem: 'exato', valorEmpenho: 354.64, valorPago: null, naBaseSiafi: true });
>>>>>>> 62384109d59a1568d42506a21c7182e656555b35
    expect(rows[1]).toMatchObject({ numeroItem: null, origem: 'provavel', naBaseSiafi: false });
    expect(mapAtaEmpenhos(null)).toEqual([]);
  });
});
