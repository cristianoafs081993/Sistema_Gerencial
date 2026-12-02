// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as lib from '@/lib/licitacoesPncp';

import {
  DEFAULT_PNCP_UASGS,
  IFRN_CNPJ,
  IFRN_UASG_CATALOG,
  buildComprasGovCompraKey,
  buildPncpCompraUrl,
  buildPncpItemsUrl,
  buildPncpPublicationUrl,
  mapPncpCompra,
  normalizePncpDate,
  pncpCompraMatchesItemSearch,
  splitPncpDateRange,
} from '@/lib/licitacoesPncp';

describe('licitacoesPncp helpers', () => {
  it('normaliza compra retornada pelo PNCP', () => {
    const mapped = mapPncpCompra({
      numeroControlePNCP: '10877412000168-1-000198/2025',
      anoCompra: 2025,
      sequencialCompra: 198,
      numeroCompra: '90001',
      processo: '23035001765202521',
      objetoCompra: 'Prestacao de servico de recepcao',
      modalidadeId: 6,
      modalidadeNome: 'Pregao - Eletronico',
      modoDisputaId: 1,
      modoDisputaNome: 'Aberto',
      situacaoCompraId: 1,
      situacaoCompraNome: 'Divulgada no PNCP',
      srp: false,
      valorTotalEstimado: 103582.32,
      dataPublicacaoPncp: '2026-04-22T07:05:23',
      orgaoEntidade: {
        cnpj: '10877412000168',
        razaoSocial: 'INSTITUTO FEDERAL DO RIO GRANDE DO NORTE',
      },
      unidadeOrgao: {
        codigoUnidade: '158366',
        nomeUnidade: 'CAMPUS CURRAIS NOVOS',
        ufSigla: 'RN',
      },
      amparoLegal: {
        codigo: 1,
        nome: 'Lei 14.133/2021, Art. 28, I',
      },
    });

    expect(mapped).toEqual(expect.objectContaining({
      numero_controle_pncp: '10877412000168-1-000198/2025',
      cnpj_orgao: '10877412000168',
      ano_compra: 2025,
      sequencial_compra: 198,
      numero_compra: '90001',
      modalidade_id: 6,
      uasg_codigo: '158366',
      valor_total_estimado: 103582.32,
      srp: false,
    }));
  });

  it('divide intervalos em janelas aceitas pelo PNCP', () => {
    expect(splitPncpDateRange('20250101', '20260115')).toEqual([
      { dataInicial: '20250101', dataFinal: '20251231' },
      { dataInicial: '20260101', dataFinal: '20260115' },
    ]);
  });

  it('normaliza datas e monta links operacionais', () => {
    expect(normalizePncpDate('2026-05-04')).toBe('20260504');
    expect(buildPncpCompraUrl('10877412000168', 2025, 198)).toBe(
      'https://pncp.gov.br/app/editais/10877412000168/2025/198',
    );
    expect(buildPncpCompraUrl(null, 2025, 198)).toBe(
      'https://pncp.gov.br/app/editais/10877412000168/2025/198',
    );
    expect(buildPncpCompraUrl('10.877.412/0001-68', 2025, 198)).toBe(
      'https://pncp.gov.br/app/editais/10877412000168/2025/198',
    );
    expect(buildPncpCompraUrl('10877412000168', '2025', '000198')).toBe(
      'https://pncp.gov.br/app/editais/10877412000168/2025/198',
    );
    expect(buildComprasGovCompraKey('158366', 6, '90001', 2025)).toBe('15836605900012025');
  });

  it('monta consulta institucional sem limitar UASG nem enviar tamanho de pagina rejeitado', () => {
    const institutionalUrl = buildPncpPublicationUrl({
      cnpj: IFRN_CNPJ,
      dataInicial: '20250401',
      dataFinal: '20250430',
      modalidadeId: 6,
      pagina: 1,
    });
    const campusUrl = buildPncpPublicationUrl({
      cnpj: IFRN_CNPJ,
      unidadeCodigo: '158366',
      dataInicial: '20250401',
      dataFinal: '20250430',
      modalidadeId: 6,
      pagina: 1,
    });

    expect(institutionalUrl).toContain('cnpj=10877412000168');
    expect(institutionalUrl).not.toContain('codigoUnidadeAdministrativa');
    expect(institutionalUrl).not.toContain('tamanhoPagina');
    expect(campusUrl).toContain('codigoUnidadeAdministrativa=158366');
  });

  it('monta endpoint de itens e compara termo normalizado no payload de itens', () => {
    expect(buildPncpItemsUrl({
      cnpj: IFRN_CNPJ,
      anoCompra: 2025,
      sequencialCompra: 198,
      pagina: 1,
      tamanhoPagina: 100,
    })).toBe('https://pncp.gov.br/api/pncp/v1/orgaos/10877412000168/compras/2025/198/itens?pagina=1&tamanhoPagina=100');

    expect(pncpCompraMatchesItemSearch({
      itens: [
        { numeroItem: 1, descricao: 'Serviço de manutenção predial' },
        { numeroItem: 2, descricao: 'Computador portátil' },
      ],
    }, 'manutencao')).toBe(true);
    expect(pncpCompraMatchesItemSearch({ itens: [{ descricao: 'Cadeiras' }] }, 'notebook')).toBe(false);
  });

  it('mantem catalogo interno de UASGs IFRN com CNPJ para sincronizacao', () => {
    expect(DEFAULT_PNCP_UASGS).toEqual([
      '152711',
      '152756',
      '152757',
      '154582',
      '154838',
      '154839',
      '154840',
      '158155',
      '158365',
      '158366',
      '158367',
      '158368',
      '158369',
      '158370',
      '158371',
      '158372',
      '158373',
      '158374',
      '158375',
    ]);
    expect(new Set(DEFAULT_PNCP_UASGS).size).toBe(DEFAULT_PNCP_UASGS.length);
    expect(IFRN_UASG_CATALOG.every((item) => item.cnpj === IFRN_CNPJ)).toBe(true);
    expect(IFRN_UASG_CATALOG.every((item) => item.codigoOrgao === '26435')).toBe(true);
    expect(IFRN_UASG_CATALOG.find((item) => item.codigo === '158366')?.aliases).toEqual(['Jucurutu', 'Parelhas']);
    expect(IFRN_UASG_CATALOG.find((item) => item.codigo === '158155')?.aliases).toEqual(['Lajes', 'Natal - Zona Leste (EAD)']);
  });
});

