import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import { ContratoApiDetailsSheet } from '@/components/contratos/ContratoApiDetailsSheet';
import * as pncpService from '@/services/pncpContratos';
import type { ContratoApiDetails, ContratoApiRow, ContratoApiSyncRun } from '@/services/contratosApi';

const contrato: ContratoApiRow = {
  id: 'contrato-api-1',
  api_contrato_id: 22024,
  numero: '00062/2018',
  fornecedor_nome: 'Fornecedor Teste',
  unidade_codigo: '158366',
  unidade_nome: 'INST.FED. DO RN/CAMPUS CURRAIS NOVOS',
  unidade_origem_codigo: '158155',
  unidade_origem_nome: 'INST.FED.DE EDUC.,CIENC.E TEC.DO RN',
  objeto: 'Objeto',
  processo: '23000.000000/2023-00',
  vigencia_inicio: '2023-01-01',
  vigencia_fim: '2023-12-31',
  valor_global: 201994.8,
  valor_acumulado: 201994.8,
  situacao: true,
  updated_at: '2026-04-14T00:00:00Z',
};

const lastSyncRun: ContratoApiSyncRun = {
  id: 'run-1',
  unidade_codigo: '158366',
  started_at: '2026-04-14T03:00:00Z',
  finished_at: '2026-04-14T03:05:00Z',
  status: 'success',
  contratos_ativos: 1,
  contratos_inativos: 0,
  contratos_upserted: 1,
  empenhos_upserted: 1,
  faturas_upserted: 2,
  itens_upserted: 1,
  historicos_upserted: 2,
  fatura_itens_upserted: 1,
  fatura_empenhos_upserted: 1,
  error_message: null,
  details: null,
};

