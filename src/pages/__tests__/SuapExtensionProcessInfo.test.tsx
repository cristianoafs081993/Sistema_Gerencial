import { act, render, waitFor } from '@testing-library/react';

import {
  SUAP_EXTENSION_ORIGIN,
  SUAP_EXTENSION_PROCESS_FINANCE_SUMMARY_TYPE,
  SUAP_EXTENSION_PROCESS_INFO_READY_MESSAGE,
} from '@/lib/suapExtensionDispatch';
import SuapExtensionProcessInfo from '@/pages/SuapExtensionProcessInfo';
import { suapProcessFinanceService } from '@/services/suapProcessFinance';
import { suapProcessosService } from '@/services/suapProcessos';
import { suapScraperService } from '@/services/suapScraperService';
import { transparenciaService } from '@/services/transparencia';
import { DEFAULT_BOLSA_PROCESS_MAPPING } from '@/data/defaultProcessMapping';

const extensionMocks = vi.hoisted(() => ({ extensionClient: { from: vi.fn(), functions: { invoke: vi.fn() } } }));
const extensionClient = extensionMocks.extensionClient;
vi.mock('@/lib/extensionSupabase', () => ({
  authenticateExtensionAccessToken: vi.fn().mockResolvedValue({ client: extensionMocks.extensionClient, user: { id: 'user-1' } }),
}));

vi.mock('@/services/suapProcessFinance', async () => {
  const actual = await vi.importActual<typeof import('@/services/suapProcessFinance')>('@/services/suapProcessFinance');
  return {
    ...actual,
    suapProcessFinanceService: { getSummaryBySuapId: vi.fn() },
  };
});

vi.mock('@/services/suapProcessos', () => ({
  suapProcessosService: { getBySuapId: vi.fn() },
}));

vi.mock('@/services/suapScraperService', () => ({
  suapScraperService: {
    syncProcessListInSupabase: vi.fn(),
    storePdfBytesForProcess: vi.fn(),
    runAiExtractionForProcess: vi.fn(),
  },
}));

import { DEFAULT_PROCESS_MAPPINGS } from '@/data/defaultProcessMapping';
import { runSuapLcAutoBuild } from '@/services/suapLcAutoBuildService';
import {
  SUAP_EXTENSION_ALUNO_REQUEST_TYPE,
  SUAP_EXTENSION_ALUNO_RESULT_TYPE,
  SUAP_EXTENSION_LC_DOCUMENTS_REQUEST_TYPE,
  SUAP_EXTENSION_LC_DOCUMENTS_RESULT_TYPE,
  SUAP_EXTENSION_LC_REBUILD_TYPE,
  SUAP_EXTENSION_LC_STATUS_TYPE,
  SUAP_EXTENSION_PROCESS_BENEFICIARY_DOCS_MORE_TYPE,
  SUAP_EXTENSION_PROCESS_BENEFICIARY_DOCS_TYPE,
  type SuapExtensionProcessContextMessage,
} from '@/lib/suapExtensionDispatch';

vi.mock('@/services/transparencia', () => ({
  transparenciaService: {
    getDocumentosPorFavorecido: vi.fn().mockResolvedValue({ data: [], total: 0 }),
  },
}));

vi.mock('@/services/bolsistasPdfService', () => ({ extractBolsistasFromPdfFiles: vi.fn() }));
vi.mock('@/services/lcImportService', () => ({ loadLatestLCRowsFromDb: vi.fn().mockResolvedValue({ rows: [], sourceFile: '' }) }));
vi.mock('@/services/lcSavedListsService', () => ({
  findSharedLcSavedListBySuapId: vi.fn().mockResolvedValue(null),
  saveSharedLcSavedList: vi.fn(),
}));
vi.mock('@/services/suapLcAutoBuildService', async () => {
  const actual = await vi.importActual<typeof import('@/services/suapLcAutoBuildService')>('@/services/suapLcAutoBuildService');
  return { ...actual, runSuapLcAutoBuild: vi.fn().mockResolvedValue(null), extractBolsistasWithAi: vi.fn() };
});

