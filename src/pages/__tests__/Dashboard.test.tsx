import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import Dashboard, {
  buildContractExpenseAggregation,
  buildContractProjectionBullets,
  calculateDashboardLiquidadoTotal,
  isOrigemRecursoIgnoradaNoEmpenhado,
} from '@/pages/Dashboard';
import { useData } from '@/contexts/DataContext';

vi.mock('@/contexts/DataContext', () => ({
  useData: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(),
}));

let mockAuth: { userCampus: { codigo: string; nome: string } } | null = null;
vi.mock('@/contexts/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AuthContext')>()),
  useOptionalAuth: () => mockAuth,
}));

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/ui/tabs', () => ({
  Tabs: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
  TabsContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/dashboard/DashboardFiltersSheet', () => ({
  DashboardFiltersSheet: ({
    onFilterPlanoInternoChange,
    onFilterOrigemChange,
    onFilterUnidadeChange,
    unidadesDisponiveis,
    onDateStartChange,
    onDateEndChange,
    onClearFilters,
  }: {
    onFilterPlanoInternoChange: (value: string) => void;
    onFilterOrigemChange: (value: string) => void;
    onFilterUnidadeChange?: (value: string) => void;
    unidadesDisponiveis?: Array<{ value: string }>;
    onDateStartChange: (value: string) => void;
    onDateEndChange: (value: string) => void;
    onClearFilters: () => void;
  }) => (
    <div>
      <button type="button" onClick={() => onFilterOrigemChange('230446')}>
        filter-origem-pnae
      </button>
      <span data-testid="unidades-disponiveis">{(unidadesDisponiveis ?? []).map((item) => item.value).join(',')}</span>
      <button type="button" onClick={() => onFilterUnidadeChange?.('25')}>
        filter-unidade-25
      </button>
      <button type="button" onClick={() => onFilterPlanoInternoChange('PI-EN')}>
        filter-pi-en
      </button>
      <button type="button" onClick={() => onDateStartChange('2025-01-01')}>
        filter-start-2025
      </button>
      <button type="button" onClick={() => onDateEndChange('2025-12-31')}>
        filter-end-2025
      </button>
      <button type="button" onClick={onClearFilters}>
        clear-filters
      </button>
    </div>
  ),
}));

vi.mock('@/components/dashboard/DashboardCurrentTab', () => ({
  DashboardCurrentTab: ({
    campiHeatmap,
    filteredData,
    totalPlanejado,
    totalEmpenhado,
    totalDescentralizado,
    totalLiquidado,
    totalPago,
    resumoForaDoPlano,
    resumoPessoal,
    dadosPorOrigem,
    dadosMensais,
    activeBudgetDimension,
    onSelectBudgetDimension,
  }: {
    campiHeatmap?: ReactNode;
    filteredData: { empenhosCorrente: unknown[]; empenhosRap: unknown[] };
    totalPlanejado: number;
    totalEmpenhado: number;
    totalDescentralizado: number;
    totalLiquidado: number;
    totalPago: number;
    resumoForaDoPlano?: { quantidade: number; empenhado: number; porOrigem: Array<{ origem: string }> };
    resumoPessoal?: { planejado: number; empenhado: number };
    dadosPorOrigem: Array<{ origem: string; empenhado: number }>;
    dadosMensais: Array<{ name: string; planejado: number; empenhado: number; liquidado: number }>;
    activeBudgetDimension: string | null;
    onSelectBudgetDimension: (value?: string | null) => void;
  }) => (
    <div data-testid="current-tab">
      {campiHeatmap ? <span data-testid="current-campi-heatmap" /> : null}
      <span data-testid="current-planejado">{totalPlanejado}</span>
      <span data-testid="current-empenhado">{totalEmpenhado}</span>
      <span data-testid="current-descentralizado">{totalDescentralizado}</span>
      <span data-testid="current-liquidado">{totalLiquidado}</span>
      <span data-testid="current-pago">{totalPago}</span>
      <span data-testid="current-pessoal">{`${resumoPessoal?.planejado ?? 0}/${resumoPessoal?.empenhado ?? 0}`}</span>
      <span data-testid="current-fora-do-plano">{resumoForaDoPlano?.empenhado ?? 0}</span>
      <span data-testid="current-fora-do-plano-origens">{resumoForaDoPlano?.porOrigem.map((item) => item.origem).join(',')}</span>
      <span data-testid="current-origens">{JSON.stringify(dadosPorOrigem)}</span>
      <span data-testid="current-mensal-labels">{dadosMensais.map((item) => item.name).join(',')}</span>
      <span data-testid="current-mensal-planejado">{dadosMensais.map((item) => item.planejado).join(',')}</span>
      <span data-testid="current-mensal-empenhado">{dadosMensais.map((item) => item.empenhado).join(',')}</span>
      <span data-testid="current-mensal-liquidado">{dadosMensais.map((item) => item.liquidado).join(',')}</span>
      <span data-testid="current-empenhos-corrente">{filteredData.empenhosCorrente.length}</span>
      <span data-testid="current-empenhos-rap">{filteredData.empenhosRap.length}</span>
      <span data-testid="active-budget-dimension">{activeBudgetDimension ?? 'none'}</span>
      <button type="button" onClick={() => onSelectBudgetDimension('EN')}>
        select-budget-en
      </button>
    </div>
  ),
}));

vi.mock('@/components/dashboard/DashboardContractExecutionTab', () => ({
  DashboardContractExecutionTab: ({
    contractExpenseData,
    contractExpenseOptions,
    contractExpenseSeries,
    contractProjectionBullets,
    selectedContractExpenseIds,
    onToggleContractExpense,
  }: {
    contractExpenseData: Array<Record<string, string | number>>;
    contractExpenseOptions: Array<{ id: string; total: number }>;
    contractExpenseSeries: Array<{ contratoId: string; label: string; dataKey: string }>;
    contractProjectionBullets: Array<{
      id: string;
      empenhado: number;
      liquidado: number;
      projetado: number;
      saldoEmpenhos: number;
      mesesConsiderados: number;
      liquidacoes: Array<{ id: string; valor: number }>;
      empenhos: Array<{ id: string; saldo: number }>;
    }>;
    selectedContractExpenseIds: string[];
    onToggleContractExpense: (contratoId: string) => void;
  }) => (
    <div data-testid="contract-execution-tab">
      <span data-testid="contract-expense-selected">{selectedContractExpenseIds.join(',')}</span>
      <span data-testid="contract-expense-options">{contractExpenseOptions.map((item) => `${item.id}:${item.total}`).join(',')}</span>
      <span data-testid="contract-expense-series">{contractExpenseSeries.map((item) => `${item.contratoId}:${item.label}`).join(',')}</span>
      <span data-testid="contract-expense-data">{JSON.stringify(contractExpenseData)}</span>
      <span data-testid="contract-projection-bullets">
        {contractProjectionBullets
          .map(
            (item) =>
              `${item.id}:${item.empenhado}:${item.liquidado}:${item.projetado}:${item.saldoEmpenhos}:${item.mesesConsiderados}:${item.liquidacoes.length}:${item.empenhos.length}`,
          )
          .join(',')}
      </span>
      <button type="button" onClick={() => onToggleContractExpense(contractExpenseOptions[0]?.id ?? '')}>
        toggle-first-contract
      </button>
    </div>
  ),
}));

