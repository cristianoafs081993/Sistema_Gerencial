import type { ReactNode } from 'react';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AtasRegistroPrecos from '@/pages/AtasRegistroPrecos';
import { useAuth } from '@/contexts/AuthContext';
import { atasRegistroPrecosService, type AtaItemSaldoRow } from '@/services/atasRegistroPrecos';

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HeaderSubtitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));

vi.mock('@/services/atasRegistroPrecos', () => ({
  atasRegistroPrecosService: {
    list: vi.fn(),
    listItensSaldo: vi.fn(),
    listItensSaldoDaAta: vi.fn(),
    listEmpenhosDaAta: vi.fn(),
    getIndicadores: vi.fn(),
    getSyncStatus: vi.fn(),
    buscarCarona: vi.fn(),
  },
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const mockedService = vi.mocked(atasRegistroPrecosService);
const mockedAuth = vi.mocked(useAuth);

const itemCampus: AtaItemSaldoRow = {
  linhaKey: 'linha-1',
  itemKey: 'item-1',
  ataKey: '158366-00002/2026',
  numeroAta: '00002/2026',
  numeroCompra: '90003',
  anoCompra: 2026,
  unidadeGerenciadoraCodigo: '158366',
  unidadeGerenciadoraNome: 'INST.FED. DO RN/CAMPUS CURRAIS NOVOS',
  objeto: 'Botijões de gás',
  dataVigenciaInicial: '2026-06-03T00:00:00.000Z',
  dataVigenciaFinal: '2027-06-03T00:00:00.000Z',
  diasParaVencer: 20,
  vigente: true,
  linkAtaPncp: 'https://pncp.gov.br/app/atas/10877412000168/2026/77/1',
  linkCompraPncp: null,
  numeroItem: '00001',
  codigoItem: '461517',
  tipoItem: 'Material',
  descricaoItem: 'BOTIJÃO PARA GÁS 13 KG',
  fornecedorNome: 'ZONA OESTE COMERCIO LTDA',
  fornecedorNi: '55806684000105',
  valorUnitario: 124.8,
  quantidadeHomologada: 40,
  maximoAdesao: 80,
  unidadeCodigo: '158366',
  unidadeNome: 'CURRAIS NOVOS',
  tipoUnidade: 'GERENCIADORA',
  quantidadeRegistrada: 40,
  saldoEmpenho: 25,
  saldoAdesoes: 60,
  aceitaAdesao: true,
  percentualSaldo: 0.625,
  valorSaldo: 3120,
};

function renderPage(initialEntry = '/atas-registro-precos') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={queryClient}>
        <AtasRegistroPrecos />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('AtasRegistroPrecos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedAuth.mockReturnValue({ userCampus: { codigo: '158366', nome: 'Currais Novos' } } as ReturnType<typeof useAuth>);
    mockedService.listItensSaldo.mockResolvedValue({ rows: [itemCampus], count: 1 });
    mockedService.listItensSaldoDaAta.mockResolvedValue([itemCampus]);
    mockedService.listEmpenhosDaAta.mockResolvedValue([]);
    mockedService.list.mockResolvedValue({ rows: [], count: 0 });
    mockedService.getIndicadores.mockResolvedValue({
      atasVigentes: 3,
      itensComSaldo: 12,
      itensSaldoBaixo: 2,
      atasVencendo90: 1,
      valorSaldo: 45000,
      valorEmpenhado: 12000,
    });
    mockedService.getSyncStatus.mockResolvedValue({
      ultimaExecucao: null,
      ultimoSucesso: {
        id: 'run-1',
        startedAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
        finishedAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
        status: 'success',
        unidadeCodigos: ['158366'],
        dataInicial: '2025-12-02',
        dataFinal: '2026-12-01',
        totalFetched: 10,
        totalUpserted: 10,
        errorMessage: null,
        details: {},
      },
    });
  });

  it('abre no campus do usuario com indicadores, saldo oficial e hora da ultima sincronizacao', async () => {
    renderPage();

    expect(await screen.findByText('BOTIJÃO PARA GÁS 13 KG')).toBeInTheDocument();
    expect(mockedService.listItensSaldo).toHaveBeenCalledWith(expect.objectContaining({
      escopo: 'campus',
      unidadeCodigo: '158366',
      situacao: 'todos',
      incluirVencidas: false,
    }));
    expect(mockedService.getIndicadores).not.toHaveBeenCalled();
    expect(screen.queryByText('Atas vigentes')).not.toBeInTheDocument();
    expect(screen.queryByText('Itens com saldo')).not.toBeInTheDocument();
    expect(screen.getByText('Vence em 20 dias')).toBeInTheDocument();
    expect(screen.getByText('38% usado')).toBeInTheDocument();
    expect(screen.getByText(/R\$ 1\.872,00 empenhado · R\$ 3\.120,00 a empenhar/)).toBeInTheDocument();
    expect(await screen.findByText(/Dados atualizados há 2 horas/)).toBeInTheDocument();
  });

  it('explica quando o campus nao registrou quantidade no item', async () => {
    mockedService.listItensSaldo.mockResolvedValue({
      rows: [{ ...itemCampus, quantidadeRegistrada: 0, saldoEmpenho: 0, percentualSaldo: 0, valorSaldo: 0 }],
      count: 1,
    });
    renderPage();

    expect(await screen.findByText('Sem quantidade para o campus')).toBeInTheDocument();
    expect(screen.getByText(/gerencia a ata, mas não registrou quantidade/)).toBeInTheDocument();
    expect(screen.queryByText(/0 de 0/)).not.toBeInTheDocument();
  });

  it('abre o detalhe da ata com o saldo por unidade', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('BOTIJÃO PARA GÁS 13 KG'));

    expect(await screen.findByText('Ata 00002/2026')).toBeInTheDocument();
    expect(mockedService.listItensSaldoDaAta).toHaveBeenCalledWith('158366-00002/2026');
    expect(await screen.findByText('(seu campus)')).toBeInTheDocument();
  });

  it('mostra os empenhos ligados a ata, marcando os provaveis', async () => {
    mockedService.listEmpenhosDaAta.mockResolvedValue([
      {
        numeroItem: '00001', empenho: '2026NE000110', ugEmitente: '158366', origem: 'exato', contrato: '00222/2026', dataEmissao: '2026-09-01',
        quantidade: 10, valorItem: 1248, valorEmpenho: 1248, valorLiquidado: 600, valorPago: 500, naBaseSiafi: true,
      },
      {
        numeroItem: null, empenho: '2026NE000200', ugEmitente: '158366', origem: 'provavel', contrato: null, dataEmissao: null,
        quantidade: null, valorItem: null, valorEmpenho: 900, valorLiquidado: 0, valorPago: 0, naBaseSiafi: true,
      },
    ]);
    renderPage();
    fireEvent.click(await screen.findByText('BOTIJÃO PARA GÁS 13 KG'));

    const secao = await screen.findByRole('region', { name: 'Empenhos desta ata' });
    expect(await within(secao).findByText('2026NE000110')).toBeInTheDocument();
    expect(mockedService.listEmpenhosDaAta).toHaveBeenCalledWith('158366-00002/2026');
    expect(within(secao).getByText('R$ 1.248,00')).toBeInTheDocument();
    expect(within(secao).getAllByText('provável')).toHaveLength(1);
    expect(within(secao).getByText(/Contrato 00222\/2026/)).toBeInTheDocument();
    expect(within(secao).queryByText(/Origem do vínculo/)).not.toBeInTheDocument();
  });

  it('nao mostra botao de exportar nem titulo na lista de atas', async () => {
    mockedService.list.mockResolvedValue({ rows: [], count: 6 });
    renderPage();
    await screen.findByText('BOTIJÃO PARA GÁS 13 KG');
    expect(screen.queryByRole('button', { name: /Exportar/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Atas' }));
    await waitFor(() => expect(mockedService.list).toHaveBeenCalled());
    expect(screen.queryByText(/Atas com participação de/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ata\(s\) no filtro atual/)).not.toBeInTheDocument();
  });

  it('busca carona em outros orgaos sob demanda', async () => {
    mockedService.buscarCarona.mockResolvedValue({
      codigos: ['461517'],
      errors: [],
      itens: [{
        chave: '120628|00853/2025|00001|46395687005414',
        numeroAta: '00853/2025',
        unidadeGerenciadoraCodigo: '120628',
        unidadeGerenciadoraNome: 'GRUPAMENTO DE APOIO DE BELEM',
        numeroItem: '00001',
        codigoItem: '461517',
        descricaoItem: 'BOTIJAO PARA GAS 13 KG',
        fornecedorNome: 'BAHIANA DISTRIBUIDORA DE GAS LTDA',
        fornecedorNi: '46395687005414',
        valorUnitario: 13.47,
        quantidadeHomologada: 84100,
        maximoAdesao: 168200,
        dataVigenciaFinal: '2099-12-12',
        vigente: true,
        linkAtaPncp: null,
      }],
    });
    renderPage();
    await screen.findByText('BOTIJÃO PARA GÁS 13 KG');

    fireEvent.change(screen.getByLabelText('Buscar item'), { target: { value: 'botijão' } });
    fireEvent.click(screen.getByRole('button', { name: 'Carona' }));
    expect(mockedService.buscarCarona).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Buscar em outros órgãos/ }));

    await waitFor(() => expect(mockedService.buscarCarona).toHaveBeenCalledWith('botijão'));
    expect(await screen.findByText('GRUPAMENTO DE APOIO DE BELEM')).toBeInTheDocument();
  });

  it('abre direto a ata vinda da tela de pregoes', async () => {
    renderPage('/atas-registro-precos?ata=158366-00002%2F2026');

    expect(await screen.findByText('Ata 00002/2026')).toBeInTheDocument();
    expect(mockedService.listItensSaldoDaAta).toHaveBeenCalledWith('158366-00002/2026');
  });
});
