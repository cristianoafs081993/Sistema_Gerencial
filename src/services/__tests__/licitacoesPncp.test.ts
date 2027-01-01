import { describe, expect, it } from 'vitest';

import { formatSessaoPregao, getFasePregao } from '@/lib/licitacoesPncp';
import {
  getLicitacaoLinks,
  getProposalStatus,
  isPregaoDeOutroOrgao,
  mapIrpPregaoItens,
  mapIrpPregaoParaLicitacao,
  mapLicitacaoPncpRow,
  mergePregaoItens,
  normalizeLicitacoesPncpSyncError,
} from '@/services/licitacoesPncp';

describe('licitacoesPncpService helpers', () => {
  it('normaliza linha de licitacao PNCP', () => {
    const mapped = mapLicitacaoPncpRow({
      id: 'lic-1',
      numero_controle_pncp: '10877412000168-1-000198/2025',
      cnpj_orgao: '10877412000168',
      ano_compra: 2025,
      sequencial_compra: 198,
      numero_compra: '90001',
      objeto_compra: 'Combustiveis',
      modalidade_id: 6,
      uasg_codigo: '158366',
      valor_total_estimado: '275841.38',
      srp: true,
      raw_data: { origem: 'pncp' },
      compras_gov_data: {},
      updated_at: '2026-05-04T12:00:00.000Z',
    });

    expect(mapped).toEqual(expect.objectContaining({
      id: 'lic-1',
      numeroControlePncp: '10877412000168-1-000198/2025',
      anoCompra: 2025,
      sequencialCompra: 198,
      uasgCodigo: '158366',
      valorTotalEstimado: 275841.38,
      srp: true,
    }));
  });

  it('normaliza linha de licitacao PNCP com CNPJ, ano e sequencial nulos ou ausentes', () => {
    const mapped = mapLicitacaoPncpRow({
      id: 'lic-2',
      numero_controle_pncp: '10877412000168-1-000198/2025-short',
      cnpj_orgao: null,
      ano_compra: null,
      sequencial_compra: null,
      raw_data: {},
      compras_gov_data: {},
      updated_at: '2026-05-04T12:00:00.000Z',
    });

    expect(mapped.cnpjOrgao).toBe('10877412000168');
    expect(mapped.anoCompra).toBe(2025);
    expect(mapped.sequencialCompra).toBe(198);
  });

  it('deriva status de propostas e links externos', () => {
    const row = mapLicitacaoPncpRow({
      id: 'lic-1',
      numero_controle_pncp: '10877412000168-1-000198/2025',
      cnpj_orgao: '10877412000168',
      ano_compra: 2025,
      sequencial_compra: 198,
      numero_compra: '90001',
      modalidade_id: 6,
      uasg_codigo: '158366',
      data_abertura_proposta: '2026-05-01T08:00:00.000Z',
      data_encerramento_proposta: '2026-05-10T09:00:00.000Z',
      link_sistema_origem: 'https://compras.gov.br/compra',
      raw_data: {},
      compras_gov_data: {},
      updated_at: '2026-05-04T12:00:00.000Z',
    });

    expect(getProposalStatus(row, new Date('2026-05-04T12:00:00.000Z'))).toBe('Aberta');
    expect(getLicitacaoLinks(row)).toEqual(expect.objectContaining({
      pncpUrl: 'https://pncp.gov.br/app/editais/10877412000168/2025/198',
      comprasGovUrl: 'https://compras.gov.br/compra',
      comprasKey: '15836605900012025',
    }));
  });

  it('traduz falha de fetch da edge function para mensagem operacional', () => {
    const error = normalizeLicitacoesPncpSyncError({
      name: 'FunctionsFetchError',
      message: 'Failed to fetch',
    });

    expect(error.message).toContain('sync-licitacoes-pncp');
    expect(error.message).toContain('function foi publicada');
  });
});