describe('fase 2: itens, resultados e fases do pregão', () => {

  it('mapeia item e resultado no formato real do PNCP', () => {
    const item = lib.mapPncpItem('10877412000168-1-000077/2026', {
      numeroItem: 1,
      descricao: 'Botijão Para Gás',
      materialOuServicoNome: 'Material',
      valorUnitarioEstimado: 124.87,
      valorTotal: 4994.8,
      quantidade: 40,
      unidadeMedida: 'Unidade',
      situacaoCompraItemNome: 'Homologado',
      temResultado: true,
      dataAtualizacao: '2026-05-29T15:44:56',
    });
    expect(item).toMatchObject({ numero_item: 1, valor_total_estimado: 4994.8, tem_resultado: true, situacao_item: 'Homologado' });

    const resultado = lib.mapPncpResultado('10877412000168-1-000077/2026', 1, {
      numeroItem: 1,
      niFornecedor: '55806684000105',
      nomeRazaoSocialFornecedor: 'ZONA OESTE COMERCIO LTDA',
      porteFornecedorNome: 'ME',
      quantidadeHomologada: 40,
      valorUnitarioHomologado: 124.8,
      valorTotalHomologado: 4992,
      percentualDesconto: 0,
      ordemClassificacaoSrp: 1,
      dataResultado: '2026-05-29',
      sequencialResultado: 1,
      situacaoCompraItemResultadoNome: 'Informado',
    });
    expect(resultado).toMatchObject({ fornecedor_ni: '55806684000105', valor_total_homologado: 4992, data_resultado: '2026-05-29', sequencial_resultado: 1 });
  });

  it('ignora item sem número', () => {
    expect(lib.mapPncpItem('x', { descricao: 'sem número' })).toBeNull();
  });

  it('só relê itens de compra nova, nunca lida ou alterada depois da última leitura', () => {
    expect(lib.compraPrecisaSincronizarItens(undefined, '2026-05-29T15:44:56Z')).toBe(true);
    expect(lib.compraPrecisaSincronizarItens({ itens_sincronizados_em: null }, null)).toBe(true);
    expect(lib.compraPrecisaSincronizarItens({ itens_sincronizados_em: '2026-06-01T00:00:00Z' }, '2026-05-29T15:44:56Z')).toBe(false);
    expect(lib.compraPrecisaSincronizarItens({ itens_sincronizados_em: '2026-05-01T00:00:00Z' }, '2026-05-29T15:44:56Z')).toBe(true);
  });

  it('planeja as janelas da rotação com a mais recente sempre e o cursor para as antigas', () => {
    expect(lib.planRotateWindows(12, null)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(lib.planRotateWindows(12, 5)).toEqual([0, 5, 6, 7, 8, 9, 10, 11, 1, 2, 3, 4]);
    expect(lib.planRotateWindows(12, 99)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(lib.planRotateWindows(1, 3)).toEqual([0]);
    expect(lib.planRotateWindows(0, 1)).toEqual([]);
  });

  it('avança o cursor da rotação e volta ao início depois da janela mais antiga', () => {
    expect(lib.nextRotateCursor(12, 4, 1)).toBe(5);
    expect(lib.nextRotateCursor(12, 11, 9)).toBe(1);
    expect(lib.nextRotateCursor(12, null, 7)).toBe(7);
    expect(lib.nextRotateCursor(1, null, 1)).toBe(1);
  });

  it('classifica a fase do pregão', () => {
    const now = new Date('2026-06-01T12:00:00Z');
    const base = { situacaoCompraId: 1, dataEncerramentoProposta: '2026-06-10T09:00:00Z', valorTotalHomologado: null };
    expect(lib.getFasePregao(base, now)).toBe('propostas');
    expect(lib.getFasePregao({ ...base, dataEncerramentoProposta: '2026-05-10T09:00:00Z' }, now)).toBe('julgamento');
    expect(lib.getFasePregao({ ...base, valorTotalHomologado: 10 }, now)).toBe('homologado');
    expect(lib.getFasePregao({ ...base, situacaoCompraId: 2 }, now)).toBe('cancelado');
    expect(lib.getFasePregao({ ...base, situacaoCompraId: 4 }, now)).toBe('suspenso');
  });

  it('calcula a economia só nos itens com resultado', () => {
    const economia = lib.calcularEconomia([
      { valorTotalEstimado: 1000, valorTotalHomologado: 800 },
      { valorTotalEstimado: 500, valorTotalHomologado: null },
    ]);
    expect(economia).toEqual({ estimado: 1000, homologado: 800, valor: 200, percentual: 0.2 });
  });

  it('mostra o horário da sessão como publicado no edital', () => {
    expect(lib.formatSessaoPregao('2026-06-10T09:00:00.000Z')).toContain('09:00');
    expect(lib.formatSessaoPregao(null)).toBe('-');
  });

});

describe('fase 3: vínculo pregão → empenho pelo Portal da Transparência', () => {
  it('monta o número da licitação no formato NNNNNAAAA', () => {
    expect(lib.buildPortalLicitacaoNumero('90003', 2026)).toBe('900032026');
    expect(lib.buildPortalLicitacaoNumero('3', 2025)).toBe('000032025');
    expect(lib.buildPortalLicitacaoNumero(null, 2025)).toBeNull();
  });

  it('lê valores em formato brasileiro ou numérico', () => {
    expect(lib.parsePortalValor('1.234,56')).toBe(1234.56);
    expect(lib.parsePortalValor('1234.56')).toBe(1234.56);
    expect(lib.parsePortalValor(10)).toBe(10);
    expect(lib.parsePortalValor('')).toBeNull();
  });

  it('mapeia o EmpenhoComprasDTO e tira a UG emitente do código completo', () => {
    const row = lib.mapPortalEmpenhoLicitacao('ctrl', {
      empenho: '158366264352026NE000123',
      empenhoResumido: '2026NE000123',
      dataEmissao: '10/06/2026',
      valor: '4.992,00',
      observacao: 'Pregão 90003/2026',
    });
    expect(row).toMatchObject({ ug_emitente: '158366', empenho_resumido: '2026NE000123', data_emissao: '2026-06-10', valor: 4992 });
    expect(lib.mapPortalEmpenhoLicitacao('ctrl', {})).toBeNull();
  });
});