const details: ContratoApiDetails = {
  recursos: [
    {
      id: 'recurso-garantia-1', contrato_api_id: 'contrato-api-1', tipo_recurso: 'garantias',
      api_registro_id: 1, titulo: 'Seguro-garantia', descricao: 'Apólice vigente', situacao: 'Ativa',
      data_inicio: null, data_fim: null, vencimento: '2026-11-30', valor: 70200.25, raw_data: {},
    },
    {
      id: 'recurso-responsavel-1', contrato_api_id: 'contrato-api-1', tipo_recurso: 'responsaveis',
      api_registro_id: 2, titulo: 'Fiscal Técnico — Servidor Teste', descricao: 'Portaria nº 80', situacao: 'Ativo',
      data_inicio: '2026-01-01', data_fim: null, vencimento: null, valor: null, raw_data: { email: 'fiscal@ifrn.edu.br' },
    },
  ],
  historico: [
    {
      id: 'historico-1',
      contrato_api_id: 'contrato-api-1',
      api_historico_id: 314882,
      numero: '00158/2021',
      tipo: 'Contrato',
      qualificacao_termo: [],
      observacao: 'Assinatura inicial',
      ug: '158366',
      codigo_unidade_origem: '158155',
      nome_unidade_origem: 'INST.FED.DE EDUC.,CIENC.E TEC.DO RN',
      data_assinatura: '2021-12-10',
      data_publicacao: '2021-12-11',
      vigencia_inicio: '2021-12-10',
      vigencia_fim: '2022-12-10',
      valor_inicial: 108000,
      valor_global: 108000,
      num_parcelas: 12,
      valor_parcela: 9000,
      novo_valor_global: 0,
      novo_num_parcelas: null,
      novo_valor_parcela: 0,
      data_inicio_novo_valor: null,
      retroativo: 'Nao',
      retroativo_valor: 0,
      situacao_contrato: 'Ativo',
    },
    {
      id: 'historico-2',
      contrato_api_id: 'contrato-api-1',
      api_historico_id: 1312633,
      numero: '00371/2025',
      tipo: 'Termo Aditivo',
      qualificacao_termo: [{ codigo: 1, descricao: 'ACRESCIMO / SUPRESSAO' }],
      observacao: 'Aditivo',
      ug: '158366',
      codigo_unidade_origem: null,
      nome_unidade_origem: null,
      data_assinatura: '2025-12-04',
      data_publicacao: null,
      vigencia_inicio: '2025-12-10',
      vigencia_fim: '2026-12-10',
      valor_inicial: 108000,
      valor_global: 27000,
      num_parcelas: 12,
      valor_parcela: 2250,
      novo_valor_global: 135000,
      novo_num_parcelas: 12,
      novo_valor_parcela: 11250,
      data_inicio_novo_valor: null,
      retroativo: 'Nao',
      retroativo_valor: 0,
      situacao_contrato: 'Ativo',
    },
  ],
  empenhos: [
    {
      id: 'api-empenho-1',
      contrato_api_id: 'contrato-api-1',
      api_empenho_id: 12819022,
      numero: '2024NE000319',
      unidade_gestora: '158366',
      gestao: '26435',
      data_emissao: '2024-12-19',
      credor: 'Fornecedor Teste',
      fonte_recurso: '1000000000',
      plano_interno: 'PI123',
      natureza_despesa: '339039',
      valor_empenhado: 11732.4,
      valor_a_liquidar: 9033.11,
      valor_liquidado: 1000,
      valor_pago: 2699.29,
      rp_inscrito: 9033.11,
      rp_a_pagar: 8500,
    },
  ],
  itens: [
    {
      id: 'item-1',
      contrato_api_id: 'contrato-api-1',
      api_item_id: 325154,
      catmatseritem_id: 'PRESTAÇÃO DE SERVIÇOS DE APOIO ADMINISTRATIVO',
      descricao_complementar: null,
      quantidade: 1,
      valor_unitario: 16832.9,
      valor_total: 201994.8,
      numero_item_compra: '00008',
      historico_item: [
        {
          tipo_historico: 'Contrato',
          data_termo: '2021-12-10',
          quantidade: '1',
          periodicidade: 12,
          valor_unitario: '16.832,90',
          valor_total: '201.994,80',
        },
        {
          tipo_historico: 'Termo Aditivo',
          data_termo: '2025-12-04',
          quantidade: '1',
          periodicidade: 12,
          valor_unitario: '2.250,00',
          valor_total: '27.000,00',
        },
      ],
    },
    {
      id: 'item-2',
      contrato_api_id: 'contrato-api-1',
      api_item_id: 325155,
      catmatseritem_id: 'APARELHO / ACESSÓRIO - ACONDICIONAMENTO FÍSICO',
      descricao_complementar: null,
      quantidade: 12,
      valor_unitario: 1060,
      valor_total: 12720,
      numero_item_compra: '00002',
      historico_item: [
        {
          tipo_historico: 'Contrato',
          data_termo: '2023-02-07',
          quantidade: '12',
          periodicidade: 1,
          valor_unitario: '1.060,00',
          valor_total: '12.720,00',
        },
        {
          tipo_historico: 'Termo Aditivo',
          data_termo: '2024-01-16',
          quantidade: '12',
          periodicidade: 1,
          valor_unitario: '1.060,00',
          valor_total: '12.720,00',
        },
        {
          tipo_historico: 'Termo Aditivo',
          data_termo: '2025-01-25',
          quantidade: '12',
          periodicidade: 1,
          valor_unitario: '1.060,00',
          valor_total: '12.720,00',
        },
        {
          tipo_historico: 'Termo Aditivo',
          data_termo: '2026-01-29',
          quantidade: '12',
          periodicidade: 1,
          valor_unitario: '1.060,00',
          valor_total: '12.720,00',
        },
      ],
    },
  ],
  faturas: [
    {
      id: 'fatura-paga',
      contrato_api_id: 'contrato-api-1',
      api_fatura_id: 188319,
      numero_instrumento_cobranca: '48161',
      situacao: 'Pago',
      valor_bruto: 12368.06,
      valor_liquido: 12368.06,
      data_emissao: '2023-05-08',
      data_pagamento: null,
      raw_data: { contratante: '158366 - IFRN/CAMPUS C.NOVOS' },
    },
    {
      id: 'fatura-sem-item',
      contrato_api_id: 'contrato-api-1',
      api_fatura_id: 188320,
      numero_instrumento_cobranca: '48162',
      situacao: 'Em análise',
      valor_bruto: 500,
      valor_liquido: 500,
      data_emissao: '2023-06-08',
      data_pagamento: null,
      raw_data: { contratante: '158366 - IFRN/CAMPUS C.NOVOS' },
    },
    {
      id: 'fatura-siafi',
      contrato_api_id: 'contrato-api-1',
      api_fatura_id: 188321,
      numero_instrumento_cobranca: '48163',
      situacao: 'Siafi Apropriado',
      valor_bruto: 1000,
      valor_liquido: 1000,
      data_emissao: '2023-07-08',
      data_pagamento: null,
      raw_data: { contratante: '158366 - IFRN/CAMPUS C.NOVOS' },
    },
    {
      id: 'fatura-outro-campus',
      contrato_api_id: 'contrato-api-1',
      api_fatura_id: 188399,
      numero_instrumento_cobranca: '48199',
      situacao: 'Pago',
      valor_bruto: 999,
      valor_liquido: 999,
      data_emissao: '2023-08-08',
      data_pagamento: null,
      raw_data: { contratante: '158999 - IFRN/OUTRO CAMPUS' },
    },
  ],
  faturaItens: [
    {
      id: 'fatura-item-1',
      contrato_api_id: 'contrato-api-1',
      contrato_api_fatura_id: 'fatura-paga',
      contrato_api_item_id: 'item-1',
      api_item_id: 325154,
      quantidade_faturado: 1,
      valor_unitario_faturado: 12368.06,
      valor_total_faturado: 12368.06,
    },
    {
      id: 'fatura-item-2',
      contrato_api_id: 'contrato-api-1',
      contrato_api_fatura_id: 'fatura-siafi',
      contrato_api_item_id: 'item-1',
      api_item_id: 325154,
      quantidade_faturado: 1,
      valor_unitario_faturado: 1000,
      valor_total_faturado: 1000,
    },
    {
      id: 'fatura-item-outro-campus',
      contrato_api_id: 'contrato-api-1',
      contrato_api_fatura_id: 'fatura-outro-campus',
      contrato_api_item_id: 'item-1',
      api_item_id: 325154,
      quantidade_faturado: 1,
      valor_unitario_faturado: 999,
      valor_total_faturado: 999,
    },
  ],
  faturaEmpenhos: [
    {
      id: 'fatura-empenho-1',
      contrato_api_id: 'contrato-api-1',
      contrato_api_fatura_id: 'fatura-paga',
      contrato_api_empenho_id: 'api-empenho-1',
      api_empenho_id: 12819022,
      numero_empenho: '2024NE000319',
      valor_empenho: 1000,
      subelemento: '01',
    },
    {
      id: 'fatura-empenho-2',
      contrato_api_id: 'contrato-api-1',
      contrato_api_fatura_id: 'fatura-siafi',
      contrato_api_empenho_id: 'api-empenho-1',
      api_empenho_id: 12819022,
      numero_empenho: '2024NE000319',
      valor_empenho: 1000,
      subelemento: '01',
    },
  ],
};