vi.mock('@/components/dashboard/DashboardRapTab', () => ({
  DashboardRapTab: ({
    filteredRapCount,
    rapTotalInscrito,
    rapTotalReinscrito,
    rapTotalLiquidadoNoAno,
    rapTotalSaldoAtual,
    dadosRapPorOrigem,
  }: {
    filteredRapCount: number;
    rapTotalInscrito: number;
    rapTotalReinscrito: number;
    rapTotalLiquidadoNoAno: number;
    rapTotalSaldoAtual: number;
    dadosRapPorOrigem: Array<{ origem: string; baseVigente: number; liquidadoNoAno: number; saldoAtual: number }>;
  }) => (
    <div data-testid="rap-tab">
      <span data-testid="rap-count">{filteredRapCount}</span>
      <span data-testid="rap-total-inscrito">{rapTotalInscrito}</span>
      <span data-testid="rap-total-reinscrito">{rapTotalReinscrito}</span>
      <span data-testid="rap-total-liquidado-no-ano">{rapTotalLiquidadoNoAno}</span>
      <span data-testid="rap-total-saldo-atual">{rapTotalSaldoAtual}</span>
      <span data-testid="rap-origem-base">{dadosRapPorOrigem[0]?.baseVigente ?? 0}</span>
      <span data-testid="rap-origem-liquidado">{dadosRapPorOrigem[0]?.liquidadoNoAno ?? 0}</span>
      <span data-testid="rap-origem-saldo">{dadosRapPorOrigem[0]?.saldoAtual ?? 0}</span>
    </div>
  ),
}));

const mockedUseData = vi.mocked(useData);
const mockedUseQuery = vi.mocked(useQuery);
let liquidacoesQueryData: unknown[] = [];
let contratosApiEmpenhosQueryData: unknown[] = [];
let contratosApiLiquidacoesQueryData: unknown[] = [];
let contratosApiAtivosQueryData: unknown[] = [];
let contratosApiFaturasQueryData: unknown[] = [];

const makeAtividade = (overrides: Partial<ReturnType<typeof baseAtividade>> = {}) => ({
  ...baseAtividade(),
  ...overrides,
});

const makeEmpenho = (overrides: Partial<ReturnType<typeof baseEmpenho>> = {}) => ({
  ...baseEmpenho(),
  ...overrides,
});

const makeDescentralizacao = (overrides: Partial<ReturnType<typeof baseDescentralizacao>> = {}) => ({
  ...baseDescentralizacao(),
  ...overrides,
});

function baseAtividade() {
  return {
    id: 'atividade-1',
    dimensao: 'EN - Ensino',
    componenteFuncional: 'Ensino Base',
    tipoAtividade: 'sistemico' as const,
    atividade: 'Atividade teste',
    descricao: 'Descricao teste',
    valorTotal: 100,
    origemRecurso: 'Tesouro',
    naturezaDespesa: '339039 - Outros Servicos',
    planoInterno: 'PI-EN',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  };
}

function baseEmpenho() {
  return {
    id: 'empenho-1',
    numero: '2026NE0001',
    descricao: 'Empenho teste',
    valor: 50,
    dimensao: 'EN - Ensino',
    componenteFuncional: 'Ensino Base',
    origemRecurso: 'Tesouro',
    naturezaDespesa: '339039 - Outros Servicos',
    planoInterno: 'PIEN',
    favorecidoNome: 'Fornecedor Teste',
    favorecidoDocumento: '00000000000100',
    tipo: 'exercicio' as const,
    dataEmpenho: new Date('2026-02-10'),
    status: 'pendente' as const,
    createdAt: new Date('2026-02-10'),
    updatedAt: new Date('2026-02-10'),
  };
}

function baseDescentralizacao() {
  return {
    id: 'desc-1',
    dimensao: 'EN - Ensino',
    origemRecurso: 'Tesouro',
    valor: 40,
    createdAt: new Date('2026-01-10'),
    updatedAt: new Date('2026-01-10'),
  };
}

