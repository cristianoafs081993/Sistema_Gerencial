import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

import Contratos from '@/pages/Contratos';
import { useData } from '@/contexts/DataContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { contratosApiService } from '@/services/contratosApi';
import { requisicoesCompraService } from '@/services/requisicoesCompra';
import { useUserFavorites } from '@/services/userFavorites';

const authState = vi.hoisted(() => ({
  isSuperAdmin: false,
  user: null as unknown,
  userGroups: [] as Array<{ slug: string }>,
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isSuperAdmin: authState.isSuperAdmin,
    user: authState.user,
    userGroups: authState.userGroups,
  }),
}));

vi.mock('@/services/userFavorites', () => ({
  useUserFavorites: vi.fn(),
}));

vi.mock('@/services/requisicoesCompra', () => ({
  requisicoesCompraService: {
    listPermissions: vi.fn(),
  },
}));

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));


vi.mock('@/services/contratosApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/contratosApi')>();
  return {
    ...actual,
    contratosApiService: {
      getContratosApi: vi.fn(),
      getContratoApiByNumeroOrId: vi.fn(),
      getEmpenhosApi: vi.fn(),
      getHistoricosApi: vi.fn(),
      getLastSyncRun: vi.fn(),
      getContratoApiDetails: vi.fn(),
      getFaturasApi: vi.fn(),
    },
  };
});

const mockedUseData = vi.mocked(useData);
const mockedContratosApiService = vi.mocked(contratosApiService);
const mockedUseUserFavorites = vi.mocked(useUserFavorites);

const renderContratos = () =>
  render(
    <TooltipProvider>
      <Contratos />
    </TooltipProvider>,
  );

