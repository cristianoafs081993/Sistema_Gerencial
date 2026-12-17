import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ImportacaoDados from '@/pages/ImportacaoDados';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { creditosDisponiveisDetalhesService, parseCreditoDisponivelFile } from '@/services/creditosDisponiveisDetalhes';
import { dataImportLogsService } from '@/services/dataImportLogsService';

const testState = vi.hoisted(() => ({
  isSuperAdmin: true,
  optionalIsSuperAdmin: false,
  importHandlers: new Map<string, (data: Record<string, string>[]) => void | Promise<void>>(),
  importHints: new Map<string, { recommendedFilename?: string; expectedFields: string[] }>(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isSuperAdmin: testState.isSuperAdmin,
  }),
  useOptionalAuth: () => ({ userCampus: null, isSuperAdmin: testState.optionalIsSuperAdmin }),
}));

vi.mock('@/contexts/DataContext', () => ({
  useData: vi.fn(),
}));

vi.mock('@/services/creditosDisponiveisDetalhes', () => ({
  creditosDisponiveisDetalhesService: {
    importReport: vi.fn(),
  },
  parseCreditoDisponivelFile: vi.fn(),
}));

vi.mock('@/services/descentralizacoesContaSaldos', () => ({
  descentralizacoesContaSaldosService: {
    upsertBatch: vi.fn(),
    replaceForCampus: vi.fn(),
  },
}));

vi.mock('@/services/descentralizacoes', () => ({
  descentralizacoesService: {
    processDevolucao: vi.fn(),
    getAll: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue(undefined),
    createMany: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/services/dataImportLogsService', () => ({
  dataImportLogsService: {
    recordImportRunStart: vi.fn().mockResolvedValue('run-mock-123'),
    recordImportRunSuccess: vi.fn().mockResolvedValue(undefined),
    recordImportRunFailure: vi.fn().mockResolvedValue(undefined),
    fetchUnifiedObservabilityLogs: vi.fn().mockResolvedValue([
      {
        id: 'manual_1',
        timestamp: '2026-08-28T10:00:00Z',
        pipelineKey: 'descentralizacoes',
        pipelineLabel: 'Descentralizações de Crédito',
        module: 'orcamentario',
        sourceType: 'manual_upload',
        sourceName: 'NC.csv',
        status: 'success',
        rowsDetected: 10,
        rowsWritten: 10,
        rowsSkipped: 0,
        rowsUpdated: 0,
      },
    ]),
    fetchDatasetStatusMatrix: vi.fn().mockResolvedValue([
      {
        key: 'descentralizacoes',
        name: 'Descentralizações de Crédito',
        module: 'orcamentario',
        description: 'Notas de Crédito',
        supportedSources: ['manual_upload', 'email_csv'],
        lastUpdatedAt: '2026-08-28T10:00:00Z',
        lastStatus: 'success',
        lastSourceType: 'manual_upload',
        lastSourceName: 'NC.csv',
        lastErrorMessage: null,
        lastRowsCount: 10,
        hasRecentError: false,
        totalRunsCount: 1,
      },
    ]),
    fetchObservabilityStats: vi.fn().mockResolvedValue({
      totalRuns: 1,
      successCount: 1,
      failedCount: 0,
      warningCount: 0,
      skippedCount: 0,
      manualUploadsCount: 1,
      emailIngestionsCount: 0,
      apiSyncsCount: 0,
      healthyDatasetsCount: 1,
      unhealthyDatasetsCount: 0,
      lastActivityTimestamp: '2026-08-28T10:00:00Z',
    }),
  },
}));

vi.mock('@/lib/siafi-parser', () => ({
  parseSiafiCsv: vi.fn(),
  syncSiafiDataToDb: vi.fn(),
}));

// O card do plano 8 sincroniza sozinho ao abrir. Sem este mock ele chamava a rede de verdade e
// terminava depois do fim do teste ("window is not defined" no CI).
vi.mock('@/services/suapPlanSyncService', () => ({
  suapPlanSyncService: {
    status: vi.fn().mockResolvedValue({ run: null, batch: null }),
    sync: vi.fn().mockResolvedValue({ status: 'noop' }),
    syncAll: vi.fn().mockResolvedValue({ status: 'noop' }),
    connect: vi.fn(),
  },
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    loading: vi.fn(),
  },
}));

