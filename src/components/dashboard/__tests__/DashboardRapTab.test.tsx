import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { DashboardRapTab } from '../DashboardRapTab';
import type { Empenho } from '@/types';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isSuperAdmin: false }),
}));

vi.mock('../DashboardRapAnnualEvolutionPanel', () => ({
  DashboardRapAnnualEvolutionPanel: () => <div data-testid="annual-panel">Painel Anual</div>,
}));

vi.mock('../DashboardRapOrigemEmpenhosModal', () => ({
  DashboardRapOrigemEmpenhosModal: ({
    open,
    origem,
    onOpenChange,
  }: {
    open: boolean;
    origem: string | null;
    onOpenChange: (open: boolean) => void;
  }) =>
    open ? (
      <div data-testid="rap-origem-modal">
        <span>Modal aberto para origem: {origem}</span>
        <button type="button" onClick={() => onOpenChange(false)}>
          Fechar Modal
        </button>
      </div>
    ) : null,
}));

const mockEmpenhosRap: Empenho[] = [
  {
    id: 'emp-1',
    numero: '2024NE000101',
    descricao: 'Serviço de limpeza',
    valor: 100000,
    origemRecurso: '231796',
    dimensao: 'D1',
    componenteFuncional: 'CF1',
    naturezaDespesa: '339037',
    favorecidoNome: 'EMPRESA LIMPEZA LTDA',
    tipo: 'rap',
    rapInscrito: 100000,
    rapPago: 40000,
    saldoRapOficial: 60000,
    dataEmpenho: new Date('2024-03-01'),
    status: 'pendente',
    createdAt: new Date('2024-03-01'),
    updatedAt: new Date('2024-03-01'),
  },
];

const mockDadosRapPorOrigem = [
  {
    origem: '231796',
    baseVigente: 100000,
    liquidadoNoAno: 40000,
    saldoAtual: 60000,
    percentual: 40,
  },
  {
    origem: '231799',
    baseVigente: 50000,
    liquidadoNoAno: 50000,
    saldoAtual: 0,
    percentual: 100,
  },
];