describe('ContratoApiDetailsSheet', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(pncpService, 'sincronizarContratoPncp').mockResolvedValue({ ref: null, errors: [] });
  });
  it('mostra execução por item e soma histórico contratado em contratos com mais de um item', () => {
    render(
      <ContratoApiDetailsSheet
        open
        onOpenChange={vi.fn()}
        contrato={contrato}
        details={details}
        lastSyncRun={lastSyncRun}
      />,
    );


    expect(screen.getByText('Contrato 00062/2018')).toBeInTheDocument();
    const historicoSection = screen.getByRole('button', { name: /Histórico do contrato/i });
    const itensSection = screen.getByRole('button', { name: /Itens/i });
    const faturasSection = screen.getByRole('button', { name: /Faturas associadas/i });
    const gestaoSection = screen.getByRole('button', { name: /Gestão e fiscalização/i });
    expect(historicoSection).toHaveAttribute('aria-expanded', 'false');
    expect(itensSection).toHaveAttribute('aria-expanded', 'false');
    expect(faturasSection).toHaveAttribute('aria-expanded', 'false');
    expect(gestaoSection).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(historicoSection);
    fireEvent.click(itensSection);
    fireEvent.click(faturasSection);
    fireEvent.click(gestaoSection);
    expect(screen.getByText('Seguro-garantia')).toBeInTheDocument();
    expect(screen.getByText('Fiscal Técnico — Servidor Teste')).toBeInTheDocument();
    expect(screen.getByText('Vence 30/11/2026')).toBeInTheDocument();
    expect(screen.queryByText('Origem Reitoria')).not.toBeInTheDocument();
    expect(screen.getByText('Histórico do contrato')).toBeInTheDocument();
    expect(screen.getByText(/Assinatura - 00158\/2021/i)).toBeInTheDocument();
    expect(screen.getByText(/Termo Aditivo - 00371\/2025/i)).toBeInTheDocument();
    expect(screen.queryByText('Empenhos da API')).not.toBeInTheDocument();
    expect(screen.getAllByText('PRESTAÇÃO DE SERVIÇOS DE APOIO ADMINISTRATIVO').length).toBeGreaterThan(0);
    expect(screen.getByText('APARELHO / ACESSÓRIO - ACONDICIONAMENTO FÍSICO')).toBeInTheDocument();
    expect(screen.queryByText('Histórico do item')).not.toBeInTheDocument();
    expect(screen.queryByText('Periodicidade 12')).not.toBeInTheDocument();
    expect(screen.queryByText('Periodicidade 1')).not.toBeInTheDocument();
    expect(screen.getByText('R$ 228.994,80')).toBeInTheDocument();
    expect(screen.getByText('R$ 50.880,00')).toBeInTheDocument();
    expect(screen.getByText('R$ 13.368,06')).toBeInTheDocument();
    expect(screen.getByText('Qtd. contratada 2')).toBeInTheDocument();
    expect(screen.getByText('Qtd. contratada 48')).toBeInTheDocument();
    expect(screen.getByText('Qtd. executada 2')).toBeInTheDocument();
    expect(screen.getByText('Qtd. executada 0')).toBeInTheDocument();
    expect(screen.getByText('Siafi Apropriado')).toBeInTheDocument();
    expect(screen.getByText('48162')).toBeInTheDocument();
    expect(screen.queryByText('48199')).not.toBeInTheDocument();
    expect(screen.queryByText(/Qtd\. 1 \| Unit.rio R\$ 999,00/)).not.toBeInTheDocument();

    // Faturas aparecem só por documento: sem o seletor "Agrupar faturas por".
    expect(screen.queryByRole('tablist', { name: 'Agrupar faturas por' })).not.toBeInTheDocument();
    expect(screen.queryByText('Itens vinculados')).not.toBeInTheDocument();
    screen.getAllByRole('button', { name: /Expandir fatura/i }).forEach((toggle) => fireEvent.click(toggle));
    expect(screen.queryByText('Itens vinculados')).not.toBeInTheDocument();
    expect(screen.queryByText(/Sem item vinculado na API/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Retroativo' })).not.toBeInTheDocument();
  }, 15000);

  it('exibe documentos oficiais do PNCP e permite abrir o PDF', async () => {
    const mockDocumentos = [
      {
        sequencialDocumento: 1,
        titulo: 'Termo de Contrato 62/2018',
        tipoDocumentoNome: 'Contrato',
        url: 'https://pncp.gov.br/pncp-api/v1/orgaos/10877412000168/contratos/2018/62/arquivos/1',
        dataPublicacaoPncp: '2018-05-10',
      },
      {
        sequencialDocumento: 2,
        titulo: '1º Termo Aditivo',
        tipoDocumentoNome: 'Termo Aditivo',
        url: 'https://pncp.gov.br/pncp-api/v1/orgaos/10877412000168/contratos/2018/62/arquivos/2',
        dataPublicacaoPncp: '2019-05-09',
      },
    ];

    vi.spyOn(pncpService, 'sincronizarContratoPncp').mockResolvedValue({
      ref: {
        cnpj: '10877412000168',
        ano: 2018,
        sequencial: '62',
      },
      documentos: mockDocumentos,
      instrumentos: [], errors: [],
    });

    const windowOpenSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    render(
      <ContratoApiDetailsSheet
        open
        onOpenChange={vi.fn()}
        contrato={contrato}
        details={details}
        lastSyncRun={lastSyncRun}
      />,
    );

    const docsSection = screen.getByRole('button', { name: /Documentos e Anexos Oficiais/i });
    expect(docsSection).toBeInTheDocument();
    fireEvent.click(docsSection);

    await waitFor(() => {
      expect(screen.getByText('Termo de Contrato 62/2018')).toBeInTheDocument();
      expect(screen.getByText('1º Termo Aditivo')).toBeInTheDocument();
      expect(screen.getByText('Ver contrato no Portal PNCP')).toBeInTheDocument();
    });

    const openPdfButtons = screen.getAllByRole('button', { name: /Abrir PDF/i });
    expect(openPdfButtons).toHaveLength(2);

    fireEvent.click(openPdfButtons[0]);
    expect(windowOpenSpy).toHaveBeenCalledWith(
      'https://pncp.gov.br/pncp-api/v1/orgaos/10877412000168/contratos/2018/62/arquivos/1',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('exibe documentos persistidos do banco de dados diretamente sem chamar PNCP novamente', async () => {
    const contrato: ContratoApiRow = {
      id: 'c1',
      api_contrato_id: 1,
      numero: '00174/2026',
      fornecedor_nome: 'LG. ADMINISTRADORA DE SERVICOS LTDA',
      unidade_codigo: '158366',
      unidade_nome: 'Campus Currais Novos',
      unidade_origem_codigo: '158366',
      unidade_origem_nome: 'Campus Currais Novos',
      objeto: 'Serviços de recepção',
      processo: '23035.001731/2025-37',
      vigencia_inicio: '2026-07-01',
      vigencia_fim: '2028-07-01',
      valor_global: 84000,
      valor_acumulado: 84000,
      situacao: true,
      updated_at: '2026-08-01T00:00:00Z',
      pncp_control_number: '10877412000168-2-000293/2026',
      pncp_sequencial: 293,
      pncp_ano: 2026,
      pncp_has_record: true,
      pncp_documentos_checked_at: new Date().toISOString(),
      pncp_instrumentos_checked_at: new Date().toISOString(),
    };

    const details: ContratoApiDetails = {
      historico: [],
      empenhos: [],
      itens: [],
      faturas: [],
      faturaItens: [],
      faturaEmpenhos: [],
      documentos: [
        {
          id: 'doc-1',
          contrato_api_id: 'c1',
          sequencial_documento: 1,
          titulo: 'Contrato 00174/2026',
          tipo_documento_id: 1,
          tipo_documento_nome: 'Contrato',
          url: 'https://pncp.gov.br/pncp-api/v1/orgaos/10877412000168/contratos/2026/293/arquivos/1',
          data_publicacao_pncp: '2026-07-02T15:45:49',
        },
      ],
    };

    const buscarSpy = vi.spyOn(pncpService, 'sincronizarContratoPncp');

    render(
      <ContratoApiDetailsSheet
        open
        onOpenChange={vi.fn()}
        contrato={contrato}
        details={details}
        lastSyncRun={null}
      />,
    );

    const docsSection = screen.getByRole('button', { name: /Documentos e Anexos Oficiais/i });
    fireEvent.click(docsSection);

    await waitFor(() => {
      expect(screen.getAllByText('Contrato 00174/2026').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('Ver contrato no Portal PNCP')).toBeInTheDocument();
    });

    // Como já constava em details.documentos, não precisa fazer requisição externa
    expect(buscarSpy).not.toHaveBeenCalled();
  });
  it('preserva documentos quando a atualização manual falha, sem mostrar erro ao usuário', async () => {
    const cached = { ...details, documentos: [{ id: 'doc', contrato_api_id: contrato.id,
      sequencial_documento: 1, titulo: 'PDF já salvo', tipo_documento_nome: 'Contrato',
      url: 'https://pncp.gov.br/arquivo.pdf' }] };
    const current = { ...contrato, pncp_control_number: '10877412000168-2-000209/2024',
      pncp_sequencial: 209, pncp_ano: 2024,
      pncp_documentos_checked_at: new Date().toISOString(), pncp_instrumentos_checked_at: new Date().toISOString() };
    const sync = vi.mocked(pncpService.sincronizarContratoPncp).mockRejectedValue(new Error('PNCP respondeu com status 503'));
    const onPncpSynced = vi.fn();
    render(<ContratoApiDetailsSheet open onOpenChange={vi.fn()} onPncpSynced={onPncpSynced} contrato={current} details={cached} lastSyncRun={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Documentos e Anexos Oficiais/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    // O erro é gravado (vai para a Central de Observabilidade), mas não aparece na tela do contrato.
    await waitFor(() => expect(onPncpSynced).toHaveBeenCalledWith(contrato.id, { pncp_sync_error: 'PNCP respondeu com status 503' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/503/)).not.toBeInTheDocument();
    expect(screen.getByText('PDF já salvo')).toBeInTheDocument();
    expect(sync).toHaveBeenCalledWith(contrato.id);
  });

  it('reconsulta resultado negativo vencido e carrega notas sem depender de PDFs', async () => {
    const sync = vi.mocked(pncpService.sincronizarContratoPncp).mockResolvedValue({
      ref: { cnpj: '10877412000168', ano: 2024, sequencial: '209', hasPncpRecord: true },
      documentos: [], instrumentos: [{ sequencialInstrumentoCobranca: 1, numeroInstrumentoCobranca: '1184',
        tipoNome: 'Nota Fiscal', dataEmissaoDocumento: '2025-01-31', itens: [], eventos: [], raw: {} }], errors: [],
    });
    render(<ContratoApiDetailsSheet open onOpenChange={vi.fn()}
      contrato={{ ...contrato, pncp_has_record: false, pncp_documentos_checked_at: '2024-01-01' }}
      details={details} lastSyncRun={null} />);
    await waitFor(() => expect(sync).toHaveBeenCalledWith(contrato.id));
    fireEvent.click(screen.getByRole('button', { name: /Notas Fiscais e Instrumentos de Cobrança/i }));
    expect(await screen.findByText('Nota Fiscal Nº 1184')).toBeInTheDocument();
  });

  it('ignora resposta atrasada depois de trocar de contrato', async () => {
    let finish: (value: pncpService.PncpSyncResult) => void;
    vi.mocked(pncpService.sincronizarContratoPncp)
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue({ ref: null, errors: [] });
    const props = { open: true, onOpenChange: vi.fn(), details, lastSyncRun: null };
    const { rerender } = render(<ContratoApiDetailsSheet {...props} contrato={contrato} />);
    rerender(<ContratoApiDetailsSheet {...props} contrato={{ ...contrato, id: 'other', numero: '2/2024' }} />);
    await act(async () => finish!({ documentos: [{ sequencialDocumento: 1, titulo: 'PDF do contrato anterior',
      tipoDocumentoNome: 'Contrato', url: 'https://pncp.gov.br/old.pdf' }], errors: [] }));
    fireEvent.click(screen.getByRole('button', { name: /Documentos e Anexos Oficiais/i }));
    expect(screen.queryByText('PDF do contrato anterior')).not.toBeInTheDocument();
  });

  it('não mostra aviso de falha do PNCP ao usuário quando o contrato tem erro salvo', async () => {
    const now = new Date().toISOString();
    vi.mocked(pncpService.sincronizarContratoPncp).mockResolvedValue({
      ref: { cnpj: '10877412000168', ano: 2021, sequencial: '158', hasPncpRecord: true },
      documentos: [],
      instrumentos: [],
      errors: [],
    });

    render(
      <ContratoApiDetailsSheet
        open
        presentation="page"
        onOpenChange={vi.fn()}
        contrato={{
          ...contrato,
          pncp_documentos_checked_at: now,
          pncp_instrumentos_checked_at: now,
          pncp_sync_error: 'The signal has been aborted',
        }}
        details={details}
        lastSyncRun={lastSyncRun}
      />,
    );

    expect(await screen.findByRole('tab', { name: /Resumo/i })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/Consulta no PNCP/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Tentar novamente no PNCP/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Falha na consulta/i)).not.toBeInTheDocument();
    // A data da sincronização Comprasnet fica só no topo da lista de contratos.
    expect(screen.queryByText(/Última sincronização Comprasnet:/i)).not.toBeInTheDocument();
  });

  it('no resumo em página mostra origem logo abaixo do objeto e itens em card enxuto, sem histórico do item', () => {
    render(
      <MemoryRouter>
        <ContratoApiDetailsSheet
          open
          presentation="page"
          onOpenChange={vi.fn()}
          contrato={contrato}
          details={details}
          lastSyncRun={lastSyncRun}
        />
      </MemoryRouter>,
    );

    const gestao = screen.getByRole('region', { name: 'Gestão do contrato' });
    const itens = screen.getByRole('region', { name: 'Itens do contrato' });
    const objeto = screen.getAllByText('Objeto', { selector: 'p' })[0];
    expect(objeto.compareDocumentPosition(gestao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(gestao.compareDocumentPosition(itens) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(itens).getByText('APARELHO / ACESSÓRIO - ACONDICIONAMENTO FÍSICO')).toBeInTheDocument();
    expect(within(itens).getByText('R$ 50.880,00')).toBeInTheDocument();
    expect(screen.queryByText('Histórico do item')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Itens/ })).not.toBeInTheDocument();
  });

  it.each([
    ['2099-12-31', 'Vigente', true],
    ['2023-12-31', 'Encerrado', false],
  ])('no celular o topo em página esconde só o selo Vigente (fim %s)', (vigencia_fim, label, escondido) => {
    render(
      <MemoryRouter>
        <ContratoApiDetailsSheet
          open
          presentation="page"
          onOpenChange={vi.fn()}
          contrato={{ ...contrato, vigencia_fim, pncp_control_number: '10877412000168-2-000158/2021', pncp_sequencial: 158, pncp_ano: 2021,
            pncp_documentos_checked_at: new Date().toISOString(), pncp_instrumentos_checked_at: new Date().toISOString() }}
          details={details}
          lastSyncRun={lastSyncRun}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(label).classList.contains('max-sm:hidden')).toBe(escondido);
    // O link do PNCP vira só ícone no celular, mas mantém o nome acessível.
    expect(screen.getByRole('link', { name: 'Portal PNCP' })).toBeInTheDocument();
    expect(screen.getByText('Portal PNCP')).toHaveClass('max-sm:sr-only');
  });
});
