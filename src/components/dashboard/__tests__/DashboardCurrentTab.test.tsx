import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { DashboardCurrentTab } from '../DashboardCurrentTab';
import type { Atividade, Empenho } from '@/types';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Bar: ({ shape, ...props }: any) => (
    <div data-testid="recharts-bar">
      {typeof shape === 'function' ? shape({ payload: { '231796': 100 }, width: 10, ...props }) : null}
    </div>
  ),
  Rectangle: (props: any) => <div data-testid="recharts-rectangle" data-radius={props.radius?.join(',')} />,
  XAxis: () => <div />,
  YAxis: () => <div />,
  Tooltip: () => <div />,
  CartesianGrid: () => <div />,
  Legend: ({ content }: { content?: any }) => (
    <div data-testid="recharts-legend">
      {typeof content === 'function'
        ? content({ payload: [{ value: 'Origem-A', color: '#00c49f' }, { value: 'Origem-B', color: '#64748b' }] })
        : null}
    </div>
  ),
  ComposedChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Line: () => <div />,
  Area: () => <div />,
}));

vi.mock('../DashboardOrigemAtividadesModal', () => ({
  DashboardOrigemAtividadesModal: ({
    open,
    origem,
    onOpenChange,
  }: {
    open: boolean;
    origem: string | null;
    onOpenChange: (open: boolean) => void;
  }) =>
    open ? (
      <div data-testid="origem-atividades-modal">
        <span>Modal aberto para origem: {origem}</span>
        <button type="button" onClick={() => onOpenChange(false)}>
          Fechar Modal
        </button>
      </div>
    ) : null,
}));