describe('mergePregaoItens', () => {
  it('junta os resultados ao item e soma o homologado', () => {
    const itens = mergePregaoItens(
      [
        { numero_item: 1, descricao: 'Botijão', valor_total_estimado: '4994.80', tem_resultado: true },
        { numero_item: 2, descricao: 'Fracassado', valor_total_estimado: 100, tem_resultado: false },
      ],
      [
        { numero_item: 1, sequencial_resultado: 1, fornecedor_nome: 'ZONA OESTE', valor_total_homologado: '4992' },
      ],
    );
    expect(itens[0]).toMatchObject({ numeroItem: 1, valorTotalEstimado: 4994.8, valorTotalHomologado: 4992, temResultado: true });
    expect(itens[0].resultados[0].fornecedorNome).toBe('ZONA OESTE');
    expect(itens[1]).toMatchObject({ valorTotalHomologado: null, resultados: [] });
  });
});

describe('mapPregaoExecucao', () => {
  it('calcula o a empenhar a partir do homologado', async () => {
    const { mapPregaoExecucao } = await import('@/services/licitacoesPncp');
    const execucao = mapPregaoExecucao({ fonte: 'Portal', valorHomologado: 30000, empenhado: '10000', liquidado: 4000, pago: 0, empenhos: [{ empenho: 'x', valor: '10000', naBaseLocal: true }] });
    expect(execucao).toMatchObject({ empenhado: 10000, aEmpenhar: 20000 });
    expect(execucao.empenhos[0]).toMatchObject({ valor: 10000, naBaseLocal: true, origem: 'exato' });
    expect(mapPregaoExecucao({ empenhos: [{ empenho: 'y', origem: 'provavel' }] }).empenhos[0].origem).toBe('provavel');
    expect(mapPregaoExecucao({ empenhado: 0, valorHomologado: null }).aEmpenhar).toBeNull();
  });
});

describe('pregão de outro órgão (irp_pregoes) na tela de Pregões', () => {
  const linha = {
    uasg_gerenciadora: '070008', ano_irp: 2026, sequencial_irp: 131, id_compra: '07000805001312026',
    modalidade: 'Pregão - Eletrônico', numero_controle_pncp: '05792645000128-1-000067/2026', processo: '6422/2026',
    objeto: 'Copa e cozinha', situacao_compra: 'Divulgada no PNCP', valor_estimado: 164847.03, valor_homologado: 93781.2,
    data_publicacao: '2026-09-14T04:00:15', data_abertura_propostas: '2026-09-14T08:00:00',
    data_encerramento_propostas: '2026-09-29T09:00:00', verificado_em: '2027-01-01T18:00:00Z',
  };

  it('fica no mesmo formato do pregão do IFRN', () => {
    const row = mapIrpPregaoParaLicitacao(linha, 'TRE-RN');
    expect(row).toMatchObject({ numeroCompra: '131', anoCompra: 2026, sequencialCompra: 67, uasgCodigo: '070008', uasgNome: 'TRE-RN', srp: true });
    expect(getFasePregao(row)).toBe('homologado');
    expect(formatSessaoPregao(row.dataEncerramentoProposta)).toContain('09:00');
    expect(getLicitacaoLinks(row)).toMatchObject({
      pncpUrl: expect.stringContaining('/05792645000128/2026/67'),
      comprasGovUrl: expect.stringContaining('compra=07000805001312026'),
    });
    expect(getFasePregao(mapIrpPregaoParaLicitacao({ ...linha, situacao_compra: 'Revogada' }, null))).toBe('cancelado');
    expect(isPregaoDeOutroOrgao(row)).toBe(true);
    expect(isPregaoDeOutroOrgao({ uasgCodigo: '158366' })).toBe(false);
  });

  it('converte os itens, com e sem vencedor', () => {
    const base = { numero: 5, descricao: 'Copo', quantidade: 160, valorUnitarioEstimado: 5 };
    const [homologado, deserto] = mapIrpPregaoItens([
      { ...base, situacao: 'Homologado', valorUnitarioHomologado: 4, fornecedor: 'DESK CLEAR' },
      { ...base, numero: 6, situacao: 'Deserto', valorUnitarioHomologado: null, fornecedor: null },
    ]);
    expect(homologado).toMatchObject({ numeroItem: 5, valorTotalEstimado: 800, valorTotalHomologado: 640, temResultado: true });
    expect(homologado.resultados).toMatchObject([{ fornecedorNome: 'DESK CLEAR', valorUnitarioHomologado: 4 }]);
    expect(deserto).toMatchObject({ situacaoItem: 'Deserto', valorTotalHomologado: null, resultados: [] });
  });
});