vi.mock('@/services/processMappings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/processMappings')>();
  return {
    ...actual,
    processMappingsService: {
      ...actual.processMappingsService,
      listPublished: vi.fn().mockImplementation(() => Promise.resolve(DEFAULT_PROCESS_MAPPINGS)),
    },
  };
});

const processContext = {
  source: 'siages-suap-extension',
  type: 'siages:suap-process-context',
  version: 1,
  payload: {
    suapId: '987',
    processNumber: '23035.000987.2026-11',
    processUrl: 'https://suap.ifrn.edu.br/processo_eletronico/processo/987/',
    extensionSession: {
      accessToken: 'access-token',
      expiresAt: 9999999999,
    },
  },
};

async function sendContext(data = processContext, origin = SUAP_EXTENSION_ORIGIN) {
  await act(async () => {
    window.dispatchEvent(new MessageEvent('message', { origin, source: window.parent, data }));
  });
}

describe('SuapExtensionProcessInfo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue({
      id: 'process-1',
      suapId: '987',
      url: processContext.payload.processUrl,
      status: 'success',
      numProcesso: processContext.payload.processNumber,
    });
  });

  it('avisa a extensao quando esta pronto para receber o contexto', () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);

    render(<SuapExtensionProcessInfo />);

    expect(postMessage).toHaveBeenCalledWith(SUAP_EXTENSION_PROCESS_INFO_READY_MESSAGE, SUAP_EXTENSION_ORIGIN);
    postMessage.mockRestore();
  });

  it('usa somente o access token efêmero da extensão para consultar e enviar o resumo financeiro', async () => {
    const summary = {
      status: 'ready' as const,
      escopoContrato: true,
      contrato: { numero: '00040/2026' },
      totais: { empenhado: 1000, saldo: 700 },
      empenhos: [],
    };
    vi.mocked(suapProcessFinanceService.getSummaryBySuapId).mockResolvedValue(summary);
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);

    render(<SuapExtensionProcessInfo />);
    await sendContext();

    await waitFor(() => expect(suapProcessosService.getBySuapId).toHaveBeenCalledWith('987', extensionClient));
    await waitFor(() => expect(suapProcessFinanceService.getSummaryBySuapId).toHaveBeenCalledWith('987', extensionClient));
    expect(postMessage).toHaveBeenCalledWith({
      source: 'siages',
      type: SUAP_EXTENSION_PROCESS_FINANCE_SUMMARY_TYPE,
      version: 1,
      payload: summary,
    }, SUAP_EXTENSION_ORIGIN);
    postMessage.mockRestore();
  });

  it('ignora contexto enviado por outra origem', async () => {
    render(<SuapExtensionProcessInfo />);
    await sendContext(processContext, 'https://origem-invalida.exemplo');

    await Promise.resolve();
    expect(suapProcessFinanceService.getSummaryBySuapId).not.toHaveBeenCalled();
  });

  it('publica erro acionavel quando a consulta financeira excede o limite', async () => {
    vi.mocked(suapProcessFinanceService.getSummaryBySuapId).mockImplementation(() => new Promise(() => undefined));
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
    const realSetTimeout = window.setTimeout.bind(window);
    vi.spyOn(window, 'setTimeout').mockImplementation(((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      if (timeout === 30_000) {
        queueMicrotask(() => {
          if (typeof handler === 'function') handler(...args);
        });
        return 30_000;
      }
      return realSetTimeout(handler, timeout, ...args);
    }) as typeof window.setTimeout);

    render(<SuapExtensionProcessInfo />);
    await sendContext();

    await waitFor(() => expect(postMessage).toHaveBeenCalledWith({
      source: 'siages',
      type: 'siages:suap-process-sync-status',
      version: 1,
      payload: {
        stage: 'error',
        message: 'A consulta financeira demorou demais. Tente novamente.',
        retryable: true,
      },
    }, SUAP_EXTENSION_ORIGIN));
    postMessage.mockRestore();
  });

  it('Refazer extração baixa o PDF de novo e repete a IA mesmo com o processo pronto', async () => {
    vi.mocked(suapProcessFinanceService.getSummaryBySuapId).mockResolvedValue({ status: 'empty', escopoContrato: false, contrato: null, totais: null, empenhos: [] });
    vi.mocked(suapScraperService.runAiExtractionForProcess).mockResolvedValue({ queued: true, status: 'queued_extraction' });
    const bytes = new ArrayBuffer(4);
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(((message: { type?: string }) => {
      if (message?.type !== 'siages:suap-process-pdf-request') return;
      queueMicrotask(() => window.dispatchEvent(new MessageEvent('message', {
        origin: SUAP_EXTENSION_ORIGIN, source: window.parent,
        data: { source: 'siages-suap-extension', type: 'siages:suap-process-pdf-result', version: 1, payload: { suapId: '987', bytes } },
      })));
    }) as typeof window.parent.postMessage);

    render(<SuapExtensionProcessInfo />);
    await sendContext({ ...processContext, payload: { ...processContext.payload, refazerExtracao: true } } as typeof processContext);

    await waitFor(() => expect(suapScraperService.runAiExtractionForProcess).toHaveBeenCalledWith(
      { suapId: '987' }, 'user-1', expect.any(Function), { force: true }, extensionClient,
    ));
    expect(suapScraperService.storePdfBytesForProcess).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(suapProcessFinanceService.getSummaryBySuapId).toHaveBeenCalledTimes(2));
    expect(suapScraperService.runAiExtractionForProcess).toHaveBeenCalledTimes(1);
    postMessage.mockRestore();
  });

  it('sem o pedido, processo pronto não gera PDF nem chama a IA', async () => {
    vi.mocked(suapProcessFinanceService.getSummaryBySuapId).mockResolvedValue({ status: 'empty', escopoContrato: false, contrato: null, totais: null, empenhos: [] });
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
    render(<SuapExtensionProcessInfo />);
    await sendContext();
    await waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ payload: { stage: 'ready', message: 'Dados do processo atualizados.' } }), SUAP_EXTENSION_ORIGIN));
    expect(suapScraperService.storePdfBytesForProcess).not.toHaveBeenCalled();
    expect(suapScraperService.runAiExtractionForProcess).not.toHaveBeenCalled();
    postMessage.mockRestore();
  });

  it('cadastra um processo ausente antes de publicar os dados', async () => {
    vi.mocked(suapProcessosService.getBySuapId)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({
        id: 'process-1',
        suapId: '987',
        url: processContext.payload.processUrl,
        status: 'success',
        numProcesso: processContext.payload.processNumber,
      });
    vi.mocked(suapProcessFinanceService.getSummaryBySuapId).mockResolvedValue({
      status: 'not-found', escopoContrato: false, contrato: null, totais: null, empenhos: [],
    });

    render(<SuapExtensionProcessInfo />);
    await sendContext();


    await waitFor(() => expect(suapScraperService.syncProcessListInSupabase).toHaveBeenCalledWith([{
      suapId: '987',
      numProcesso: processContext.payload.processNumber,
      url: processContext.payload.processUrl,
    }], 'user-1', {}, extensionClient));
    expect(suapProcessosService.getBySuapId).toHaveBeenCalledTimes(2);
  });

  it('envia o snapshot inicial e o fluxo de bolsas imediatamente ao receber o contexto da extensão com assunto de bolsas', async () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
    const bolsasContext = {
      ...processContext,
      payload: {
        ...processContext.payload,
        assunto: 'Pagamento de Bolsas de Extensão',
        beneficiario: 'Bolsista Fulano',
        caixa: 'Coordenação de Extensão',
      },
    };

    render(<SuapExtensionProcessInfo />);
    await sendContext(bolsasContext);

    // Deve emitir o snapshot com os dados capturados da página
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      source: 'siages',
      type: 'siages:suap-process-snapshot',
      payload: expect.objectContaining({
        process: expect.objectContaining({
          assunto: 'Pagamento de Bolsas de Extensão',
          beneficiario: 'Bolsista Fulano',
          caixa: 'Coordenação de Extensão',
        }),
      }),
    }), SUAP_EXTENSION_ORIGIN);

    // Deve emitir o fluxo de Bolsas imediatamente (sem cair no fallback de Nota Fiscal)
    await waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      source: 'siages',
      type: 'siages:suap-process-flow',
      payload: expect.objectContaining({
        summary: expect.objectContaining({
          mappingId: 'liquidacao-pagamento-bolsas',
        }),
      }),
    }), SUAP_EXTENSION_ORIGIN));

    postMessage.mockRestore();
  });

  it('mantém o fluxo de bolsas mesmo se o processo salvo no banco ainda não possuir assunto', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue({
      id: 'process-1',
      suapId: '987',
      url: processContext.payload.processUrl,
      status: 'success',
      numProcesso: processContext.payload.processNumber,
      assunto: null as unknown as string,
    });
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
    const bolsasContext = {
      ...processContext,
      payload: {
        ...processContext.payload,
        assunto: 'Pagamento de bolsa de pesquisa',
      },
    };

    render(<SuapExtensionProcessInfo />);
    await sendContext(bolsasContext);

    await waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      source: 'siages',
      type: 'siages:suap-process-flow',
      payload: expect.objectContaining({
        summary: expect.objectContaining({
          mappingId: 'liquidacao-pagamento-bolsas',
        }),
      }),
    }), SUAP_EXTENSION_ORIGIN));

    // Nenhuma chamada deve ter selecionado nota fiscal
    const flowCalls = postMessage.mock.calls.filter((call) => (call[0] as { type?: string })?.type === 'siages:suap-process-flow');
    flowCalls.forEach((call) => {
      const payload = (call[0] as { payload?: { summary?: { mappingId?: string } } })?.payload;
      expect(payload?.summary?.mappingId).toBe('liquidacao-pagamento-bolsas');
    });

    postMessage.mockRestore();
  });

  it('respeita a etapa atual definida manualmente no contexto da rota', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue({
      id: 'process-1',
      suapId: '987',
      url: processContext.payload.processUrl,
      status: 'success',
      numProcesso: processContext.payload.processNumber,
      assunto: 'Pagamento de bolsa',
    });
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
    const contextWithManualStep = {
      ...processContext,
      payload: {
        ...processContext.payload,
        assunto: 'Pagamento de bolsa',
        route: {
          events: [],
          selectedMappingId: 'liquidacao-pagamento-bolsas',
          manualCurrentStepNodeId: 'bolsa-step-4',
        },
      },
    };

    render(<SuapExtensionProcessInfo />);
    await sendContext(contextWithManualStep);

    await waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      source: 'siages',
      type: 'siages:suap-process-flow',
      payload: expect.objectContaining({
        summary: expect.objectContaining({
          mappingId: 'liquidacao-pagamento-bolsas',
          currentNodeId: 'bolsa-step-4',
          isManualCurrentStep: true,
        }),
      }),
    }), SUAP_EXTENSION_ORIGIN));

    postMessage.mockRestore();
  });
  it('aplica customMappings enviados no contexto e reflete a automacao customizada no resumo', async () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage');
    const customMapping = {
      ...DEFAULT_BOLSA_PROCESS_MAPPING,
      title: 'Mapeamento Customizado de Bolsas',
      updatedAt: '2026-09-25T16:00:00.000Z',
      nodes: DEFAULT_BOLSA_PROCESS_MAPPING.nodes.map((n) =>
        n.id === 'bolsa-step-1'
          ? {
              ...n,
              title: 'Anexar documentacao personalizada',
              automation: {
                enabled: true,
                title: 'Upload customizado no SUAP',
                action: 'suap_upload_document',
                tipoConferencia: 'Cópia Autenticada Administrativamente',
                tipoDocumento: 'Nota Fiscal',
                assunto: 'Nota Fiscal Customizada',
              },
            }
          : n
      ),
    };

    const contextWithCustom: SuapExtensionProcessContextMessage = {
      ...processContext,
      payload: {
        ...processContext.payload,
        route: {
          events: [],
          selectedMappingId: 'liquidacao-pagamento-bolsas',
          manualCurrentStepNodeId: 'bolsa-step-1',
          customMappings: [customMapping],
        },
      },
    };

    render(<SuapExtensionProcessInfo />);
    await sendContext(contextWithCustom);

    await waitFor(() => {
      const flowCalls = postMessage.mock.calls.filter((call) => (call[0] as { type?: string })?.type === 'siages:suap-process-flow');
      expect(flowCalls.length).toBeGreaterThan(0);
      const payload = (flowCalls[0][0] as any).payload;
      const step1 = payload.summary.steps.find((s: any) => s.nodeId === 'bolsa-step-1');
      expect(step1?.title).toBe('Anexar documentacao personalizada');
      expect(step1?.automation?.tipoConferencia).toBe('Cópia Autenticada Administrativamente');
      expect(step1?.automation?.tipoDocumento).toBe('Nota Fiscal');
    });

    postMessage.mockRestore();
  });

  describe('lista de credores automatica', () => {
    const bolsaContext = {
      ...processContext,
      payload: { ...processContext.payload, assunto: 'Bolsa TAL 2026 - Outubro.', tipoProcesso: 'Ensino: Pagamento de Bolsa' },
    };

    it('nao monta lista em processo que nao e de bolsa', async () => {
      render(<SuapExtensionProcessInfo />);
      await sendContext();
      await waitFor(() => expect(suapProcessosService.getBySuapId).toHaveBeenCalled());
      expect(runSuapLcAutoBuild).not.toHaveBeenCalled();
    });

    it('monta em processo de bolsa: pede os documentos ao SUAP e publica o status', async () => {
      const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
      render(<SuapExtensionProcessInfo />);
      await sendContext(bolsaContext);

      await waitFor(() => expect(runSuapLcAutoBuild).toHaveBeenCalledTimes(1));
      const [info, deps, options] = vi.mocked(runSuapLcAutoBuild).mock.calls[0];
      expect(info).toEqual({ suapId: '987', processNumber: '23035.000987.2026-11', assunto: 'Bolsa TAL 2026 - Outubro.', tipoProcesso: 'Ensino: Pagamento de Bolsa' });
      expect(options).toEqual({ force: false });

      const documentsPromise = deps.requestDocuments();
      expect(postMessage).toHaveBeenCalledWith({ source: 'siages', type: SUAP_EXTENSION_LC_DOCUMENTS_REQUEST_TYPE, version: 1, payload: { suapId: '987' } }, SUAP_EXTENSION_ORIGIN);
      const documents = [{ id: '1168328', title: 'Ofício Nº 156/2026', type: 'Ofício', kind: 'text', text: 'conteudo' }];
      // Resposta de outra origem e ignorada; a da extensao resolve o pedido.
      window.dispatchEvent(new MessageEvent('message', { origin: 'https://origem-invalida.exemplo', source: window.parent, data: { source: 'siages-suap-extension', type: SUAP_EXTENSION_LC_DOCUMENTS_RESULT_TYPE, version: 1, payload: { suapId: '987', documents: [] } } }));
      window.dispatchEvent(new MessageEvent('message', { origin: SUAP_EXTENSION_ORIGIN, source: window.parent, data: { source: 'siages-suap-extension', type: SUAP_EXTENSION_LC_DOCUMENTS_RESULT_TYPE, version: 1, payload: { suapId: '987', documents } } }));
      await expect(documentsPromise).resolves.toEqual(documents);

      deps.onStatus({ suapId: '987', stage: 'ready', message: 'ok', listId: 'list-1' });
      expect(postMessage).toHaveBeenCalledWith({ source: 'siages', type: SUAP_EXTENSION_LC_STATUS_TYPE, version: 1, payload: { suapId: '987', stage: 'ready', message: 'ok', listId: 'list-1' } }, SUAP_EXTENSION_ORIGIN);
      postMessage.mockRestore();
    });

    it('pede a extensao o CPF dos alunos informados pela matricula e ignora respostas invalidas', async () => {
      const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
      render(<SuapExtensionProcessInfo />);
      await sendContext(bolsaContext);
      await waitFor(() => expect(runSuapLcAutoBuild).toHaveBeenCalledTimes(1));
      const deps = vi.mocked(runSuapLcAutoBuild).mock.calls[0][1];

      const alunosPromise = deps.resolveMatriculas!(['20251030480001', '20241031120002']);
      expect(postMessage).toHaveBeenCalledWith({
        source: 'siages', type: SUAP_EXTENSION_ALUNO_REQUEST_TYPE, version: 1,
        payload: { suapId: '987', matriculas: ['20251030480001', '20241031120002'] },
      }, SUAP_EXTENSION_ORIGIN);
      const result = (alunos: unknown[]) => new MessageEvent('message', {
        origin: SUAP_EXTENSION_ORIGIN, source: window.parent,
        data: { source: 'siages-suap-extension', type: SUAP_EXTENSION_ALUNO_RESULT_TYPE, version: 1, payload: { suapId: '987', alunos } },
      });
      // Matricula fora do padrao invalida a resposta inteira; a valida resolve o pedido.
      window.dispatchEvent(result([{ matricula: '../admin', cpf: '529.982.247-25' }]));
      window.dispatchEvent(result([
        { matricula: '20251030480001', cpf: '529.982.247-25', nome: 'Aluna Ficticia' },
        { matricula: '20241031120002', error: 'O SUAP respondeu 403.' },
      ]));
      await expect(alunosPromise).resolves.toEqual(new Map([['20251030480001', { cpf: '529.982.247-25', nome: 'Aluna Ficticia' }]]));
      postMessage.mockRestore();
    });

    it('remonta com force quando a extensao pede', async () => {
      render(<SuapExtensionProcessInfo />);
      await sendContext(bolsaContext);
      await waitFor(() => expect(runSuapLcAutoBuild).toHaveBeenCalledTimes(1));

      await sendContext({ source: 'siages-suap-extension', type: SUAP_EXTENSION_LC_REBUILD_TYPE, version: 1, payload: { suapId: '987' } } as never);

      await waitFor(() => expect(runSuapLcAutoBuild).toHaveBeenCalledTimes(2));
      expect(vi.mocked(runSuapLcAutoBuild).mock.calls[1][2]).toEqual({ force: true });
    });

    it('consulta RPs/NPs pelo CPF da aluna unica mesmo quando o extrator geral nao trouxe o CPF dela', async () => {
      const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
      vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue({
        id: 'process-1',
        suapId: '987',
        url: processContext.payload.processUrl,
        status: 'success',
        numProcesso: processContext.payload.processNumber,
        beneficiario: 'PROFESSORA ORIENTADORA',
        cpfCnpj: '111.444.777-35',
      });
      vi.mocked(suapProcessFinanceService.getSummaryBySuapId).mockResolvedValue({
        status: 'empty',
        escopoContrato: false,
        contrato: null,
        totais: null,
        empenhos: [],
      });
      vi.mocked(transparenciaService.getDocumentosPorFavorecido).mockImplementation(async (cpf) => {
        if (cpf.replace(/\D/g, '') === '52998224725') {
          return {
            total: 1,
            data: [{
              id: '2026RP000420',
              valor_original: 800,
              valor_pago: 800,
              estado: 'PAGO',
              processo: '23035.000987.2026-11',
              favorecido_nome: 'MARINA SANTANA',
              favorecido_documento: '529.982.247-25',
              data_emissao: '2026-11-10',
              empenho_numero: '2026NE000135',
              itens: [],
              situacoes: [],
            }],
          };
        }
        return { data: [], total: 0 };
      });

      render(<SuapExtensionProcessInfo />);
      await sendContext(bolsaContext);
      await waitFor(() => expect(runSuapLcAutoBuild).toHaveBeenCalledTimes(1));

      const deps = vi.mocked(runSuapLcAutoBuild).mock.calls[0][1];
      deps.onStatus({
        suapId: '987',
        stage: 'single',
        message: 'Apenas 1 estudante identificado; Lista de credores não é necessária.',
        found: 1,
        beneficiario: { nome: 'MARINA SANTANA', cpf: '529.982.247-25' },
      });

      await waitFor(() => {
        expect(transparenciaService.getDocumentosPorFavorecido).toHaveBeenCalledWith(
          '529.982.247-25',
          { page: 1, perPage: 50, client: extensionClient },
        );
        expect(postMessage).toHaveBeenCalledWith(
          expect.objectContaining({
            source: 'siages',
            type: SUAP_EXTENSION_PROCESS_BENEFICIARY_DOCS_TYPE,
            payload: expect.objectContaining({
              suapId: '987',
              cpfCnpj: '529.982.247-25',
              total: 1,
              items: [expect.objectContaining({ id: '2026RP000420', valorOriginal: 800 })],
            }),
          }),
          SUAP_EXTENSION_ORIGIN,
        );
      });
      postMessage.mockRestore();
    });
  });

  it('consulta RPs/NPs do beneficiario e carrega paginas adicionais sob demanda', async () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage');
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue({
      id: 'proc-1',
      suapId: '987',
      url: 'https://suap.ifrn.edu.br/processo_eletronico/processo/987/',
      status: 'success',
      numProcesso: '23035.000987.2026-11',
      cpfCnpj: '10.877.412/0011-30',
      beneficiario: 'Fornecedor Alfa',
    });
    vi.mocked(suapProcessFinanceService.getSummaryBySuapId).mockResolvedValue({
      status: 'empty',
      escopoContrato: false,
      totais: { empenhado: 0, saldo: 0 },
      empenhos: [],
    });
    vi.mocked(transparenciaService.getDocumentosPorFavorecido)
      .mockResolvedValueOnce({
        total: 52,
        data: [{
          id: '2026NP000085',
          valor_original: 1200,
          valor_pago: 0,
          estado: 'PENDENTE DE REALIZAÇÃO',
          processo: '23035.000987.2026-11',
          favorecido_nome: 'Fornecedor Alfa',
          favorecido_documento: '10.877.412/0011-30',
          data_emissao: '2026-10-15',
          empenho_numero: '2026NE000010',
          itens: [],
          situacoes: [],
        }],
      })
      .mockResolvedValueOnce({
        total: 52,
        data: [{
          id: '2026RP000001',
          valor_original: 500,
          valor_pago: 500,
          estado: 'PAGO',
          processo: '23035.000100.2026-11',
          favorecido_nome: 'Fornecedor Alfa',
          favorecido_documento: '10.877.412/0011-30',
          data_emissao: '2026-09-10',
          itens: [],
          situacoes: [],
        }],
      });

    render(<SuapExtensionProcessInfo />);
    await sendContext();

    await waitFor(() => {
      expect(transparenciaService.getDocumentosPorFavorecido).toHaveBeenCalledWith(
        '10.877.412/0011-30',
        { page: 1, perPage: 50, client: extensionClient },
      );
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'siages',
          type: SUAP_EXTENSION_PROCESS_BENEFICIARY_DOCS_TYPE,
          version: 1,
          payload: expect.objectContaining({
            suapId: '987',
            cpfCnpj: '10.877.412/0011-30',
            total: 52,
            page: 1,
            append: false,
            items: [expect.objectContaining({ id: '2026NP000085', estado: 'PENDENTE DE REALIZAÇÃO', valorOriginal: 1200 })],
          }),
        }),
        SUAP_EXTENSION_ORIGIN,
      );
    });

    await sendContext({
      source: 'siages-suap-extension',
      type: SUAP_EXTENSION_PROCESS_BENEFICIARY_DOCS_MORE_TYPE,
      version: 1,
      payload: { suapId: '987', cpfCnpj: '10.877.412/0011-30', page: 2 },
    } as never);

    await waitFor(() => {
      expect(transparenciaService.getDocumentosPorFavorecido).toHaveBeenCalledWith(
        '10.877.412/0011-30',
        { page: 2, perPage: 50, client: extensionClient },
      );
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: SUAP_EXTENSION_PROCESS_BENEFICIARY_DOCS_TYPE,
          payload: expect.objectContaining({
            suapId: '987',
            page: 2,
            append: true,
            items: [expect.objectContaining({ id: '2026RP000001', estado: 'PAGO' })],
          }),
        }),
        SUAP_EXTENSION_ORIGIN,
      );
    });
    postMessage.mockRestore();
  });
});