const mockAtividades: Atividade[] = [
  {
    id: 'atv-1',
    atividade: 'Atividade 01',
    descricao: 'Serviço de limpeza',
    valorTotal: 100000,
    origemRecurso: '231796',
    dimensao: 'D1',
    componenteFuncional: 'CF1',
    tipoAtividade: 'campus',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
];

const mockEmpenhosCorrente: Empenho[] = [
  {
    id: 'emp-1',
    numero: '2024NE000101',
    descricao: 'Empenho 1',
    valor: 60000,
    origemRecurso: '231796',
    dimensao: 'D1',
    componenteFuncional: 'CF1',
    naturezaDespesa: '339037',
    tipo: 'exercicio',
    status: 'pendente',
    dataEmpenho: new Date('2024-01-01'),
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
];

const mockDadosPorOrigem = [
  {
    origem: '231796',
    planejado: 100000,
    empenhado: 60000,
    saldo: 40000,
    percentual: 60,
  },
  {
    origem: '261941',
    planejado: 50000,
    empenhado: 50000,
    saldo: 0,
    percentual: 100,
  },
];

function renderDashboardCurrentTab(props: Partial<React.ComponentProps<typeof DashboardCurrentTab>> = {}) {
  return render(
    <DashboardCurrentTab
      isLoading={false}
      filteredData={{
        atividades: mockAtividades,
        empenhosCorrente: mockEmpenhosCorrente,
        empenhosRap: [],
        descentralizacoes: [],
      }}
      totalPlanejado={150000}
      totalEmpenhado={110000}
      totalDescentralizado={0}
      aDescentralizar={150000}
      percentualExecutado={73.3}
      totalLiquidado={0}
      totalPago={0}
      dadosPorOrigem={mockDadosPorOrigem}
      dadosMensais={[]}
      budgetTreemapData={[]}
      activeBudgetDimension={null}
      highlightedBudgetDimension={null}
      hoveredBudgetDimension={null}
      onHoverBudgetDimension={vi.fn()}
      onSelectBudgetDimension={vi.fn()}
      {...props}
    />,
  );
}

describe('DashboardCurrentTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza o card de Detalhamento por Origem com as linhas', () => {
    renderDashboardCurrentTab();

    expect(screen.getByRole('region', { name: 'Detalhamento por origem' })).toBeInTheDocument();
    expect(screen.queryByText('Detalhamento por origem')).not.toBeInTheDocument();
    expect(screen.getByText('231796')).toBeInTheDocument();
    expect(screen.getByText('261941')).toBeInTheDocument();
    expect(screen.queryByTestId('origem-atividades-modal')).not.toBeInTheDocument();
  });

  it('abre o modal com a origem correspondente ao clicar na linha da tabela', () => {
    renderDashboardCurrentTab();

    const row231796 = screen.getByText('231796').closest('tr');
    expect(row231796).toBeInTheDocument();

    fireEvent.click(row231796!);

    expect(screen.getByTestId('origem-atividades-modal')).toBeInTheDocument();
    expect(screen.getByText(/Modal aberto para origem: 231796/i)).toBeInTheDocument();
  });

  it('permite abrir o modal navegando com teclado (Enter/Espaço)', () => {
    renderDashboardCurrentTab();

    const row261941 = screen.getByText('261941').closest('tr');
    expect(row261941).toBeInTheDocument();

    fireEvent.keyDown(row261941!, { key: 'Enter' });

    expect(screen.getByTestId('origem-atividades-modal')).toBeInTheDocument();
    expect(screen.getByText(/Modal aberto para origem: 261941/i)).toBeInTheDocument();
  });

  it('fecha o modal quando onOpenChange(false) é disparado', () => {
    renderDashboardCurrentTab();

    const row231796 = screen.getByText('231796').closest('tr');
    fireEvent.click(row231796!);

    expect(screen.getByTestId('origem-atividades-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Fechar Modal'));
    expect(screen.queryByTestId('origem-atividades-modal')).not.toBeInTheDocument();
  });

  it('renderiza os valores de Liquidado e Pago no card de resumo', () => {
    renderDashboardCurrentTab({
      totalLiquidado: 1215470.5,
      totalPago: 1207245.19,
    });

    const cardTitle = screen.getByText('Liquidado / Pago');
    const card = cardTitle.closest('[data-testid="liquidado-pago-card"]');
    expect(card).toBeInTheDocument();
    expect(within(card!).getByText('Liquidado')).toBeInTheDocument();
    expect(within(card!).getByText('Pago')).toBeInTheDocument();
    expect(within(card!).getByText('R$ 1.215.470,50')).toBeInTheDocument();
    expect(within(card!).getByText('R$ 1.207.245,19')).toBeInTheDocument();
  });

  it('não exibe os gráficos de Descentralizações e Top naturezas', () => {
    renderDashboardCurrentTab();

    expect(screen.queryByText('Descentralizações')).not.toBeInTheDocument();
    expect(screen.queryByText('Top naturezas')).not.toBeInTheDocument();
  });

  it('mostra os cards iniciais como funil, com Descentralizado entre Planejado e Empenhado', () => {
    renderDashboardCurrentTab({ totalDescentralizado: 120000, totalLiquidado: 55000, totalPago: 44000 });

    const funil = screen.getByRole('list', { name: 'Funil de execução' });
    const cards = within(funil).getAllByRole('listitem');
    expect(cards.map((card) => card.querySelector('span')?.textContent)).toEqual([
      'Planejado',
      'Descentralizado',
      'Empenhado',
      'Liquidado / Pago',
    ]);
    expect(within(cards[1]).getByText('R$ 120.000,00')).toBeInTheDocument();
    expect(within(cards[1]).getByText('80,0% do planejado')).toBeInTheDocument();
    expect(within(cards[2]).getByText('73,3% do planejado · 91,6% do descentralizado')).toBeInTheDocument();
    expect(within(cards[3]).queryByText(/do empenhado/)).not.toBeInTheDocument();
    expect(within(cards[3]).queryByText(/do liquidado/)).not.toBeInTheDocument();

    // todas as barras usam o Planejado como régua, como no antigo gráfico de funil
    const barras = within(funil).getAllByRole('progressbar');
    expect(barras.map((barra) => barra.getAttribute('aria-valuenow'))).toEqual(['100', '80', '73', '37', '29']);
  });

  // Reitoria (escopo PROAD): quem descentraliza é a própria PROAD, então o card sai e os
  // velocímetros passam a medir contra o planejado.
  it('sem descentralização (PROAD), tira o card Descentralizado, separa Liquidado e Pago e troca os velocímetros pelo mapa', () => {
    renderDashboardCurrentTab({
      semDescentralizacao: true,
      totalDescentralizado: 120000,
      campiHeatmap: <div data-testid="heatmap-campi" />,
    });

    const funil = screen.getByRole('list', { name: 'Funil de execução' });
    const cards = within(funil).getAllByRole('listitem');
    expect(cards.map((card) => card.querySelector('span')?.textContent)).toEqual([
      'Planejado',
      'Empenhado',
      'Liquidado',
      'Pago',
    ]);
    expect(within(cards[1]).getByText('73,3% do planejado')).toBeInTheDocument();
    expect(screen.queryByText(/do descentralizado/)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Velocímetros de execução' })).not.toBeInTheDocument();
    expect(screen.queryByText('Empenhado / Descentralizado')).not.toBeInTheDocument();
    expect(screen.getByTestId('heatmap-campi')).toBeInTheDocument();
  });

  it('não exibe mais o gráfico separado de funil nem a evolução da execução', () => {
    renderDashboardCurrentTab({ contractSpendPanel: <div>painel de contratos</div> });

    expect(screen.queryByText('Evolução da execução')).not.toBeInTheDocument();
    expect(screen.getAllByRole('list', { name: 'Funil de execução' })).toHaveLength(1);
    expect(screen.getByText('painel de contratos')).toBeInTheDocument();
  });

  describe('no celular', () => {
    const larguraOriginal = window.innerWidth;
    beforeEach(() => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    });
    afterEach(() => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: larguraOriginal });
    });

    it('mostra só o saldo a empenhar, sem o livre no SUAP', () => {
      renderDashboardCurrentTab({
        dadosPorOrigem: [{ origem: '231796', planejado: 1000, empenhado: 800, saldo: 200, saldoSuap: 20, percentual: 80 }],
      });

      const lista = screen.getByRole('list', { name: 'Detalhamento por origem' });
      expect(within(lista).getByText(/a empenhar/)).toBeInTheDocument();
      expect(within(lista).queryByText(/livre SUAP/i)).not.toBeInTheDocument();
    });

    it('troca a tabela de 5 colunas por uma lista compacta e mantém o toque abrindo as atividades', () => {
      renderDashboardCurrentTab({ rapOrigemPanel: <section aria-label="RAP por origem">RAP</section> });

      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      const lista = screen.getByRole('list', { name: 'Detalhamento por origem' });
      const linhas = within(lista).getAllByRole('listitem');
      expect(linhas).toHaveLength(mockDadosPorOrigem.length);
      expect(screen.getByText('Empenhado de planejado · a empenhar')).toBeInTheDocument();

      expect(lista).toBeInTheDocument();
      const totalMobile = screen.getByTestId('origem-mobile-total');
      expect(totalMobile).toHaveTextContent('Total');
      expect(totalMobile).toHaveTextContent('73%');

      fireEvent.click(within(linhas[0]).getByRole('button'));
      expect(screen.getByTestId('origem-atividades-modal')).toBeInTheDocument();

      // a tabela de RAP entra logo depois do detalhamento por origem
      const rap = screen.getByRole('region', { name: 'RAP por origem' });
      expect(lista.compareDocumentPosition(rap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  it('mostra o saldo a empenhar (SIAFI) e o livre no SUAP lado a lado', () => {
    renderDashboardCurrentTab({
      dadosPorOrigem: [
        { origem: '231796', planejado: 1000, empenhado: 800, saldo: 200, saldoSuap: 20, percentual: 80 },
        { origem: '230446', planejado: 0, empenhado: 100, saldo: -100, saldoSuap: null, percentual: 0 },
      ],
    });

    const region = screen.getByRole('region', { name: 'Detalhamento por origem' });
    const headers = Array.from(region.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual(['Origem de Recurso', 'Planejado', 'Empenhado', 'A empenhar', 'Livre no SUAP', 'Execução']);
    const [linhaSuap, linhaSemSuap] = Array.from(region.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.replace(/\u00a0/g, ' ').trim()),
    );
    expect(linhaSuap.slice(3, 5)).toEqual(['R$ 200,00', 'R$ 20,00']);
    expect(linhaSemSuap.slice(3, 5)).toEqual(['-R$ 100,00', '—']);
    expect(within(region).queryByTestId('origem-saldo-nota')).not.toBeInTheDocument();
  });

  it('ordena do maior saldo para o menor e exibe linha de Total com a soma', () => {
    renderDashboardCurrentTab({
      dadosPorOrigem: [
        { origem: '231802', planejado: 500, empenhado: 500, saldo: 0, percentual: 100 },
        { origem: '230446', planejado: 0, empenhado: 100, saldo: -100, percentual: 0 },
        { origem: '261941', planejado: 800, empenhado: 500, saldo: 300, percentual: 62.5 },
        { origem: '231796', planejado: 1000, empenhado: 700, saldo: 300, percentual: 70 },
      ],
    });

    const table = screen.getByRole('region', { name: 'Detalhamento por origem' }).querySelector('table')!;
    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    expect(bodyRows.map((row) => row.querySelectorAll('td')[0].textContent?.trim())).toEqual([
      expect.stringContaining('231796'),
      expect.stringContaining('261941'),
      expect.stringContaining('231802'),
      expect.stringContaining('230446'),
    ]);

    const footerCells = Array.from(table.querySelectorAll('tfoot td')).map((cell) =>
      cell.textContent?.replace(/\u00a0/g, ' ').trim(),
    );
    expect(footerCells[0]).toBe('Total');
    expect(footerCells[1]).toBe('R$ 2.300,00');
    expect(footerCells[2]).toBe('R$ 1.800,00');
    expect(footerCells[3]).toBe('R$ 500,00');
    expect(footerCells[4]).toBe('—');
    expect(footerCells[5]).toBe('78%');
  });

  it('normaliza resíduo negativo de ponto flutuante no saldo como zero positivo verde', () => {
    renderDashboardCurrentTab({
      dadosPorOrigem: [
        { origem: '171166', planejado: 25773.63, empenhado: 25773.63, saldo: -3.6379788e-12, percentual: 100 },
        { origem: '260296', planejado: 25600, empenhado: 25600, saldo: 0, percentual: 100 },
        { origem: '230446', planejado: 0, empenhado: 10, saldo: -10, percentual: 0 },
      ],
    });

    const saldoResiduo = screen.getByText('171166').closest('tr')?.querySelectorAll('td')[3];
    const saldoZero = screen.getByText('260296').closest('tr')?.querySelectorAll('td')[3];
    const saldoNegativo = screen.getByText('230446').closest('tr')?.querySelectorAll('td')[3];

    expect(saldoResiduo?.textContent?.replace(/\u00a0/g, ' ')).toBe('R$ 0,00');
    expect(saldoZero?.textContent?.replace(/\u00a0/g, ' ')).toBe('R$ 0,00');
    expect(saldoResiduo).toHaveClass('text-status-success');
    expect(saldoZero).toHaveClass('text-status-success');

    expect(saldoNegativo?.textContent?.replace(/\u00a0/g, ' ')).toBe('-R$ 10,00');
    expect(saldoNegativo).toHaveClass('text-status-error');
  });

  it('exibe a seção Fora do plano logo acima da tabela de RAP por origem', () => {
    renderDashboardCurrentTab({
      resumoForaDoPlano: {
        quantidade: 1,
        empenhado: 1000,
        pago: 500,
        porOrigem: [{ origem: '260397', descricao: 'TED teste', quantidade: 1, empenhado: 1000, pago: 500 }],
      },
      rapOrigemPanel: <section aria-label="RAP por origem">RAP</section>,
    });

    const detalhamento = screen.getByRole('region', { name: 'Detalhamento por origem' });
    const foraDoPlano = screen.getByTestId('empenhado-fora-do-plano');
    const rap = screen.getByRole('region', { name: 'RAP por origem' });

    expect(detalhamento.compareDocumentPosition(foraDoPlano) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(foraDoPlano.compareDocumentPosition(rap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('permite navegar pelos cards do funil para os registros de cada etapa', () => {
    render(
      <MemoryRouter>
        <DashboardCurrentTab
          isLoading={false}
          filteredData={{
            atividades: mockAtividades,
            empenhosCorrente: mockEmpenhosCorrente,
            empenhosRap: [],
            descentralizacoes: [],
          }}
          totalPlanejado={150000}
          totalEmpenhado={110000}
          totalDescentralizado={120000}
          aDescentralizar={30000}
          percentualExecutado={73.3}
          totalLiquidado={55000}
          totalPago={44000}
          dadosPorOrigem={mockDadosPorOrigem}
          dadosMensais={[]}
          budgetTreemapData={[]}
          activeBudgetDimension={null}
          highlightedBudgetDimension={null}
          hoveredBudgetDimension={null}
          onHoverBudgetDimension={vi.fn()}
          onSelectBudgetDimension={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Ir para Planejamento' })).toHaveAttribute('href', '/planejamento/campus');
    expect(screen.getByRole('link', { name: 'Ir para Descentralizações' })).toHaveAttribute('href', '/descentralizacoes');
    expect(screen.getByRole('link', { name: 'Ir para Empenhos' })).toHaveAttribute('href', '/empenhos');
    expect(screen.getByRole('link', { name: 'Ir para Liquidações e Pagamentos' })).toHaveAttribute(
      'href',
      '/liquidacoes-pagamentos',
    );
  });
});
