import { describe, expect, it } from 'vitest';

import {
  getLicitacaoLinks,
  getProposalStatus,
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