describe('Contratos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.isSuperAdmin = false;
    authState.user = null;
    authState.userGroups = [];

    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [],
      descentralizacoes: [],
      contratos: [
        {
          id: 'contrato-local-1',
          numero: '62/2018',
          contratada: 'Fornecedor Teste',
          valor: 201994.8,
          data_inicio: new Date('2023-01-01'),
          data_termino: new Date('2023-12-31'),
          created_at: new Date('2023-01-01'),
          updated_at: new Date('2023-01-01'),
        },
        {
          id: 'contrato-local-2',
          numero: '15/2026',
          contratada: 'Fornecedor Comum',
          valor: 50000,
          data_inicio: new Date('2026-01-01'),
          data_termino: new Date('2026-12-31'),
          created_at: new Date('2026-01-01'),
          updated_at: new Date('2026-01-01'),
        },
      ],
      contratosEmpenhos: [],
      creditosDisponiveis: [],
      isLoading: false,
      addAtividade: vi.fn(),
      updateAtividade: vi.fn(),
      deleteAtividade: vi.fn(),
      addEmpenho: vi.fn(),
      updateEmpenho: vi.fn(),
      deleteEmpenho: vi.fn(),
      addDescentralizacao: vi.fn(),
      updateDescentralizacao: vi.fn(),
      deleteDescentralizacao: vi.fn(),
      getResumoOrcamentario: vi.fn(),
      getTotalPlanejado: vi.fn(),
      getTotalEmpenhado: vi.fn(),
      getTotalDescentralizado: vi.fn(),
      getADescentralizar: vi.fn(),
      getSaldoTotal: vi.fn(),
      refreshData: vi.fn(),
    });

    mockedContratosApiService.getContratosApi.mockResolvedValue([
      {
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
        situacao_derivada: true,
        vigencia_inicio_derivada: '2023-01-01',
        vigencia_fim_derivada: '2026-12-31',
        updated_at: '2026-04-14T00:00:00Z',
      },
      {
        id: 'contrato-api-2',
        api_contrato_id: 22025,
        numero: '00015/2026',
        fornecedor_nome: 'Fornecedor Comum',
        unidade_codigo: '158366',
        unidade_nome: 'INST.FED. DO RN/CAMPUS CURRAIS NOVOS',
        unidade_origem_codigo: '158366',
        unidade_origem_nome: 'INST.FED. DO RN/CAMPUS CURRAIS NOVOS',
        objeto: 'Objeto',
        processo: '23000.000001/2026-00',
        vigencia_inicio: '2026-01-01',
        vigencia_fim: '2026-12-31',
        valor_global: 50000,
        valor_acumulado: 50000,
        situacao: true,
        situacao_derivada: true,
        vigencia_inicio_derivada: '2026-01-01',
        vigencia_fim_derivada: '2026-12-31',
        updated_at: '2026-04-14T00:00:00Z',
      },
    ]);
    mockedContratosApiService.getEmpenhosApi.mockResolvedValue([]);
    mockedContratosApiService.getHistoricosApi.mockResolvedValue([]);
    mockedContratosApiService.getFaturasApi.mockResolvedValue([]);
    mockedContratosApiService.getLastSyncRun.mockResolvedValue(null);
    mockedContratosApiService.getContratoApiDetails.mockResolvedValue({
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
      ],
      empenhos: [],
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
        },
      ],
      faturas: [
        {
          id: 'fatura-1',
          contrato_api_id: 'contrato-api-1',
          api_fatura_id: 188319,
          numero_instrumento_cobranca: '48161',
          situacao: 'Pago',
          valor_bruto: 12368.06,
          valor_liquido: 12368.06,
          data_emissao: '2023-05-08',
          data_pagamento: null,
        },
      ],
      faturaItens: [
        {
          id: 'fatura-item-1',
          contrato_api_id: 'contrato-api-1',
          contrato_api_fatura_id: 'fatura-1',
          contrato_api_item_id: 'item-1',
          api_item_id: 325154,
          quantidade_faturado: 1,
          valor_unitario_faturado: 12368.06,
          valor_total_faturado: 12368.06,
        },
      ],
      faturaEmpenhos: [],
    });
    mockedContratosApiService.getContratoApiByNumeroOrId.mockResolvedValue(null);

    mockedUseUserFavorites.mockReturnValue({
      favorites: [],
      favoriteIdsByType: {
        empenho: new Set(),
        contrato: new Set(['contrato-local-1']),
      },
      isLoading: false,
      isPending: false,
      isFavorite: (entityType, entityId) => entityType === 'contrato' && entityId === 'contrato-local-1',
      toggleFavorite: vi.fn(),
    });
    vi.mocked(requisicoesCompraService.listPermissions).mockResolvedValue([]);
  });

  it('exibe somente os contratos vinculados ao terceirizado', async () => {
    authState.user = {
      id: 'terceirizado-1',
      email: 'prestador@ifrn.edu.br',
      user_metadata: { matricula: '3128880' },
    };
    authState.userGroups = [{ slug: 'terceirizado' }];
    vi.mocked(requisicoesCompraService.listPermissions).mockResolvedValue([
      {
        id: 'permission-1',
        userId: 'terceirizado-1',
        userMatricula: '3128880',
        userEmail: 'prestador@ifrn.edu.br',
        contratoId: 'contrato-local-1',
        createdBy: 'admin-1',
        createdAt: new Date('2026-01-01'),
      },
    ]);

    renderContratos();

    expect(await screen.findByText('62/2018')).toBeInTheDocument();
    expect(screen.queryByText('15/2026')).not.toBeInTheDocument();
    expect(mockedContratosApiService.getContratosApi).not.toHaveBeenCalled();

    const linkedRow = screen.getByText('62/2018').closest('tr');
    expect(linkedRow).not.toBeNull();
    expect(within(linkedRow as HTMLElement).getByRole('button', { name: /Ver detalhes do contrato 62\/2018/i })).toBeInTheDocument();
  });

  it('busca os detalhes oficiais sob demanda ao abrir contrato autorizado', async () => {
    authState.user = {
      id: 'terceirizado-1',
      email: 'prestador@ifrn.edu.br',
      user_metadata: { matricula: '3128880' },
    };
    authState.userGroups = [{ slug: 'terceirizado' }];
    vi.mocked(requisicoesCompraService.listPermissions).mockResolvedValue([
      {
        id: 'permission-1',
        userId: 'terceirizado-1',
        userMatricula: '3128880',
        userEmail: 'prestador@ifrn.edu.br',
        contratoId: 'contrato-local-1',
        createdBy: 'admin-1',
        createdAt: new Date('2026-01-01'),
      },
    ]);
    mockedContratosApiService.getContratoApiByNumeroOrId.mockResolvedValueOnce({
      id: 'contrato-api-1',
      numero: '00062/2018',
      fornecedor_nome: 'Fornecedor Teste',
    } as never);

    renderContratos();

    const row = (await screen.findByText('62/2018')).closest('tr');
    expect(row).not.toBeNull();
    fireEvent.click(within(row as HTMLElement).getByRole('button', { name: /Ver detalhes do contrato 62\/2018/i }));

    await waitFor(() => {
      expect(mockedContratosApiService.getContratoApiByNumeroOrId).toHaveBeenCalledWith('62/2018', '158366');
      expect(mockedContratosApiService.getContratoApiDetails).toHaveBeenCalledWith('contrato-api-1', '158366');
    });
    expect(await screen.findByText('Contrato 00062/2018')).toBeInTheDocument();
  });

  it('exibe detalhes da API quando o contrato local casa por numero normalizado', async () => {
    renderContratos();

    const row = (await screen.findByText('62/2018')).closest('tr');
    expect(row).not.toBeNull();
    const detailsButton = within(row as HTMLElement).getByRole('button', { name: /Detalhes/i });
    fireEvent.click(detailsButton);

    await waitFor(() => {
      expect(mockedContratosApiService.getContratoApiDetails).toHaveBeenCalledWith('contrato-api-1', '158366');
    });

    expect(await screen.findByText('Contrato 00062/2018')).toBeInTheDocument();

    // Na página, os itens ficam na aba Resumo, recolhidos para não alongar a tela no celular.
    const itensTrigger = screen.getByRole('button', { name: /Itens/i });
    expect(itensTrigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(itensTrigger);
    expect(screen.getAllByText('PRESTAÇÃO DE SERVIÇOS DE APOIO ADMINISTRATIVO').length).toBeGreaterThan(0);
  });

  it('ordena inicialmente por inicio de vigencia mais recente (decrescente)', async () => {
    renderContratos();

    await screen.findByText('15/2026');
    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row');
    // rows[0] is table header; rows[1] is 15/2026 (vigencia 2026); rows[2] is 62/2018 (vigencia 2023)
    const dataRows = rows.slice(1);
    expect(within(dataRows[0]).getByText('15/2026')).toBeInTheDocument();
    expect(within(dataRows[1]).getByText('62/2018')).toBeInTheDocument();
  });

  it('ordena pelo fim da vigencia ao clicar no cabecalho de Vigencia', async () => {
    renderContratos();

    await screen.findByText('15/2026');
    const vigenciaHeader = screen.getByRole('columnheader', { name: /Vigência/i });
    expect(vigenciaHeader).not.toHaveAttribute('aria-sort');

    // Clique 1: fim da vigência mais próximo primeiro.
    fireEvent.click(vigenciaHeader);
    expect(vigenciaHeader).toHaveAttribute('aria-sort', 'ascending');

    // Clique 2: inverte.
    fireEvent.click(vigenciaHeader);
    expect(vigenciaHeader).toHaveAttribute('aria-sort', 'descending');
  });

  it('filtra contratos favoritos sem remover o acesso aos detalhes da API', async () => {
    renderContratos();

    expect(await screen.findByText('62/2018')).toBeInTheDocument();
    expect(screen.getByText('15/2026')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Favoritos/i }));

    expect(screen.getByText('62/2018')).toBeInTheDocument();
    expect(screen.queryByText('15/2026')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Detalhes/i })).toBeInTheDocument();
  });

  it('exibe status da ultima sincronizacao para superadmin', async () => {
    authState.isSuperAdmin = true;
    mockedContratosApiService.getLastSyncRun.mockResolvedValue({
      id: 'sync-run-1',
      unidade_codigo: '158366',
      started_at: '2026-05-02T06:00:00Z',
      finished_at: '2026-05-02T06:03:00Z',
      status: 'success',
      contratos_ativos: 6,
      contratos_inativos: 4,
      contratos_upserted: 10,
      empenhos_upserted: 2,
      faturas_upserted: 1,
      error_message: null,
      details: null,
    });

    renderContratos();

    expect(await screen.findByText(/^Atualizado em \d{2}\/05\/2026 \d{2}:\d{2}$/)).toBeInTheDocument();
  });

  it('indica quando a última atualização veio da reserva do Dados Abertos', async () => {
    mockedContratosApiService.getLastSyncRun.mockResolvedValue({
      id: 'sync-run-fallback',
      unidade_codigo: '158366',
      started_at: '2026-12-11T06:00:00Z',
      finished_at: '2026-12-11T06:01:00Z',
      status: 'partial_success',
      contratos_ativos: 10,
      contratos_inativos: 0,
      contratos_upserted: 2,
      empenhos_upserted: 0,
      faturas_upserted: 0,
      error_message: 'API oficial indisponivel',
      details: { fallback_source: 'dados_abertos' },
    });

    renderContratos();

    expect(await screen.findByText(/^Atualizado em \d{2}\/12\/2026 \d{2}:\d{2} · reserva Dados Abertos/)).toBeInTheDocument();
  });

  it('mostra "Atualizado em ..." em vez de "Falha na atualização" quando o registro retornado tem status error', async () => {
    mockedContratosApiService.getLastSyncRun.mockResolvedValue({
      id: 'sync-run-err',
      unidade_codigo: '158366',
      started_at: '2026-12-10T06:00:00Z',
      finished_at: '2026-12-10T06:05:00Z',
      status: 'error',
      contratos_ativos: 0,
      contratos_inativos: 0,
      contratos_upserted: 0,
      empenhos_upserted: 0,
      faturas_upserted: 0,
      error_message: 'timeout',
      details: null,
    });

    renderContratos();

    expect(await screen.findByText(/^Atualizado em \d{2}\/12\/2026 \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(screen.queryByText(/Falha na atualização/i)).not.toBeInTheDocument();
  });
});