vi.mock('@/components/HeaderParts', () => ({
  HeaderSubtitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/ui/tabs', () => ({
  Tabs: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
  TabsContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/JsonImportDialog', () => ({
  JsonImportDialog: ({
    title,
    onImport,
    recommendedFilename,
    expectedFields,
  }: {
    title: string;
    onImport: (data: Record<string, string>[]) => void | Promise<void>;
    recommendedFilename?: string;
    expectedFields: string[];
  }) => {
    testState.importHandlers.set(title, onImport);
    testState.importHints.set(title, { recommendedFilename, expectedFields });
    return null;
  },
}));


vi.mock('@/components/modals/PFImportDialog', () => ({
  PFImportDialog: () => null,
}));

const mockedUseData = vi.mocked(useData);

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ImportacaoDados />
    </QueryClientProvider>,
  );
}

describe('ImportacaoDados', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    testState.importHandlers.clear();
    testState.importHints.clear();
    testState.optionalIsSuperAdmin = false;
    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [],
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
  });

  it('renderiza as abas de navegação (Envio de Arquivos e Central de Observabilidade)', () => {
    renderPage();

    expect(screen.queryByText(/Hub Central de Importações & Observabilidade/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Exclusivo Administrador/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Recarregar Tudo/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Envio de Arquivos/i)).toBeInTheDocument();
    expect(screen.getByText(/Central de Observabilidade & Logs/i)).toBeInTheDocument();
    expect(screen.getAllByText('Módulo Orçamentário').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Módulo Financeiro').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Contratos e Gestão Operacional').length).toBeGreaterThan(0);
  });

  it('não oferece mais sincronização manual de contratos (o sync é só o automático diário)', () => {
    renderPage();

    expect(screen.queryByText(/Sincronizar Contratos/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Contratos (Comprasnet)')).not.toBeInTheDocument();
  });

  it('indica os CSVs oficiais esperados nos importadores de Liquidações e Pagamentos', () => {
    renderPage();

    expect(testState.importHints.get('Importar Documentos Hábeis')?.recommendedFilename)
      .toBe('8 - Documentos Hábeis.csv');
    expect(testState.importHints.get('Importar Fonte SOF / Liquidações')?.recommendedFilename)
      .toBe('9 - Liquidações.csv');
    expect(testState.importHints.get('Importar Ordens Bancárias / Pagos')?.recommendedFilename)
      .toBe('12 - Ordens Bancárias (5).csv');
    expect(testState.importHints.get('Importar Situações (Despesas/Retenções)')?.recommendedFilename)
      .toBe('21 -Retenções por NP.csv');
    expect(testState.importHints.get('Importar Ordens Bancárias / Pagos')?.expectedFields)
      .toContain('documento_origem');
  });

  it('renderiza a central de observabilidade com matriz de bases e tabela de logs', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Matriz de Observabilidade e Atualização das Bases')).toBeInTheDocument();
      expect(screen.getByText('Histórico Cronológico de Ingestões e Atualizações')).toBeInTheDocument();
    });
  });

  it('processa reconciliação de descentralizações e grava o log de execução', async () => {
    const addDescentralizacao = vi.fn();
    const updateDescentralizacao = vi.fn().mockResolvedValue(undefined);

    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [],
      descentralizacoes: [
        {
          id: 'legacy-desc',
          dataEmissao: new Date('2026-01-09'),
          origemRecurso: '231796',
          naturezaDespesa: '339000',
          planoInterno: 'L20RLP01ADN',
          valor: 10000,
          notaCredito: undefined,
          operacaoTipo: undefined,
          descricao: 'DESCENTRALIZACAO',
          dimensao: 'AD - Administração',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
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
      addDescentralizacao,
      updateDescentralizacao,
      deleteDescentralizacao: vi.fn(),
      getResumoOrcamentario: vi.fn(),
      getTotalPlanejado: vi.fn(),
      getTotalEmpenhado: vi.fn(),
      getTotalDescentralizado: vi.fn(),
      getADescentralizar: vi.fn(),
      getSaldoTotal: vi.fn(),
      refreshData: vi.fn(),
    });

    renderPage();

    const importHandler = Array.from(testState.importHandlers.entries()).find(([title]) =>
      title.includes('Descentralizações'),
    )?.[1];

    expect(importHandler).toBeDefined();
    await importHandler?.([
      {
        nc: '158155264352026NC000002',
        ncoperacaotipo: 'DESCENTRALIZACAO DE CREDITO',
        ncdiaemissao: '09/01/2026',
        ncdescricao: 'DESCENTRALIZACAO ORCAMENTARIA',
        nccelulaptres: '231796',
        nccelulanaturezadespesa: '339000',
        nccelulaplanointerno: 'L20RLP01ADN',
        nccelulavalor: '10000',
      },
    ]);

    expect(dataImportLogsService.recordImportRunStart).toHaveBeenCalledWith(
      expect.objectContaining({
        pipeline: 'descentralizacoes',
      }),
    );
    expect(updateDescentralizacao).toHaveBeenCalledWith(
      'legacy-desc',
      expect.objectContaining({
        notaCredito: '2026NC000002',
      }),
    );
    expect(dataImportLogsService.recordImportRunSuccess).toHaveBeenCalledWith(
      'run-mock-123',
      expect.objectContaining({
        rowsDetected: 1,
        rowsUpdated: 1,
      }),
    );
  });

  describe('descentralizações com a coluna NC Item - Favorecido', () => {
    const baseRow = {
      nc: '158155264352026NC000002',
      nccelulatipo: 'DESTINO',
      ncoperacaotipo: 'DESCENTRALIZACAO DE CREDITO',
      ncdiaemissao: '09/01/2026',
      ncdescricao: 'DESCENTRALIZACAO ORCAMENTARIA',
      nccelulaptres: '231796',
      nccelulanaturezadespesa: '339000',
      nccelulaplanointerno: 'L20RLP01ADN',
      nccelulavalor: '10000',
    };
    const rows = [
      { ...baseRow, ncitemfavorecido: '158366' }, // campus da sessao (Currais Novos)
      { ...baseRow, ncitemfavorecido: '152711' }, // outro campus do IFRN
      { ...baseRow, ncitemfavorecido: '153103' }, // UFRN: fora dos campi
      { ...baseRow, ncoperacaotipo: 'DETALHAMENTO DE CREDITO', ncitemfavorecido: '-8' },
    ];

    const openHandler = () => {
      renderPage();
      const handler = Array.from(testState.importHandlers.entries()).find(([title]) =>
        title.includes('Descentralizações (CSV Principal)'),
      )?.[1];
      expect(handler).toBeDefined();
      return handler!;
    };

    it('superadmin grava cada campus em lote e ignora detalhamento e favorecidos fora do IFRN', async () => {
      testState.optionalIsSuperAdmin = true;
      const { descentralizacoesService } = await import('@/services/descentralizacoes');

      await openHandler()(rows);

      expect(descentralizacoesService.getAll).toHaveBeenCalledWith('152711');
      expect(descentralizacoesService.createMany).toHaveBeenCalledTimes(2);
      expect(descentralizacoesService.createMany).toHaveBeenCalledWith(
        [expect.objectContaining({ notaCredito: '2026NC000002', valor: 10000 })],
        '158366',
      );
      expect(descentralizacoesService.createMany).toHaveBeenCalledWith(
        [expect.objectContaining({ notaCredito: '2026NC000002', valor: 10000 })],
        '152711',
      );
      expect(descentralizacoesService.create).not.toHaveBeenCalled();
      expect(dataImportLogsService.recordImportRunSuccess).toHaveBeenCalledWith(
        'run-mock-123',
        expect.objectContaining({ rowsWritten: 2 }),
      );
    });

    it('nao duplica o que o campus da sessao ja tem e nunca mistura chaves entre campi', async () => {
      testState.optionalIsSuperAdmin = true;
      const { descentralizacoesService } = await import('@/services/descentralizacoes');
      mockedUseData.mockReturnValue({
        ...mockedUseData(),
        descentralizacoes: [
          {
            id: 'ja-existe',
            dataEmissao: new Date('2026-01-09'),
            origemRecurso: '231796',
            naturezaDespesa: '339000',
            planoInterno: 'L20RLP01ADN',
            valor: 10000,
            notaCredito: '2026NC000002',
            dimensao: 'AD - Administração',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
      });

      await openHandler()(rows);

      // Currais Novos (sessao) ja tinha a linha: nao reinsere; Natal Cidade Alta (vazio) recebe a sua.
      expect(descentralizacoesService.createMany).toHaveBeenCalledTimes(1);
      expect(descentralizacoesService.createMany).toHaveBeenCalledWith(
        [expect.objectContaining({ notaCredito: '2026NC000002' })],
        '152711',
      );
    });

    it('divide a gravacao em lotes de 200 linhas por campus sem perder nem repetir linhas', async () => {
      testState.optionalIsSuperAdmin = true;
      const { descentralizacoesService } = await import('@/services/descentralizacoes');
      const muitas = Array.from({ length: 450 }, (_, index) => ({
        ...baseRow,
        nc: `15815526435${'2026'}NC${String(index + 1).padStart(6, '0')}`,
        ncitemfavorecido: '152711',
        nccelulavalor: String(100 + index),
      }));

      await openHandler()(muitas);

      const chamadas = vi.mocked(descentralizacoesService.createMany).mock.calls;
      expect(chamadas.map(([lote]) => lote.length)).toEqual([200, 200, 50]);
      expect(chamadas.every(([, campus]) => campus === '152711')).toBe(true);
      const ncs = chamadas.flatMap(([lote]) => lote.map((item) => item.notaCredito));
      expect(new Set(ncs).size).toBe(450);
      expect(dataImportLogsService.recordImportRunSuccess).toHaveBeenCalledWith(
        'run-mock-123',
        expect.objectContaining({ rowsWritten: 450 }),
      );
    });

    it('grava NCs diferentes com a mesma data, PI, PTRES, natureza e valor no mesmo campus', async () => {
      testState.optionalIsSuperAdmin = true;
      const { descentralizacoesService } = await import('@/services/descentralizacoes');

      await openHandler()([
        { ...baseRow, ncitemfavorecido: '152711' },
        { ...baseRow, nc: '158155264352026NC000003', ncitemfavorecido: '152711' },
      ]);

      const [[lote, campus]] = vi.mocked(descentralizacoesService.createMany).mock.calls;
      expect(campus).toBe('152711');
      expect(lote.map((item) => item.notaCredito)).toEqual(['2026NC000002', '2026NC000003']);
    });

    it('nao grava duas vezes a mesma linha repetida dentro do arquivo', async () => {
      testState.optionalIsSuperAdmin = true;
      const { descentralizacoesService } = await import('@/services/descentralizacoes');

      await openHandler()([
        { ...baseRow, ncitemfavorecido: '152711' },
        { ...baseRow, ncitemfavorecido: '152711' },
      ]);

      expect(descentralizacoesService.createMany).toHaveBeenCalledWith(
        [expect.objectContaining({ notaCredito: '2026NC000002' })],
        '152711',
      );
    });

    it('lote barrado por duplicata (23505) e refeito linha a linha: so a duplicada fica de fora', async () => {
      testState.optionalIsSuperAdmin = true;
      const { descentralizacoesService } = await import('@/services/descentralizacoes');
      vi.mocked(descentralizacoesService.createMany)
        .mockRejectedValueOnce({ code: '23505', message: 'duplicate key value' });
      vi.mocked(descentralizacoesService.create)
        .mockRejectedValueOnce({ code: '23505', message: 'duplicate key value' })
        .mockResolvedValueOnce(undefined as never);

      await openHandler()([
        { ...baseRow, ncitemfavorecido: '152711' },
        { ...baseRow, nc: '158155264352026NC000009', ncitemfavorecido: '152711', nccelulavalor: '500' },
      ]);

      expect(descentralizacoesService.create).toHaveBeenCalledTimes(2);
      expect(dataImportLogsService.recordImportRunSuccess).toHaveBeenCalledWith(
        'run-mock-123',
        expect.objectContaining({ rowsWritten: 1, rowsSkipped: 1 }),
      );
      expect(dataImportLogsService.recordImportRunFailure).not.toHaveBeenCalled();
    });

    it('mostra o motivo real quando o Supabase rejeita a gravacao', async () => {
      testState.optionalIsSuperAdmin = true;
      const { descentralizacoesService } = await import('@/services/descentralizacoes');
      vi.mocked(descentralizacoesService.createMany)
        .mockRejectedValueOnce({ code: '42501', message: 'new row violates row-level security policy' });

      await openHandler()([{ ...baseRow, ncitemfavorecido: '152711' }]);

      expect(dataImportLogsService.recordImportRunFailure).toHaveBeenCalledWith(
        'run-mock-123',
        expect.objectContaining({
          errorMessage: expect.stringContaining('new row violates row-level security policy'),
        }),
      );
      expect(descentralizacoesService.create).not.toHaveBeenCalled();
    });

    it('usuario comum so grava o proprio campus e as demais linhas sao contadas como ignoradas', async () => {
      testState.optionalIsSuperAdmin = false;
      const { descentralizacoesService } = await import('@/services/descentralizacoes');

      await openHandler()(rows);

      expect(descentralizacoesService.createMany).toHaveBeenCalledTimes(1);
      expect(descentralizacoesService.createMany).toHaveBeenCalledWith(expect.any(Array), '158366');
      expect(descentralizacoesService.getAll).not.toHaveBeenCalled();
    });

    it('arquivo sem a coluna de favorecido continua indo para o campus da sessao', async () => {
      const { descentralizacoesService } = await import('@/services/descentralizacoes');

      await openHandler()([baseRow]);

      expect(descentralizacoesService.createMany).toHaveBeenCalledTimes(1);
      expect(descentralizacoesService.createMany).toHaveBeenCalledWith(expect.any(Array), '158366');
    });
  });

  it('processa upload de Saldo RAP passando o File para o parser e sincronizando no banco com log', async () => {
    const { parseSiafiCsv, syncSiafiDataToDb } = await import('@/lib/siafi-parser');
    vi.mocked(parseSiafiCsv).mockResolvedValue([
      {
        numeroCompleto: '158366264352024NE000010',
        numeroResumido: '2024NE000010',
        processo: '',
        favorecidoNome: '',
        favorecidoDocumento: '',
        descricao: '',
        naturezaDespesa: '',
        planoInterno: '',
        ptres: '',
        isRap: true,
        valorLiquidadoOficial: 0,
        valorPagoOficial: 0,
        valorEmpenhado: 0,
        rapInscrito: 0,
        rapALiquidar: 0,
        rapLiquidado: 0,
        rapPago: 0,
        rapAPagar: 3570,
        valorLiquidadoAPagar: 0,
        saldoRapOficial: 3570,
        rapSaldoOnly: true,
      },
    ]);
    vi.mocked(syncSiafiDataToDb).mockResolvedValue({
      atualizados: 1,
      criados: 0,
      erros: 0,
      ignoradas: { total: 0, porUg: {}, ugDesconhecida: 0, semPermissao: 0 },
    });

    const { container } = renderPage();
    const rapInput = container.querySelector('input[type="file"][accept=".csv"]:nth-of-type(3)') as HTMLInputElement;
    expect(rapInput).toBeInTheDocument();

    const file = new File(['"NE CCor","Métrica"\n"158366264352024NE000010","Saldo","3570"'], 'saldo_rap.csv', { type: 'text/csv' });
    fireEvent.change(rapInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(parseSiafiCsv).toHaveBeenCalledWith(file);
      expect(syncSiafiDataToDb).toHaveBeenCalled();
      expect(dataImportLogsService.recordImportRunStart).toHaveBeenCalledWith(
        expect.objectContaining({
          pipeline: 'rap_saldo',
          sourceName: 'saldo_rap.csv',
        }),
      );
      expect(dataImportLogsService.recordImportRunSuccess).toHaveBeenCalledWith(
        'run-mock-123',
        expect.objectContaining({
          rowsDetected: 1,
          rowsUpdated: 1,
        }),
      );
    });
  });
  describe('conta contábil de descentralizações com a coluna UG Executora', () => {
    const contaRows = [
      { ptres: '171166', ugexecutora: '158366', empty_2: 'CAMPUS CURRAIS NOVOS', metrica: 'Saldo', empty_4: '25.773,63' },
      { ptres: '171166', ugexecutora: '152711', empty_2: 'CAMPUS NATAL - CIDADE ALTA', metrica: 'Saldo', empty_4: '21.087,59' },
      { ptres: '170856', ugexecutora: '153103', empty_2: 'OUTRO ORGAO', metrica: 'Saldo', empty_4: '1,00' },
    ];

    const openContaHandler = () => {
      renderPage();
      const handler = Array.from(testState.importHandlers.entries()).find(([title]) =>
        title.includes('Conta Contábil de Descentralizações'),
      )?.[1];
      expect(handler).toBeDefined();
      return handler!;
    };

    it('superadmin substitui o retrato de cada campus e ignora UG fora do IFRN', async () => {
      testState.optionalIsSuperAdmin = true;
      const { descentralizacoesContaSaldosService } = await import('@/services/descentralizacoesContaSaldos');

      await openContaHandler()(contaRows);

      expect(descentralizacoesContaSaldosService.upsertBatch).not.toHaveBeenCalled();
      expect(descentralizacoesContaSaldosService.replaceForCampus).toHaveBeenCalledTimes(2);
      expect(descentralizacoesContaSaldosService.replaceForCampus).toHaveBeenCalledWith(
        [expect.objectContaining({ ptres: '171166', valor: 25773.63, campusUasg: '158366' })],
        '158366',
      );
      expect(descentralizacoesContaSaldosService.replaceForCampus).toHaveBeenCalledWith(
        [expect.objectContaining({ ptres: '171166', valor: 21087.59, campusUasg: '152711' })],
        '152711',
      );
      expect(dataImportLogsService.recordImportRunSuccess).toHaveBeenCalledWith(
        'run-mock-123',
        expect.objectContaining({ rowsWritten: 2, rowsSkipped: 1 }),
      );
    });

    it('usuario comum so grava o proprio campus', async () => {
      testState.optionalIsSuperAdmin = false;
      const { descentralizacoesContaSaldosService } = await import('@/services/descentralizacoesContaSaldos');

      await openContaHandler()(contaRows);

      expect(descentralizacoesContaSaldosService.replaceForCampus).toHaveBeenCalledTimes(1);
      expect(descentralizacoesContaSaldosService.replaceForCampus).toHaveBeenCalledWith(
        [expect.objectContaining({ ptres: '171166', campusUasg: '158366' })],
        '158366',
      );
    });
  });
});