function renderDashboardRapTab(props: Partial<React.ComponentProps<typeof DashboardRapTab>> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <DashboardRapTab
        isLoading={false}
        rapTotalInscrito={100000}
        rapTotalReinscrito={50000}
        rapTotalLiquidadoNoAno={90000}
        rapTotalSaldoAtual={60000}
        filteredRapCount={2}
        dadosRapPorOrigem={mockDadosRapPorOrigem}
        empenhosRap={mockEmpenhosRap}
        rapReferenceYear={2026}
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe('DashboardRapTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza os cartões de estatísticas e a tabela de resumo por origem', () => {
    renderDashboardRapTab();

    expect(screen.getByRole('region', { name: 'RAP por origem de recurso' })).toBeInTheDocument();
    expect(screen.queryByText('RAP por origem de recurso')).not.toBeInTheDocument();
    expect(screen.getByText('231796')).toBeInTheDocument();
    expect(screen.getByText('231799')).toBeInTheDocument();
    expect(screen.queryByTestId('rap-origem-modal')).not.toBeInTheDocument();
  });

  it('abre o modal com a origem correta ao clicar na linha da tabela', () => {
    renderDashboardRapTab();

    const row231796 = screen.getByText('231796').closest('tr');
    expect(row231796).toBeInTheDocument();

    fireEvent.click(row231796!);

    expect(screen.getByTestId('rap-origem-modal')).toBeInTheDocument();
    expect(screen.getByText(/Modal aberto para origem: 231796/i)).toBeInTheDocument();
  });

  it('permite abrir o modal navegando com teclado (Enter/Espaço)', () => {
    renderDashboardRapTab();

    const row231799 = screen.getByText('231799').closest('tr');
    expect(row231799).toBeInTheDocument();

    fireEvent.keyDown(row231799!, { key: 'Enter' });

    expect(screen.getByTestId('rap-origem-modal')).toBeInTheDocument();
    expect(screen.getByText(/Modal aberto para origem: 231799/i)).toBeInTheDocument();
  });

  it('fecha o modal quando onOpenChange(false) é disparado', () => {
    renderDashboardRapTab();

    const row231796 = screen.getByText('231796').closest('tr');
    fireEvent.click(row231796!);

    expect(screen.getByTestId('rap-origem-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Fechar Modal'));
    expect(screen.queryByTestId('rap-origem-modal')).not.toBeInTheDocument();
  });

  it('mostra o RAP por origem como lista compacta no celular', () => {
    const larguraOriginal = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    try {
      renderDashboardRapTab();
      const lista = screen.getByRole('list', { name: 'RAP por origem de recurso' });
      expect(lista.querySelectorAll('li')).toHaveLength(2);
      expect(screen.getByText('Liquidado no ano de inscrito/reinscrito · saldo')).toBeInTheDocument();
      const totalMobile = screen.getByTestId('origem-mobile-total');
      expect(totalMobile).toHaveTextContent('Total');
      expect(totalMobile).toHaveTextContent('60%');
      fireEvent.click(screen.getByRole('button', { name: /Origem 231796/ }));
      expect(screen.getByTestId('rap-origem-modal')).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: larguraOriginal });
    }
  });

  it('ordena do maior saldo para o menor e exibe linha de Total com a soma', () => {
    renderDashboardRapTab({
      dadosRapPorOrigem: [
        { origem: '231799', baseVigente: 1000, liquidadoNoAno: 1100, saldoAtual: -100, percentual: 110 },
        { origem: '231798', baseVigente: 200, liquidadoNoAno: 0, saldoAtual: 200, percentual: 0 },
        { origem: '231796', baseVigente: 500, liquidadoNoAno: 300, saldoAtual: 200, percentual: 60 },
        { origem: '231802', baseVigente: 400, liquidadoNoAno: 400, saldoAtual: 0, percentual: 100 },
      ],
    });

    const table = screen.getByRole('region', { name: 'RAP por origem de recurso' }).querySelector('table')!;
    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    expect(bodyRows.map((row) => row.querySelectorAll('td')[0].textContent?.trim())).toEqual([
      expect.stringContaining('231796'),
      expect.stringContaining('231798'),
      expect.stringContaining('231802'),
      expect.stringContaining('231799'),
    ]);

    const footerCells = Array.from(table.querySelectorAll('tfoot td')).map((cell) =>
      cell.textContent?.replace(/\u00a0/g, ' ').trim(),
    );
    expect(footerCells[0]).toBe('Total');
    expect(footerCells[1]).toBe('R$ 2.100,00');
    expect(footerCells[2]).toBe('R$ 1.800,00');
    expect(footerCells[3]).toBe('R$ 300,00');
    expect(footerCells[4]).toBe('86%');
  });

  it('segue o padrão visual da tabela de detalhamento por origem', () => {
    renderDashboardRapTab({
      dadosRapPorOrigem: [
        ...mockDadosRapPorOrigem,
        {
          origem: '231797',
          baseVigente: 1000,
          liquidadoNoAno: 1000,
          saldoAtual: -0.0000001,
          percentual: 100,
        },
        {
          origem: '231798',
          baseVigente: 1000,
          liquidadoNoAno: 1200,
          saldoAtual: -200,
          percentual: 100,
        },
      ],
    });

    const table = screen.getByRole('region', { name: 'RAP por origem de recurso' }).querySelector('table');
    expect(table?.querySelector('thead')).toHaveClass('bg-muted');

    const rowPositivo = screen.getByText('231796').closest('tr');
    const rowResiduo = screen.getByText('231797').closest('tr');
    const rowNegativo = screen.getByText('231798').closest('tr');
    expect(rowPositivo).toBeInTheDocument();
    expect(rowResiduo).toBeInTheDocument();
    expect(rowNegativo).toBeInTheDocument();
    expect(rowPositivo).toHaveClass('row-hover', 'focus-visible:bg-accent');

    const cellsPositivo = rowPositivo!.querySelectorAll('td');
    expect(cellsPositivo[1]).toHaveClass('font-mono');
    expect(cellsPositivo[2]).toHaveClass('font-mono');
    expect(cellsPositivo[3]).toHaveClass('font-mono', 'font-semibold', 'text-status-success');

    const cellsResiduo = rowResiduo!.querySelectorAll('td');
    expect(cellsResiduo[3].textContent?.replace(/\u00a0/g, ' ')).toBe('R$ 0,00');
    expect(cellsResiduo[3]).toHaveClass('font-mono', 'font-semibold', 'text-status-success');

    const cellsNegativo = rowNegativo!.querySelectorAll('td');
    expect(cellsNegativo[3]).toHaveClass('font-mono', 'font-semibold', 'text-status-error');
  });
});
