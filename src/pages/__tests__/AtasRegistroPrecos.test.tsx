import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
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
    getIndicadores: vi.fn(),
    getSyncStatus: vi.fn(),
    buscarCarona: vi.fn(),
    syncUnidade: vi.fn(),
  },
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const mockedService = vi.mocked(atasRegistroPrecosService);
const mockedAuth = vi.mocked(useAuth);
const mockedToast = vi.mocked(toast);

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

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={['/atas-registro-precos']}>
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
    mockedService.list.mockResolvedValue({ rows: [], count: 0 });
    mockedService.getIndicadores.mockResolvedValue({
      atasVigentes: 3,
      itensComSaldo: 12,
      itensSaldoBaixo: 2,
      atasVencendo90: 1,
      valorSaldo: 45000,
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
    expect(mockedService.getIndicadores).toHaveBeenCalledWith('158366');
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('Vence em 20 dias')).toBeInTheDocument();
    expect(screen.getByText('63%')).toBeInTheDocument();
    expect(await screen.findByText(/Dados atualizados há 2 horas/)).toBeInTheDocument();
  });

  it('usa os indicadores como atalho de filtro', async () => {
    renderPage();
    await screen.findByText('BOTIJÃO PARA GÁS 13 KG');

    fireEvent.click(screen.getByRole('button', { name: 'Ver itens com saldo baixo' }));

    await waitFor(() => expect(mockedService.listItensSaldo).toHaveBeenLastCalledWith(expect.objectContaining({
      situacao: 'saldo-baixo',
      page: 1,
    })));
  });

  it('sincroniza agora o campus selecionado e recarrega os dados', async () => {
    mockedService.syncUnidade.mockResolvedValue({ runId: 'r', status: 'success', fetched: 5, upserted: 5 });
    renderPage();
    await screen.findByText('BOTIJÃO PARA GÁS 13 KG');

    fireEvent.click(screen.getByRole('button', { name: /Sincronizar agora/ }));

    await waitFor(() => expect(mockedService.syncUnidade).toHaveBeenCalledWith('158366'));
    await waitFor(() => expect(mockedToast.success).toHaveBeenCalled());
    await waitFor(() => expect(mockedService.listItensSaldo.mock.calls.length).toBeGreaterThan(1));
  });

  it('avisa sem apagar dados quando a sincronizacao e parcial', async () => {
    mockedService.syncUnidade.mockResolvedValue({
      runId: 'r',
      status: 'partial_success',
      fetched: 5,
      upserted: 5,
      errors: [{ scope: '158366:itens', message: 'API 400' }],
    });
    renderPage();
    await screen.findByText('BOTIJÃO PARA GÁS 13 KG');

    fireEvent.click(screen.getByRole('button', { name: /Sincronizar agora/ }));

    await waitFor(() => expect(mockedToast.warning).toHaveBeenCalledWith(expect.stringContaining('Os dados já salvos foram mantidos')));
  });

  it('abre o detalhe da ata com o saldo por unidade', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('BOTIJÃO PARA GÁS 13 KG'));

    expect(await screen.findByText('Ata 00002/2026')).toBeInTheDocument();
    expect(mockedService.listItensSaldoDaAta).toHaveBeenCalledWith('158366-00002/2026');
    expect(await screen.findByText('(seu campus)')).toBeInTheDocument();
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
});