describe('Dashboard', () => {
  beforeEach(() => {
    mockAuth = null;
    vi.spyOn(Math, 'random').mockReturnValue(0);
    liquidacoesQueryData = [];
    contratosApiEmpenhosQueryData = [];
    contratosApiLiquidacoesQueryData = [];
    contratosApiAtivosQueryData = [];
    contratosApiFaturasQueryData = [];
    mockedUseQuery.mockImplementation((options) => {
      const queryKey = Array.isArray(options.queryKey) ? options.queryKey[0] : '';
      if (queryKey === 'dashboard-liquidacoes-por-empenho') {
        return { data: liquidacoesQueryData } as ReturnType<typeof useQuery>;
      }
      if (queryKey === 'dashboard-contratos-api-empenhos') {
        return { data: contratosApiEmpenhosQueryData } as ReturnType<typeof useQuery>;
      }
      if (queryKey === 'dashboard-contratos-api-liquidacoes') {
        return { data: contratosApiLiquidacoesQueryData } as ReturnType<typeof useQuery>;
      }
      if (queryKey === 'dashboard-contratos-api-ativos') {
        return { data: contratosApiAtivosQueryData } as ReturnType<typeof useQuery>;
      }
      if (queryKey === 'dashboard-contratos-api-faturas') {
        return { data: contratosApiFaturasQueryData } as ReturnType<typeof useQuery>;
      }
      return { data: [] } as ReturnType<typeof useQuery>;
    });
    mockedUseData.mockReturnValue({
      atividades: [
        makeAtividade({ id: 'atividade-en', dimensao: 'EN - Ensino', tipoAtividade: 'sistemico', valorTotal: 200 }),
        makeAtividade({ id: 'atividade-ad', dimensao: 'AD - Administracao', tipoAtividade: 'campus', valorTotal: 100, componenteFuncional: 'Gestao', planoInterno: 'PI-AD', origemRecurso: 'ADM' }),
      ],
      empenhos: [
        makeEmpenho({
          id: 'empenho-en',
          dimensao: '',
          planoInterno: 'PI-EN',
          descricao: 'Empenho vinculado ao ensino',
          valor: 50,
          tipo: 'exercicio',
        }),
        makeEmpenho({
          id: 'empenho-ad',
          numero: '2026NE0002',
          dimensao: 'AD - Administracao',
          componenteFuncional: 'Gestao',
          planoInterno: 'PI-AD',
          valor: 30,
          tipo: 'exercicio',
        }),
        makeEmpenho({
          id: 'rap-en',
          numero: '2025NE0001',
          dimensao: '',
          planoInterno: 'PI-EN',
          descricao: 'RAP do ensino',
          valor: 80,
          tipo: 'rap',
          rapInscrito: 80,
          rapALiquidar: 20,
          rapLiquidado: 60,
          rapPago: 10,
        }),
      ],
      descentralizacoes: [
        makeDescentralizacao({ id: 'desc-en', dimensao: 'EN - Ensino', valor: 70, planoInterno: 'PI-EN' }),
        makeDescentralizacao({ id: 'desc-ad', dimensao: 'AD - Administracao', origemRecurso: 'ADM', valor: 20, planoInterno: 'PI-AD' }),
      ],
      contaDescentralizacoes: [
        {
          id: 'conta-tesouro',
          ptres: 'Tesouro',
          metrica: 'Saldo - Moeda Origem (Conta Contabil)',
          valor: 100,
          updatedAt: '2026-04-15T10:00:00.000Z',
        },
        {
          id: 'conta-adm',
          ptres: 'ADM',
          metrica: 'Saldo - Moeda Origem (Conta Contabil)',
          valor: 40,
          updatedAt: '2026-04-15T10:00:00.000Z',
        },
      ],
      contratos: [],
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
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('mostra só o orçamento no painel principal, sem seletor de abas, e filtros no cabeçalho', () => {
    render(<Dashboard />);

    expect(screen.queryByRole('button', { name: 'Orçamento' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'RAP' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Contratos' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'filter-pi-en' })).toHaveLength(1);
    expect(within(screen.getByTestId('current-tab')).queryByTestId('contract-expense-period')).not.toBeInTheDocument();
    expect(
      mockedUseQuery.mock.calls.find(([options]) => options.queryKey[0] === 'dashboard-contratos-api-ativos')?.[0].enabled,
    ).toBe(false);
  });

  it('abre a visão de contratos pela rota reservada e liga a consulta de contratos', () => {
    render(<Dashboard view="contratos" />);

    expect(screen.getByTestId('contract-execution-tab')).toBeInTheDocument();
    expect(within(screen.getByTestId('contract-execution-tab')).queryByTestId('contract-expense-period')).not.toBeInTheDocument();
    expect(
      mockedUseQuery.mock.calls.find(([options]) => options.queryKey[0] === 'dashboard-contratos-api-ativos')?.[0].enabled,
    ).toBe(true);
  });

  it('agrega faturas de contratos por mes, status e valor liquido com fallback para bruto', () => {
    const aggregation = buildContractExpenseAggregation(
      [
        {
          id: 'c1',
          numero: '001/2026',
          fornecedor_nome: 'Fornecedor A',
          objeto: 'Servico A',
        },
        {
          id: 'c2',
          numero: '002/2026',
          fornecedor_nome: 'Fornecedor B',
          objeto: 'Servico B',
        },
        {
          id: 'c3',
          numero: '003/2026',
          fornecedor_nome: 'Fornecedor Sem Fatura',
          objeto: 'Servico C',
        },
      ] as never,
      [
        {
          id: 'f1',
          contrato_api_id: 'c1',
          situacao: 'Pago',
          valor_liquido: 100,
          valor_bruto: 120,
          data_emissao: '2026-01-05',
          raw_data: { contratante: '158366' },
        },
        {
          id: 'f2',
          contrato_api_id: 'c1',
          situacao: 'Pendente',
          valor_liquido: null,
          valor_bruto: 50,
          data_emissao: '2026-01-20',
          raw_data: { contratante: '158366' },
        },
        {
          id: 'f3',
          contrato_api_id: 'c2',
          situacao: 'Siafi Apropriado',
          valor_liquido: 70,
          valor_bruto: 80,
          data_emissao: '2026-02-10',
          raw_data: { contratante: '158366' },
        },
        {
          id: 'f4-fora-campus',
          contrato_api_id: 'c2',
          situacao: 'Pago',
          valor_liquido: 900,
          valor_bruto: 900,
          data_emissao: '2026-02-12',
          raw_data: { contratante: '158155' },
        },
      ] as never,
      {
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-02-28'),
      },
    );

    expect(aggregation.options.map((item) => `${item.id}:${item.total}`)).toEqual(['c1:150', 'c2:70', 'c3:0']);
    expect(aggregation.data).toHaveLength(2);
    expect(aggregation.data[0]).toMatchObject({
      name: 'jan/26',
      contract_c1: 150,
      total: 150,
    });
    expect(aggregation.data[1]).toMatchObject({
      name: 'fev/26',
      contract_c2: 70,
      total: 70,
    });
  });

  it('monta bullet chart de projecao anual por contrato frente ao empenhado', () => {
    const bullets = buildContractProjectionBullets(
      [
        {
          id: 'c1',
          numero: '001/2026',
          fornecedor_nome: 'Fornecedor A',
          objeto: 'Servico A',
        },
        {
          id: 'c2',
          numero: '002/2026',
          fornecedor_nome: 'Fornecedor B',
          objeto: 'Servico B',
        },
      ] as never,
      [
        {
          id: 'f1',
          contrato_api_id: 'c1',
          situacao: 'Pago',
          valor_liquido: 100,
          valor_bruto: 120,
          data_emissao: '2026-01-05',
          raw_data: { contratante: '158366' },
        },
        {
          id: 'f2',
          contrato_api_id: 'c1',
          situacao: 'Siafi Apropriado',
          valor_liquido: 50,
          valor_bruto: 60,
          data_emissao: '2026-02-10',
          raw_data: { contratante: '158366' },
        },
        {
          id: 'f3-pendente',
          contrato_api_id: 'c1',
          situacao: 'Em analise',
          valor_liquido: 900,
          valor_bruto: 900,
          data_emissao: '2026-02-20',
          raw_data: { contratante: '158366' },
        },
        {
          id: 'f4-fora-campus',
          contrato_api_id: 'c2',
          situacao: 'Pago',
          valor_liquido: 500,
          valor_bruto: 500,
          data_emissao: '2026-02-20',
          raw_data: { contratante: '158155' },
        },
      ] as never,
      [
        {
          id: 'e1',
          contrato_api_id: 'c1',
          numero: '2026NE000001',
          data_emissao: '2026-01-02',
          valor_empenhado: 1000,
          valor_a_liquidar: 830,
          valor_liquidado: 150,
          valor_pago: 100,
        },
        {
          id: 'e2',
          contrato_api_id: 'c2',
          numero: '2026NE000002',
          data_emissao: '2026-01-02',
          valor_empenhado: 500,
          valor_a_liquidar: null,
          valor_liquidado: 0,
          valor_pago: 0,
        },
      ] as never,
      ['c1', 'c2'],
      {
        startDate: new Date(2026, 0, 1),
        endDate: new Date(2026, 11, 31),
        today: new Date(2026, 2, 15),
      },
    );

    expect(bullets).toHaveLength(2);
    expect(bullets[0]).toMatchObject({
      id: 'c1',
      empenhado: 1000,
      liquidado: 150,
      projetado: 1725,
      saldoEmpenhos: 830,
      mesesConsiderados: 12,
      percentualLiquidado: expect.closeTo(18.07, 1),
      percentualProjetado: expect.closeTo(207.83, 1),
      coberturaMes: 'Fevereiro/27',
      necessidadeEmpenho: 745,
    });
    expect(bullets[0].liquidacoes).toEqual([
      expect.objectContaining({
        id: 'f3-pendente',
        numeroInstrumento: 'Sem instrumento',
        situacao: 'Em analise',
        valor: 900,
      }),
      expect.objectContaining({
        id: 'f2',
        numeroInstrumento: 'Sem instrumento',
        situacao: 'Siafi Apropriado',
        valor: 50,
      }),
      expect.objectContaining({
        id: 'f1',
        numeroInstrumento: 'Sem instrumento',
        situacao: 'Pago',
        valor: 100,
      }),
    ]);
    expect(bullets[0].empenhos).toEqual([
      expect.objectContaining({
        id: 'e1',
        numero: '2026NE000001',
        valorEmpenhado: 1000,
        valorLiquidado: 150,
        valorPago: 100,
        saldo: 830,
        saldoFonte: 'api',
      }),
    ]);
    expect(bullets[1]).toMatchObject({
      id: 'c2',
      empenhado: 500,
      liquidado: 0,
      projetado: 0,
      saldoEmpenhos: 500,
      mesesConsiderados: 12,
    });
    expect(bullets[1].liquidacoes).toHaveLength(0);
    expect(bullets[1].empenhos[0]).toMatchObject({
      id: 'e2',
      saldo: 500,
      saldoFonte: 'calculado',
    });
  });

  it('aplica corretamente a quantidade personalizada de meses de projecao', () => {
    const bullets = buildContractProjectionBullets(
      [
        {
          id: 'c1',
          numero: '00123/2026',
          fornecedor_nome: 'Fornecedor A',
          objeto: 'Servico A',
        },
      ] as never,
      [
        {
          id: 'f1',
          contrato_api_id: 'c1',
          situacao: 'Pago',
          valor_liquido: 100,
          valor_bruto: 100,
          data_emissao: '2026-01-10',
          raw_data: { contratante: '158366' },
        },
      ] as never,
      [] as never,
      ['c1'],
      {
        startDate: new Date(2026, 0, 1),
        endDate: new Date(2026, 11, 31),
        today: new Date(2026, 2, 15),
        projectionTargetMonths: 15,
      },
    );

    expect(bullets).toHaveLength(1);
    expect(bullets[0].projetado).toBeCloseTo(1400, 1);
  });

  it('desconsidera nota atipica na media sem remover o valor real liquidado', () => {
    const faturas = [
      { id: 'h1', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 100, valor_bruto: 100, data_emissao: '2025-08-10', raw_data: { contratante: '158366' } },
      { id: 'h2', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 110, valor_bruto: 110, data_emissao: '2025-09-10', raw_data: { contratante: '158366' } },
      { id: 'h3', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 105, valor_bruto: 105, data_emissao: '2025-10-10', raw_data: { contratante: '158366' } },
      { id: 'h4', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 1000, valor_bruto: 1000, data_emissao: '2025-11-10', raw_data: { contratante: '158366' } },
      { id: 'current', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 80, valor_bruto: 80, data_emissao: '2026-08-02', raw_data: { contratante: '158366' } },
    ];

    const [withCurrentNote] = buildContractProjectionBullets(
      [{ id: 'c1', numero: '001/2026', fornecedor_nome: 'Fornecedor A', objeto: 'Servico A', valor_global: 10000 }] as never,
      faturas as never,
      [{ id: 'e1', contrato_api_id: 'c1', numero: '2026NE000001', valor_empenhado: 5000, valor_a_liquidar: 5000 }] as never,
      ['c1'],
      {
        startDate: new Date('2025-08-01T00:00:00Z'),
        endDate: new Date('2026-12-31T00:00:00Z'),
        today: new Date('2026-08-04T00:00:00Z'),
        projectionTargetMonths: 17,
      },
    );

    expect(withCurrentNote.liquidado).toBe(1395);
    expect(withCurrentNote.mediaNota).toBeCloseTo(105, 5);
    expect(withCurrentNote.notasTotais).toBe(4);
    expect(withCurrentNote.notasUtilizadas).toBe(3);
    expect(withCurrentNote.notasDesconsideradas).toBe(1);
    expect(withCurrentNote.mesAtualTemNota).toBe(true);
    expect(withCurrentNote.mesesRestantes).toBe(4);
    expect(withCurrentNote.projetado).toBe(1815);
  });

  it('reserva o mes atual quando ainda nao existe nota emitida', () => {
    const [bullet] = buildContractProjectionBullets(
      [{ id: 'c1', numero: '001/2026', fornecedor_nome: 'Fornecedor A', objeto: 'Servico A', valor_global: 10000 }] as never,
      [
        { id: 'h1', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 100, valor_bruto: 100, data_emissao: '2025-08-10', raw_data: { contratante: '158366' } },
        { id: 'h2', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 110, valor_bruto: 110, data_emissao: '2025-09-10', raw_data: { contratante: '158366' } },
        { id: 'h3', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 105, valor_bruto: 105, data_emissao: '2025-10-10', raw_data: { contratante: '158366' } },
        { id: 'h4', contrato_api_id: 'c1', situacao: 'Pago', valor_liquido: 1000, valor_bruto: 1000, data_emissao: '2025-11-10', raw_data: { contratante: '158366' } },
      ] as never,
      [{ id: 'e1', contrato_api_id: 'c1', numero: '2026NE000001', valor_empenhado: 5000, valor_a_liquidar: 5000 }] as never,
      ['c1'],
      {
        startDate: new Date('2025-08-01T00:00:00Z'),
        endDate: new Date('2026-12-31T00:00:00Z'),
        today: new Date('2026-08-04T00:00:00Z'),
        projectionTargetMonths: 17,
      },
    );

    expect(bullet.mesAtualTemNota).toBe(false);
    expect(bullet.mesesRestantes).toBe(5);
    expect(bullet.liquidado).toBe(1315);
    expect(bullet.projetado).toBe(1840);
  });

  it('projeta corretamente as 2 parcelas restantes quando há 1 nota pendente e 1 a emitir no fim do contrato (caso 00153/2024)', () => {
    const faturas = [
      ...Array.from({ length: 22 }, (_, index) => ({
        id: `f-${index + 1}`,
        contrato_api_id: 'c153',
        situacao: 'Siafi Apropriado',
        valor_liquido: 57000,
        valor_bruto: 57000,
        data_emissao: `2025-${String((index % 12) + 1).padStart(2, '0')}-10`,
        raw_data: { contratante: '158366' },
      })),
      {
        id: 'f-23',
        contrato_api_id: 'c153',
        situacao: 'Pendente',
        valor_liquido: 57000,
        valor_bruto: 57000,
        data_emissao: '2026-08-12',
        raw_data: { contratante: '158366' },
      },
    ];

    const [bullet] = buildContractProjectionBullets(
      [
        {
          id: 'c153',
          numero: '00153/2024',
          fornecedor_nome: 'INSTITUTO DE DIGNIDADE E DESENVOLVIMENTO SOCIAL',
          objeto: 'Servicos de Apoio',
          categoria: 'Mão de Obra',
          vigencia_inicio: '2024-09-03',
          vigencia_fim: '2026-09-03',
          vigencia_inicio_derivada: '2024-09-03',
          vigencia_fim_derivada: '2026-09-03',
          valor_global: 1368000,
        },
      ] as never,
      faturas as never,
      [
        {
          id: 'e1',
          contrato_api_id: 'c153',
          numero: '2026NE000153',
          valor_empenhado: 200000,
          valor_liquidado: 86000,
          valor_pago: 86000,
          valor_a_liquidar: 114000, // Saldo exato para 2 parcelas de 57.000
        },
      ] as never,
      ['c153'],
      {
        startDate: new Date('2026-01-01T00:00:00Z'),
        endDate: new Date('2026-12-31T00:00:00Z'),
        today: new Date('2026-08-14T00:00:00Z'),
        projectionTargetMonths: 12,
        historico: [
          {
            id: 'h1',
            contrato_api_id: 'c153',
            tipo: 'Contrato',
            num_parcelas: 24,
            novo_num_parcelas: null,
            data_assinatura: '2024-08-26',
            vigencia_inicio: '2024-09-03',
            vigencia_fim: '2026-09-03',
          } as never,
        ],
      },
    );

    expect(bullet.totalParcelasContrato).toBe(24);
    expect(bullet.parcelasApropriadas).toBe(22);
    expect(bullet.parcelasPendentes).toBe(1);
    expect(bullet.parcelasNaoEmitidas).toBe(1);
    expect(bullet.parcelasRestantes).toBe(2);
    expect(bullet.mesesRestantes).toBe(2);
    expect(bullet.mesAtualTemNota).toBe(false); // Porque a nota de agosto é Pendente, não liquidada
    expect(bullet.valorPendente).toBe(57000);
    // Projetado deve incluir 2 parcelas (57.000 pendente + 57.000 não emitida)
    expect(bullet.projetado).toBe(bullet.liquidado + 114000);
    expect(bullet.coberturaMes).toBe('Setembro/26');
    // Como saldo é 114.000 e falta exatamente 114.000 para as 2 parcelas, ratio é 100% (e não >100%)
    const capacidade = bullet.liquidado + bullet.saldoEmpenhos;
    const ratio = (capacidade / bullet.projetado) * 100;
    expect(ratio).toBeCloseTo(100, 1);
  });

  it('inicia sem nenhum contrato selecionado por padrao', async () => {
    const currentYear = new Date().getFullYear();
    contratosApiAtivosQueryData = [1, 2, 3, 4, 5, 6].map((index) => ({
      id: `c${index}`,
      numero: `00${index}/${currentYear}`,
      fornecedor_nome: `Fornecedor ${index}`,
      objeto: `Servico ${index}`,
    }));
    contratosApiFaturasQueryData = [1, 2, 3, 4, 5, 6].map((index) => ({
      id: `f${index}`,
      contrato_api_id: `c${index}`,
      situacao: index % 2 === 0 ? 'Pago' : 'Em análise',
      valor_liquido: index * 10,
      valor_bruto: index * 10,
      data_emissao: `${currentYear}-03-10`,
      raw_data: { contratante: '158366' },
    }));
    contratosApiEmpenhosQueryData = [1, 2, 3, 4, 5, 6].map((index) => ({
      id: `e${index}`,
      contrato_api_id: `c${index}`,
      data_emissao: `${currentYear}-01-10`,
      valor_empenhado: index * 100,
    }));

    render(<Dashboard />);

    await waitFor(() => {
      expect(screen.getByTestId('contract-expense-selected')).toHaveTextContent('');
    });

    expect(screen.getByTestId('contract-expense-options')).toHaveTextContent('c6:60,c5:50,c4:40,c3:30,c2:20,c1:10');
  });

  it('permite filtrar manualmente contratos', async () => {
    const currentYear = new Date().getFullYear();
    contratosApiAtivosQueryData = [1, 2, 3, 4, 5, 6].map((index) => ({
      id: `c${index}`,
      numero: `00${index}/${currentYear}`,
      fornecedor_nome: `Fornecedor ${index}`,
      objeto: `Servico ${index}`,
    }));
    contratosApiFaturasQueryData = [1, 2, 3, 4, 5, 6].map((index) => ({
      id: `f${index}`,
      contrato_api_id: `c${index}`,
      situacao: 'Pago',
      valor_liquido: index * 10,
      valor_bruto: index * 10,
      data_emissao: `${currentYear}-03-10`,
      raw_data: { contratante: '158366' },
    }));

    render(<Dashboard />);

    await waitFor(() => {
      expect(screen.getByTestId('contract-expense-selected')).toHaveTextContent('');
    });

    // Clicar para selecionar o primeiro contrato (c6)
    fireEvent.click(screen.getByRole('button', { name: 'toggle-first-contract' }));

    await waitFor(() => {
      expect(screen.getByTestId('contract-expense-selected')).toHaveTextContent('c6');
    });

    // Clicar novamente para desmarcar c6
    fireEvent.click(screen.getByRole('button', { name: 'toggle-first-contract' }));

    await waitFor(() => {
      expect(screen.getByTestId('contract-expense-selected')).toHaveTextContent('');
    });
  });

  it('inicia o gasto por contrato limitado ao ano atual e usa o periodo do filtro global', async () => {
    const currentYear = new Date().getFullYear();

    render(<Dashboard />);

    expect(
      mockedUseQuery.mock.calls.some(([options]) => {
        const queryKey = options.queryKey as unknown[];
        return queryKey[0] === 'dashboard-contratos-api-faturas'
          && queryKey[3] === `${currentYear}-01-01`
          && queryKey[4] === `${currentYear}-12-31`;
      }),
    ).toBe(true);

    fireEvent.click(screen.getAllByRole('button', { name: 'filter-start-2025' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'filter-end-2025' })[0]);

    await waitFor(() => {
      expect(
        mockedUseQuery.mock.calls.some(([options]) => {
          const queryKey = options.queryKey as unknown[];
          return queryKey[0] === 'dashboard-contratos-api-faturas'
            && queryKey[3] === '2025-01-01'
            && queryKey[4] === '2025-12-31';
        }),
      ).toBe(true);
    });
  });

  it('aplica filtro de plano interno em exercicio e RAP', async () => {
    render(<Dashboard />);

    expect(screen.getByTestId('current-planejado')).toHaveTextContent('300');
    expect(screen.getByTestId('current-descentralizado')).toHaveTextContent('140');
    expect(screen.getByTestId('current-empenhos-corrente')).toHaveTextContent('2');
    expect(screen.getByTestId('current-empenhos-rap')).toHaveTextContent('1');

    fireEvent.click(screen.getAllByRole('button', { name: 'filter-pi-en' })[0]);

    await waitFor(() => {
      expect(screen.getByTestId('current-planejado')).toHaveTextContent('200');
    });

    expect(screen.getByTestId('current-descentralizado')).toHaveTextContent('70');
    expect(screen.getByTestId('current-empenhos-corrente')).toHaveTextContent('1');
    expect(screen.getByTestId('current-empenhos-rap')).toHaveTextContent('1');
    expect(screen.getByText(/Plano Interno ativo: PI-EN/)).toBeInTheDocument();
  });

  it('mantem os totais principais ao selecionar uma dimensao no treemap', async () => {
    render(<Dashboard />);

    expect(screen.getByTestId('current-planejado')).toHaveTextContent('300');
    expect(screen.getByTestId('current-descentralizado')).toHaveTextContent('140');
    expect(screen.getByTestId('current-empenhos-corrente')).toHaveTextContent('2');
    expect(screen.getByTestId('active-budget-dimension')).toHaveTextContent('none');
    expect(screen.queryByText(/Dimensao ativa:/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'select-budget-en' }));

    await waitFor(() => {
      expect(screen.getByTestId('active-budget-dimension')).toHaveTextContent('EN - Ensino');
    });

    expect(screen.getByTestId('current-planejado')).toHaveTextContent('300');
    expect(screen.getByTestId('current-empenhos-corrente')).toHaveTextContent('2');
    expect(screen.getByTestId('current-descentralizado')).toHaveTextContent('140');
    expect(screen.queryByText(/Dimensao ativa:/)).not.toBeInTheDocument();
  });

  it('soma liquidado e pago pelas colunas oficiais do SIAFI preservando zero oficial', () => {
    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [
        makeEmpenho({
          id: 'exercicio-a',
          numero: '2026NE0001',
          tipo: 'exercicio',
          valor: 1000,
          valorLiquidado: 9999,
          valorPago: 9999,
          valorLiquidadoOficial: 300,
          valorPagoOficial: 200,
          dataEmpenho: new Date('2026-01-10'),
        }),
        makeEmpenho({
          id: 'exercicio-b-zero-oficial',
          numero: '2026NE0002',
          tipo: 'exercicio',
          valor: 500,
          valorLiquidado: 8888,
          valorPago: 8888,
          valorLiquidadoOficial: 0,
          valorPagoOficial: 0,
          dataEmpenho: new Date('2026-02-10'),
        }),
        makeEmpenho({
          id: 'exercicio-c-fallback-legado',
          numero: '2026NE0003',
          tipo: 'exercicio',
          valor: 700,
          valorLiquidado: 70,
          valorPago: 50,
          dataEmpenho: new Date('2026-02-20'),
        }),
        makeEmpenho({
          id: 'exercicio-cancelado',
          numero: '2026NE0004',
          tipo: 'exercicio',
          status: 'cancelado',
          valor: 100,
          valorLiquidadoOficial: 100,
          valorPagoOficial: 100,
          dataEmpenho: new Date('2026-02-25'),
        }),
        makeEmpenho({
          id: 'rap-fora-da-aba-corrente',
          numero: '2025NE0001',
          tipo: 'rap',
          valor: 300,
          valorLiquidadoOficial: 300,
          valorPagoOficial: 300,
          rapPago: 300,
          dataEmpenho: new Date('2025-01-01'),
        }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('current-liquidado')).toHaveTextContent('370');
    expect(screen.getByTestId('current-pago')).toHaveTextContent('250');
    expect(screen.getByTestId('current-mensal-liquidado')).toHaveTextContent('0,0,0,0,0');
  });

  it('usa a liquidacao vinculada ao empenho para atualizar o card e preserva o fallback oficial', () => {
    const empenhos = [
      makeEmpenho({
        numero: '2026NE000001',
        valorLiquidadoOficial: 80,
        valorLiquidado: 80,
      }),
      makeEmpenho({
        id: 'empenho-sem-liquidacao-vinculada',
        numero: '2026NE000002',
        valorLiquidadoOficial: 20,
        valorLiquidado: 20,
      }),
    ];

    expect(
      calculateDashboardLiquidadoTotal(
        empenhos,
        [
          {
            documentoHabil: '2026NP000001',
            empenhoNumero: '158366264352026NE000001',
            empenhoNumeroNormalizado: '2026NE000001',
            dataEmissao: '2026-09-24',
            valor: 125,
          },
        ],
        [],
      ),
    ).toBe(145);
  });

  it('monta a evolucao mensal com empenhado pelo historico de operacoes e liquidado pelas NPs', () => {
    liquidacoesQueryData = [
      {
        documentoHabil: '2026NP000001',
        empenhoNumero: '158366264352026NE000001',
        empenhoNumeroNormalizado: '2026NE000001',
        dataEmissao: '2026-02-05',
        valor: 25,
      },
      {
        documentoHabil: '2026NP000002',
        empenhoNumero: '158366264352026NE000001',
        empenhoNumeroNormalizado: '2026NE000001',
        dataEmissao: '2026-04-15',
        valor: 15,
      },
    ];

    mockedUseData.mockReturnValue({
      atividades: [
        makeAtividade({
          id: 'planejamento-janeiro',
          valorTotal: 1000,
          createdAt: new Date('2026-01-05'),
          updatedAt: new Date('2026-01-05'),
        }),
        makeAtividade({
          id: 'planejamento-marco',
          valorTotal: 200,
          createdAt: new Date('2026-03-01'),
          updatedAt: new Date('2026-03-01'),
        }),
      ],
      empenhos: [
        makeEmpenho({
          id: 'empenho-com-historico',
          numero: '2026NE000001',
          tipo: 'exercicio',
          valor: 130,
          valorPagoOficial: 40,
          valorLiquidadoOficial: 40,
          ultimaAtualizacaoSiafi: new Date('2026-04-15'),
          dataEmpenho: new Date('2026-01-10'),
          historicoOperacoes: [
            {
              data: '2026-01-10',
              operacao: 'INCLUSAO',
              quantidade: 1,
              valorUnitario: 100,
              valorTotal: 100,
            },
            {
              data: '2026-02-03',
              operacao: 'REFORCO',
              quantidade: 1,
              valorUnitario: 50,
              valorTotal: 50,
            },
            {
              data: '2026-03-20',
              operacao: 'ANULACAO',
              quantidade: 1,
              valorUnitario: 20,
              valorTotal: 20,
            },
          ],
        }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('current-mensal-planejado')).toHaveTextContent('1200,1200,1200,1200,1200');
    expect(screen.getByTestId('current-mensal-empenhado')).toHaveTextContent('100,150,130,130,130');
    expect(screen.getByTestId('current-mensal-liquidado')).toHaveTextContent('0,25,25,40,40');
  });

  it('usa liquidacoes da API de contratos quando nao ha NP vinculada e fecha no total oficial', () => {
    contratosApiLiquidacoesQueryData = [
      {
        empenho_numero: '158366264352026NE000001',
        data_liquidacao: '2026-03-05',
        data_emissao: '2026-03-01',
        valor_liquido: 30,
        valor_bruto: 30,
      },
      {
        empenho_numero: '2026NE000001',
        data_liquidacao: null,
        data_emissao: '2026-04-15',
        valor_liquido: 20,
        valor_bruto: 20,
      },
    ];

    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [
        makeEmpenho({
          id: 'empenho-com-liquidacao-api',
          numero: '2026NE000001',
          tipo: 'exercicio',
          valor: 100,
          valorLiquidadoOficial: 100,
          dataEmpenho: new Date('2026-02-10'),
        }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('current-liquidado')).toHaveTextContent('100');
    expect(screen.getByTestId('current-mensal-liquidado')).toHaveTextContent('0,60,100,100');
  });

  it('estima o empenhado mensal pelo ritmo do liquidado quando a data do empenho e o fallback 01/01', () => {
    contratosApiLiquidacoesQueryData = [
      {
        empenho_numero: '2026NE000001',
        data_liquidacao: '2026-03-05',
        data_emissao: '2026-03-01',
        valor_liquido: 30,
        valor_bruto: 30,
      },
      {
        empenho_numero: '2026NE000001',
        data_liquidacao: '2026-04-15',
        data_emissao: '2026-04-15',
        valor_liquido: 20,
        valor_bruto: 20,
      },
    ];

    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [
        makeEmpenho({
          id: 'empenho-sem-data-emissao',
          numero: '2026NE000001',
          tipo: 'exercicio',
          valor: 100,
          valorLiquidadoOficial: 50,
          dataEmpenho: new Date('2026-01-01'),
        }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    const labels = screen.getByTestId('current-mensal-labels').textContent?.split(',') ?? [];
    const empenhado = screen.getByTestId('current-mensal-empenhado').textContent?.split(',').map(Number) ?? [];
    const liquidado = screen.getByTestId('current-mensal-liquidado').textContent?.split(',').map(Number) ?? [];

    expect(labels[0]).toBe('fev/26');
    expect(empenhado.slice(0, 3)).toEqual([60, 100, 100]);
    expect(liquidado.slice(0, 3)).toEqual([0, 30, 50]);
  });

  it('ignora historico de operacoes quando ele nao fecha com o total empenhado do funil', () => {
    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [
        makeEmpenho({
          id: 'empenho-historico-incompleto',
          numero: '2026NE000001',
          tipo: 'exercicio',
          valor: 130,
          dataEmpenho: new Date('2026-02-10'),
          historicoOperacoes: [
            {
              data: '2026-01-10',
              operacao: 'INCLUSAO',
              quantidade: 1,
              valorUnitario: 100,
              valorTotal: 100,
            },
          ],
        }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('current-planejado')).toHaveTextContent('0');
    expect(screen.getByTestId('current-mensal-empenhado')).toHaveTextContent('130,130,130,130');
  });

  it('usa data de emissao da API de contratos quando o cadastro local esta em mes errado', () => {
    contratosApiEmpenhosQueryData = [
      {
        numero: '158366264352026NE000001',
        data_emissao: '2026-04-10',
        unidade_gestora: '158366',
      },
    ];

    mockedUseData.mockReturnValue({
      atividades: [
        makeAtividade({
          id: 'planejamento',
          valorTotal: 1000,
          createdAt: new Date('2026-01-05'),
          updatedAt: new Date('2026-01-05'),
        }),
      ],
      empenhos: [
        makeEmpenho({
          id: 'empenho-data-local-errada',
          numero: '2026NE000001',
          tipo: 'exercicio',
          valor: 130,
          valorLiquidadoOficial: 0,
          dataEmpenho: new Date('2026-02-10'),
        }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('current-mensal-planejado')).toHaveTextContent('1000,1000,1000,1000,1000');
    expect(screen.getByTestId('current-mensal-empenhado')).toHaveTextContent('0,0,0,130,130');
  });

  it('separa inscritos e reinscritos e soma RAP pagos com liquidado a pagar no ano', async () => {
    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [
        makeEmpenho({
          id: 'rap-inscrito',
          numero: '2025NE0009',
          tipo: 'rap',
          origemRecurso: 'Tesouro',
          rapInscrito: 120,
          rapALiquidar: 30,
          saldoRapOficial: 20,
          rapPago: 100,
          valorLiquidadoAPagar: 15,
        }),
        makeEmpenho({
          id: 'rap-reinscrito',
          numero: '2024NE0010',
          tipo: 'rap',
          origemRecurso: 'Tesouro',
          rapInscrito: 150,
          rapALiquidar: 90,
          saldoRapOficial: 60,
          rapPago: 30,
          valorLiquidadoAPagar: 10,
        }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('rap-total-inscrito')).toHaveTextContent('120');
    expect(screen.getByTestId('rap-total-reinscrito')).toHaveTextContent('90');
    expect(screen.getByTestId('rap-total-liquidado-no-ano')).toHaveTextContent('130');
    expect(screen.getByTestId('rap-total-saldo-atual')).toHaveTextContent('80');

    expect(screen.getByTestId('rap-origem-base')).toHaveTextContent('210');
    expect(screen.getByTestId('rap-origem-liquidado')).toHaveTextContent('130');
    expect(screen.getByTestId('rap-origem-saldo')).toHaveTextContent('80');
  });

  it.each(['oficial', 'DH', 'API', 'legado'])(
    'preserva o PTRES 230446 no detalhamento e exclui dos indicadores mesmo com filtro de origem (liquidado %s)',
    (fonteLiquidado) => {
      mockedUseData.mockReturnValue({
        atividades: [
          makeAtividade({
            id: 'ativ-interna',
            origemRecurso: '231796',
            dimensao: 'AD - Administração',
            valorTotal: 500,
          }),
          makeAtividade({
            id: 'ativ-externa',
            origemRecurso: '230446',
            dimensao: 'AD - Administração',
            valorTotal: 1000,
          }),
        ],
        empenhos: [
          makeEmpenho({
            id: 'emp-interno',
            numero: '2026NE000100',
            origemRecurso: '231796',
            tipo: 'exercicio',
            valor: 300,
            valorLiquidadoOficial: 150,
            valorPagoOficial: 100,
          }),
          makeEmpenho({
            id: 'emp-externo',
            numero: '2026NE000200',
            origemRecurso: '230446',
            tipo: 'exercicio',
            valor: 70,
            valorLiquidadoOficial: fonteLiquidado === 'oficial' ? 70 : undefined,
            valorLiquidado: fonteLiquidado === 'legado' ? 70 : undefined,
            valorPagoOficial: 70,
          }),
          makeEmpenho({
            id: 'emp-rap-externo',
            numero: '2025NE000300',
            origemRecurso: '230446',
            tipo: 'rap',
            valor: 50,
            saldoRapOficial: 50,
          }),
        ],
        descentralizacoes: [
          makeDescentralizacao({
            id: 'desc-interna',
            origemRecurso: '231796',
            dimensao: 'AD - Administração',
            valor: 400,
          }),
          makeDescentralizacao({
            id: 'desc-externa',
            origemRecurso: '230446',
            dimensao: 'AD - Administração',
            valor: 100,
          }),
        ],
        contaDescentralizacoes: [
          {
            id: 'conta-interna',
            ptres: '231796',
            valor: 400,
            metrica: 'Saldo',
            updatedAt: '2026-08-20T00:00:00Z',
          },
          {
            id: 'conta-externa',
            ptres: '230446',
            valor: 70,
            metrica: 'Saldo',
            updatedAt: '2026-08-20T00:00:00Z',
          },
        ],
        contratos: [],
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

      if (fonteLiquidado === 'DH') {
        liquidacoesQueryData = [{
          documentoHabil: '2026NP000200',
          empenhoNumero: '2026NE000200',
          empenhoNumeroNormalizado: '2026NE000200',
          dataEmissao: '2026-02-10',
          valor: 70,
        }];
      }
      if (fonteLiquidado === 'API') {
        contratosApiLiquidacoesQueryData = [{
          empenho_numero: '2026NE000200',
          valor_liquido: 70,
          data_emissao: '2026-02-10',
        }];
      }

      render(<Dashboard />);

      // Total Planejado: 500 + 1000 = 1500
      expect(screen.getByTestId('current-planejado')).toHaveTextContent('1500');
      // Total Empenhado: 300 (exclui os 70 da origem 230446)
      expect(screen.getByTestId('current-empenhado')).toHaveTextContent('300');
      // Total Descentralizado: apenas 400 (exclui 230446)
      expect(screen.getByTestId('current-descentralizado')).toHaveTextContent('400');
      expect(screen.getByTestId('current-liquidado')).toHaveTextContent(/^150$/);
      expect(screen.getByTestId('current-pago')).toHaveTextContent(/^100$/);
      expect(JSON.parse(screen.getByTestId('current-origens').textContent!)).toContainEqual(
        expect.objectContaining({ origem: '230446', empenhado: 70 }),
      );
      // Quantidade de empenhos do exercício: 2 (inclui 230446)
      expect(screen.getByTestId('current-empenhos-corrente')).toHaveTextContent('2');
      // Quantidade de empenhos RAP: 1 (inclui 230446)
      expect(screen.getByTestId('current-empenhos-rap')).toHaveTextContent('1');

      fireEvent.click(screen.getByRole('button', { name: 'filter-origem-pnae' }));

      expect(screen.getByTestId('current-empenhado')).toHaveTextContent(/^0$/);
      expect(screen.getByTestId('current-liquidado')).toHaveTextContent(/^0$/);
      expect(screen.getByTestId('current-pago')).toHaveTextContent(/^0$/);
      expect(JSON.parse(screen.getByTestId('current-origens').textContent!)).toEqual([
        expect.objectContaining({ origem: '230446', empenhado: 70 }),
      ]);

      fireEvent.click(screen.getByRole('button', { name: 'clear-filters' }));

      expect(screen.getByTestId('current-empenhado')).toHaveTextContent(/^300$/);
      expect(screen.getByTestId('current-liquidado')).toHaveTextContent(/^150$/);
      expect(screen.getByTestId('current-pago')).toHaveTextContent(/^100$/);
    },
  );

  it('so soma no descentralizado os PTRES do plano do campus (TED fica de fora)', () => {
    const base = mockedUseData.mock.results.at(-1)?.value ?? mockedUseData();
    mockedUseData.mockReturnValue({
      ...base,
      atividades: [makeAtividade({ id: 'ativ-plano', origemRecurso: '231796', valorTotal: 500 })],
      empenhos: [
        makeEmpenho({ id: 'emp-plano', numero: '2026NE000100', origemRecurso: '231796', valor: 300 }),
        makeEmpenho({ id: 'emp-ted', numero: '2026NE000200', origemRecurso: '229503', valor: 900 }),
      ],
      descentralizacoes: [
        makeDescentralizacao({ id: 'desc-plano', origemRecurso: '231796', valor: 450 }),
        makeDescentralizacao({ id: 'desc-ted', origemRecurso: '229503', valor: 12000 }),
      ],
      contaDescentralizacoes: [],
    });

    render(<Dashboard />);

    expect(screen.getByTestId('current-planejado')).toHaveTextContent(/^500$/);
    expect(screen.getByTestId('current-descentralizado')).toHaveTextContent(/^450$/);
    expect(screen.getByTestId('current-empenhado')).toHaveTextContent(/^300$/);
    // Os empenhos do TED continuam contados na lista.
    expect(screen.getByTestId('current-empenhos-corrente')).toHaveTextContent('2');
  });

  it('consolida o planejado de todas as unidades SUAP da UG e permite recortar por unidade', () => {
    mockedUseData.mockReturnValue({
      atividades: [
        makeAtividade({ id: 'ativ-cn', origemRecurso: '231796', valorTotal: 500, suapUnitCode: '19', suapPlanId: 8 }),
        makeAtividade({ id: 'ativ-juc', origemRecurso: '231796', valorTotal: 200, suapUnitCode: '25', suapPlanId: 8 }),
        makeAtividade({ id: 'ativ-manual', origemRecurso: '231796', valorTotal: 10 }),
      ],
      empenhos: [
        makeEmpenho({ id: 'emp-ug', numero: '2026NE000001', origemRecurso: '231796', tipo: 'exercicio', valor: 300 }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('unidades-disponiveis')).toHaveTextContent(/^19,25$/);
    expect(screen.getByTestId('current-planejado')).toHaveTextContent(/^710$/);
    expect(screen.queryByTestId('dashboard-unidade-aviso')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'filter-unidade-25' }));

    expect(screen.getByTestId('current-planejado')).toHaveTextContent(/^210$/);
    expect(screen.getByTestId('current-empenhado')).toHaveTextContent(/^300$/);
    expect(screen.getByTestId('dashboard-unidade-aviso')).toHaveTextContent('DG/JUC');
  });

  // Escopo de 06/12/2026: na Reitoria o painel calcula só com a PROAD; a lista de Empenhos (fora do
  // painel) continua com a UG inteira.
  it('na Reitoria calcula só com os empenhos da PROAD e esconde o recorte por unidade', () => {
    mockAuth = { userCampus: { codigo: '158155', nome: 'Reitoria' } };
    mockedUseData.mockReturnValue({
      atividades: [
        makeAtividade({ id: 'ativ-proad', origemRecurso: '231796', valorTotal: 500, suapUnitCode: '5', suapPlanId: 8, planoInterno: 'L20RLP01ADN' }),
        makeAtividade({ id: 'ativ-proad-pi-diae', origemRecurso: '261941', valorTotal: 769, suapUnitCode: '5', suapPlanId: 8, planoInterno: 'L21IVP23AEN' }),
      ],
      empenhos: [
        makeEmpenho({ id: 'emp-proad', numero: '2026NE000001', origemRecurso: '231796', planoInterno: 'L20RLP01ADN', valor: 300 }),
        makeEmpenho({ id: 'emp-proad-rap', numero: '2025NE000009', origemRecurso: '231796', planoInterno: 'L20RGP60ADN', tipo: 'rap', valor: 80 }),
        makeEmpenho({ id: 'emp-proen', numero: '2026NE000002', origemRecurso: '231796', planoInterno: 'L20RLP19ENN', valor: 900 }),
        makeEmpenho({ id: 'emp-folha', numero: '2026NE000003', origemRecurso: '171158', planoInterno: 'L20TPP99GPN', naturezaDespesa: '319011', valor: 5000 }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('current-planejado')).toHaveTextContent(/^500$/);
    expect(screen.getByTestId('current-empenhado')).toHaveTextContent(/^300$/);
    expect(screen.getByTestId('current-empenhos-corrente')).toHaveTextContent(/^1$/);
    expect(screen.getByTestId('current-empenhos-rap')).toHaveTextContent(/^1$/);
    expect(screen.getByTestId('current-pessoal')).toHaveTextContent(/^0\/0$/);
    expect(screen.getByTestId('current-fora-do-plano')).toHaveTextContent(/^0$/);
    expect(screen.getByTestId('unidades-disponiveis')).toHaveTextContent(/^$/);
    expect(screen.queryByTestId('dashboard-escopo-proad')).not.toBeInTheDocument();
    expect(screen.getByTestId('current-campi-heatmap')).toBeInTheDocument();
  });

  it('separa a folha da DIGPE do Empenhado x Planejado', () => {
    mockedUseData.mockReturnValue({
      atividades: [
        makeAtividade({ id: 'ativ-folha', origemRecurso: '171158', valorTotal: 1000, suapUnitCode: '6', suapPlanId: 8 }),
        makeAtividade({ id: 'ativ-custeio', origemRecurso: '231796', valorTotal: 500, suapUnitCode: '12', suapPlanId: 8 }),
      ],
      empenhos: [
        makeEmpenho({ id: 'emp-folha', numero: '2026NE000030', origemRecurso: '171158', naturezaDespesa: '319011', tipo: 'exercicio', valor: 1050 }),
        makeEmpenho({ id: 'emp-custeio', numero: '2026NE000100', origemRecurso: '231796', naturezaDespesa: '339039', tipo: 'exercicio', valor: 400 }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('current-planejado')).toHaveTextContent(/^500$/);
    expect(screen.getByTestId('current-empenhado')).toHaveTextContent(/^400$/);
    expect(screen.getByTestId('current-pessoal')).toHaveTextContent(/^1000\/1050$/);
  });

  it('separa do empenhado as NEs de TED cujo PTRES não consta do plano do campus', () => {
    mockedUseData.mockReturnValue({
      atividades: [makeAtividade({ id: 'ativ-plano', origemRecurso: '231796', valorTotal: 500 })],
      empenhos: [
        makeEmpenho({ id: 'emp-plano', numero: '2026NE000001', origemRecurso: '231796', tipo: 'exercicio', valor: 300, valorPagoOficial: 100 }),
        makeEmpenho({ id: 'emp-ted', numero: '2026NE000054', origemRecurso: '260596', tipo: 'exercicio', valor: 2951047, valorPagoOficial: 2951047 }),
      ],
      descentralizacoes: [],
      contaDescentralizacoes: [],
      contratos: [],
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

    render(<Dashboard />);

    expect(screen.getByTestId('current-empenhado')).toHaveTextContent(/^300$/);
    expect(screen.getByTestId('current-pago')).toHaveTextContent(/^100$/);
    expect(screen.getByTestId('current-fora-do-plano')).toHaveTextContent(/^2951047$/);
    expect(screen.getByTestId('current-fora-do-plano-origens')).toHaveTextContent(/^260596$/);
  });

  it('identifica corretamente a origem de recurso 230446 para ignorar na soma de empenhado', () => {
    expect(isOrigemRecursoIgnoradaNoEmpenhado('230446')).toBe(true);
    expect(isOrigemRecursoIgnoradaNoEmpenhado('230446 - PNAE')).toBe(true);
    expect(isOrigemRecursoIgnoradaNoEmpenhado('AD.20RL.230446.3')).toBe(true);
    expect(isOrigemRecursoIgnoradaNoEmpenhado(' 230446 ')).toBe(true);
    expect(isOrigemRecursoIgnoradaNoEmpenhado('231796')).toBe(false);
    expect(isOrigemRecursoIgnoradaNoEmpenhado('Tesouro')).toBe(false);
    expect(isOrigemRecursoIgnoradaNoEmpenhado(null)).toBe(false);
    expect(isOrigemRecursoIgnoradaNoEmpenhado(undefined)).toBe(false);
  });
});
