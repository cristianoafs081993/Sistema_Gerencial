import type { ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { requisicoesCompraService } from '@/services/requisicoesCompra';
import Empenhos from '@/pages/Empenhos';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useUserFavorites } from '@/services/userFavorites';
import type { Empenho } from '@/types';

vi.mock('@/contexts/DataContext', () => ({
  useData: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('@/services/userFavorites', () => ({
  useUserFavorites: vi.fn(),
}));

vi.mock('@/services/requisicoesCompra', () => ({
  requisicoesCompraService: {
    listPermissions: vi.fn(),
  },
}));

const mockedGetEmpenhoAnulado = vi.hoisted(() => vi.fn());
vi.mock('@/services/transparencia', () => ({
  transparenciaService: { getEmpenhoAnulado: mockedGetEmpenhoAnulado },
}));

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/JsonImportDialog', () => ({
  JsonImportDialog: () => null,
}));

const mockedExportEmpenhosToExcel = vi.hoisted(() => vi.fn<(empenhos: Empenho[], tipo: string) => number>(() => 0));
vi.mock('@/lib/empenhosExport', () => ({
  exportEmpenhosToExcel: mockedExportEmpenhosToExcel,
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const mockedEmpenhoDialog = vi.fn();
vi.mock('@/components/modals/EmpenhoDialog', () => ({
  EmpenhoDialog: (props: { open: boolean; onOpenChange: (open: boolean) => void; readOnly?: boolean }) => {
    mockedEmpenhoDialog(props);
    return props.open ? <button onClick={() => props.onOpenChange(false)}>Voltar aos empenhos</button> : null;
  },
}));

const mockedUseData = vi.mocked(useData);
const mockedUseAuth = vi.mocked(useAuth);
const mockedUseUserFavorites = vi.mocked(useUserFavorites);
const mockedRequisicoesCompraService = vi.mocked(requisicoesCompraService);

const renderEmpenhos = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Empenhos />
      </TooltipProvider>
    </QueryClientProvider>,
  );
};

const createEmpenho = (overrides: Partial<Empenho>): Empenho => ({
  id: 'empenho-1',
  numero: '2026NE000001',
  descricao: 'Empenho teste',
  valor: 100,
  dimensao: 'AD - Administração',
  componenteFuncional: 'Contratos',
  origemRecurso: 'Tesouro',
  naturezaDespesa: '339039',
  planoInterno: 'PI-AD',
  favorecidoNome: 'Fornecedor Teste',
  favorecidoDocumento: '11222333000144',
  tipo: 'exercicio',
  dataEmpenho: new Date('2026-02-10'),
  status: 'pendente',
  createdAt: new Date('2026-02-10'),
  updatedAt: new Date('2026-02-10'),
  ...overrides,
});

describe('Empenhos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseAuth.mockReturnValue({ isSuperAdmin: false } as never);

    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [
        createEmpenho({ id: 'empenho-favorito', numero: '2026NE000001', favorecidoNome: 'Fornecedor Favorito' }),
        createEmpenho({ id: 'empenho-comum', numero: '2026NE000002', favorecidoNome: 'Fornecedor Comum' }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
      contratosEmpenhos: [],
      creditosDisponiveis: [
        {
          id: 'credito-legado',
          ptres: '230446',
          metrica: 'Saldo',
          valor: 75867,
          updated_at: '2026-05-27T10:00:00.000Z',
        },
      ],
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

    mockedUseUserFavorites.mockReturnValue({
      favorites: [],
      favoriteIdsByType: {
        empenho: new Set(['empenho-favorito']),
        contrato: new Set(),
      },
      isLoading: false,
      isPending: false,
      isFavorite: (entityType, entityId) => entityType === 'empenho' && entityId === 'empenho-favorito',
      toggleFavorite: vi.fn(),
    });
  });

  it('filtra empenhos favoritos sem quebrar a tabela de execucao', () => {
    renderEmpenhos();

    expect(screen.getByText('2026NE000001')).toBeInTheDocument();
    expect(screen.getByText('2026NE000002')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Favoritos$/i }));

    expect(screen.getByText('2026NE000001')).toBeInTheDocument();
    expect(screen.queryByText('2026NE000002')).not.toBeInTheDocument();
  });

  it('exibe as colunas financeiras simplificadas e preserva a busca no retorno do detalhe', () => {
    const current = mockedUseData();
    mockedUseData.mockReturnValue({ ...current, empenhos: [createEmpenho({ processo: '23035.123/2026', planoInterno: 'PI-UNICO', valor: 1000, valorLiquidado: 400, valorPago: 250 })] });
    renderEmpenhos();
    for (const name of ['Empenhado', 'A liquidar']) expect(screen.getByRole('columnheader', { name })).toBeVisible();
    expect(screen.queryByRole('columnheader', { name: 'Liquidado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Pago' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar empenhos' }), { target: { value: '23035.123/2026' } });
    const row = screen.getByRole('button', { name: '2026NE000001' }).closest('tr')!;
    expect(within(row).getAllByRole('cell').slice(3, 5).map(cell => cell.textContent?.replace(/\s/g, ' '))).toEqual(['R$ 1.000,00', 'R$ 600,00']);
    expect(screen.queryByRole('button', { name: /Ver detalhes do empenho/i })).not.toBeInTheDocument();
    fireEvent.click(row);
    expect(screen.queryByRole('textbox', { name: 'Buscar empenhos' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar aos empenhos' }));
    expect(screen.getByRole('textbox', { name: 'Buscar empenhos' })).toHaveValue('23035.123/2026');
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar empenhos' }), { target: { value: 'PI-UNICO' } });
    expect(screen.getByRole('button', { name: '2026NE000001' })).toBeVisible();
  });

  it('nao exibe credito disponivel nem botoes de upload legados no header da tela de empenhos', () => {
    mockedUseAuth.mockReturnValue({ isSuperAdmin: true } as never);
    renderEmpenhos();

    expect(screen.queryByText('Crédito Disponível')).not.toBeInTheDocument();
    expect(screen.queryByText('R$ 75.867,00')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar Crédito/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar Empenhos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar Saldo RAP/i })).not.toBeInTheDocument();
  });


  it('exibe a previa da descricao e metadados na tabela de execucao do ano atual', () => {
    renderEmpenhos();

    expect(screen.getAllByText('Descrição')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Empenho teste')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Tesouro • PI-AD')[0]).toBeInTheDocument();
    expect(screen.queryByText(/Empenhos do exercício/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Valores acumulados por empenho/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Proc:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^PI:/i)).not.toBeInTheDocument();
  });

  it('oculta resumos de movimentos RD e histórico de operações na lista, mantendo abertura do empenho', () => {
    const current = mockedUseData();
    mockedUseData.mockReturnValue({
      ...current,
      empenhos: [createEmpenho({ historicoOperacoes: [
        { data: '2026-01-01', operacao: 'INCLUSAO', quantidade: 1, valorUnitario: 100, valorTotal: 100 },
        { data: '2026-02-01', operacao: 'REFORCO', quantidade: 1, valorUnitario: 50, valorTotal: 50 },
      ] })],
    });
    renderEmpenhos();

    const row = screen.getByRole('button', { name: '2026NE000001' }).closest('tr')!;
    expect(within(row).queryByText(/ops$/)).not.toBeInTheDocument();
    expect(within(row).queryByText(/reforços|anulações|\(RD\)/i)).not.toBeInTheDocument();

    fireEvent.click(row);
    expect(mockedEmpenhoDialog).toHaveBeenCalledWith(expect.objectContaining({
      open: true,
      empenho: expect.objectContaining({ numero: '2026NE000001' }),
    }));
  });

  it('alterna entre as abas de execucao e restos a pagar usando o layout folder tab', () => {
    renderEmpenhos();

    const restosTab = screen.getByRole('button', { name: /^Restos a Pagar/i });
    expect(restosTab).toBeInTheDocument();

    fireEvent.click(restosTab);
    expect(screen.getByText('Nenhum empenho encontrado.')).toBeInTheDocument();
  });

  it('restringe a lista de empenhos exibida para terceirizado com base nas permissoes atribuidas', async () => {
    mockedUseAuth.mockReturnValue({
      isSuperAdmin: false,
      user: { id: 'usr-terceirizado', email: 'terceirizado@refeitorio.com', user_metadata: { matricula: '3128880' } },
      userGroups: [{ id: 'grp-tc', name: 'Terceirizado', slug: 'terceirizado' }],
    } as never);

    mockedRequisicoesCompraService.listPermissions.mockResolvedValue([
      { id: 'perm-1', userMatricula: '3128880', empenhoId: 'empenho-comum' },
    ] as never);

    renderEmpenhos();

    expect(await screen.findByText('2026NE000002')).toBeInTheDocument();
    expect(screen.queryByText('2026NE000001')).not.toBeInTheDocument();
  });

  it('exibe mensagem orientadora quando o terceirizado nao possui empenhos atribuidos', async () => {
    mockedUseAuth.mockReturnValue({
      isSuperAdmin: false,
      user: { id: 'usr-terceirizado', email: 'terceirizado@refeitorio.com', user_metadata: { matricula: '3128880' } },
      userGroups: [{ id: 'grp-tc', name: 'Terceirizado', slug: 'terceirizado' }],
    } as never);

    mockedRequisicoesCompraService.listPermissions.mockResolvedValue([]);

    renderEmpenhos();

    expect(await screen.findByText('Nenhum empenho atribuído')).toBeInTheDocument();
    expect(screen.getByText(/Você não possui empenhos vinculados ao seu usuário no momento/i)).toBeInTheDocument();
    expect(screen.queryByText('2026NE000001')).not.toBeInTheDocument();
    expect(screen.queryByText('2026NE000002')).not.toBeInTheDocument();
  });

  it('passa readOnly=true para o EmpenhoDialog quando usuario e terceirizado', async () => {
    mockedUseAuth.mockReturnValue({
      isSuperAdmin: false,
      user: { id: 'usr-terceirizado', email: 'terceirizado@refeitorio.com', user_metadata: { matricula: '3128880' } },
      userGroups: [{ id: 'grp-tc', name: 'Terceirizado', slug: 'terceirizado' }],
    } as never);

    mockedRequisicoesCompraService.listPermissions.mockResolvedValue([
      { id: 'perm-1', userMatricula: '3128880', empenhoId: 'empenho-comum' },
    ] as never);

    renderEmpenhos();

    const empenhoBtn = await screen.findByRole('button', { name: '2026NE000002' });
    fireEvent.click(empenhoBtn);

    expect(mockedEmpenhoDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        open: true,
        readOnly: true,
        empenho: expect.objectContaining({ numero: '2026NE000002' }),
      }),
    );
  });

  it('exporta para Excel apenas os empenhos filtrados da aba ativa', () => {
    renderEmpenhos();

    fireEvent.click(screen.getByRole('button', { name: /^Favoritos$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Exportar Excel/i }));

    expect(mockedExportEmpenhosToExcel).toHaveBeenCalledTimes(1);
    const [exportados, tipo] = mockedExportEmpenhosToExcel.mock.calls[0];
    expect(tipo).toBe('execucao');
    expect(exportados.map((e) => e.numero)).toEqual(['2026NE000001']);
  });

  it('desabilita a exportacao quando nao ha empenhos na aba', () => {
    renderEmpenhos();

    fireEvent.click(screen.getByRole('button', { name: /^Restos a Pagar/i }));

    expect(screen.getByRole('button', { name: /Exportar Excel/i })).toBeDisabled();
  });

  it('permite que administradores visualizem todos os empenhos e abram o dialog sem readOnly', () => {
    mockedUseAuth.mockReturnValue({
      isSuperAdmin: true,
      userGroups: [{ id: 'grp-admin', name: 'Superadmin', slug: 'superadmin' }],
    } as never);

    renderEmpenhos();

    expect(screen.getByText('2026NE000001')).toBeInTheDocument();
    expect(screen.getByText('2026NE000002')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2026NE000001' }));

    expect(mockedEmpenhoDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        open: true,
        readOnly: false,
        empenho: expect.objectContaining({ numero: '2026NE000001' }),
      }),
    );
  });

  it('mostra o valor original e a data da NE anulada, consultando pela UG emitente', async () => {
    mockedGetEmpenhoAnulado.mockResolvedValue({ valorOriginal: 1900, dataAnulacao: '11/11/2026' });
    mockedUseData.mockReturnValue({
      ...mockedUseData(),
      empenhos: [
        createEmpenho({ id: 'anulada', numero: '2026NE000104', campusUasg: '158366', valor: 0 }),
        createEmpenho({ id: 'normal', numero: '2026NE000105', campusUasg: '158366', valor: 250 }),
      ],
    } as never);

    renderEmpenhos();

    expect((await screen.findAllByText('Anulado em 11/11/2026')).length).toBeGreaterThan(0);
    const linha = screen.getAllByText('2026NE000104').map((el) => el.closest('tr')).find(Boolean)!;
    expect(linha.textContent).toMatch(/1\.900,00/);
    expect(linha.textContent).toMatch(/R\$\s0,00/);
    expect(mockedGetEmpenhoAnulado).toHaveBeenCalledTimes(1);
    expect(mockedGetEmpenhoAnulado).toHaveBeenCalledWith('2026NE000104', '158366');
  });
});
