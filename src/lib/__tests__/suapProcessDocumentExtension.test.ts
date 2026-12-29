import { readFileSync } from 'node:fs';
import { waitFor } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type ExtensionApi = {
  isScannedDocumentPage?: () => boolean;
  getProcessId: () => string | null;
  getProcessNumber: () => string;
  buildContext: (session?: unknown) => { payload: { suapId: string; processNumber: string } } | null;
  parseProcessRoute: () => Array<{ unit?: string; label: string }>;
  installToolkit: () => Promise<void>;
  renderFinanceSummary: (summary: unknown) => void;
  openModal: () => void;
  closeModal: () => void;
  disposeDocumentAnalysis?: () => void;
  scanDocumentCards?: () => void;
  selectTab: (tab: string) => void;
  normalizeSnippetKey: (value: string) => string;
};

const localValues: Record<string, unknown> = {
  'siages-extension-session': { accessToken: 'access', refreshToken: 'refresh', expiresAt: Date.now() / 1000 + 3600 },
};
const syncValues: Record<string, unknown> = {};

function storageArea(values: Record<string, unknown>) {
  return {
    get: vi.fn((key: string, callback: (result: Record<string, unknown>) => void) => callback({ [key]: values[key] })),
    set: vi.fn((entries: Record<string, unknown>, callback?: () => void) => { Object.assign(values, entries); callback?.(); }),
    remove: vi.fn((key: string, callback?: () => void) => { delete values[key]; callback?.(); }),
  };
}

function authRuntime(chromeApi: { storage: { local: ReturnType<typeof storageArea> } }) {
  return {
    lastError: undefined,
    sendMessage: vi.fn((message: { type: string; email?: string; password?: string }, callback: (response: unknown) => void) => {
      void (async () => {
        try {
          if (message.type === 'get-session') {
            callback({ ok: true, session: localValues['siages-extension-session'] || null });
            return;
          }
          if (message.type === 'sign-out') {
            await new Promise<void>((resolve) => chromeApi.storage.local.remove('siages-extension-session', resolve));
            callback({ ok: true, session: null });
            return;
          }
          if (message.type !== 'sign-in') {
            callback({ ok: false, error: 'Operação de autenticação desconhecida.' });
            return;
          }

          const response = await fetch('https://mnqhwyrzhgykjlyyqodd.supabase.co/auth/v1/token?grant_type=password', {
            method: 'POST',
            body: JSON.stringify({ email: message.email, password: message.password }),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) {
            const code = String(payload?.error || payload?.code || '').toLowerCase();
            const error = response.status === 400 || response.status === 401 || code === 'invalid_grant' || code === 'invalid_credentials'
              ? 'E-mail ou senha do SIAGES inválidos. Confirme o acesso no SIAGES ou redefina a senha.'
              : `Não foi possível autenticar no SIAGES (HTTP ${response.status}).`;
            callback({ ok: false, error });
            return;
          }
          const session = {
            accessToken: payload.access_token,
            refreshToken: payload.refresh_token,
            expiresAt: Math.floor(Date.now() / 1000) + Number(payload.expires_in || 3600),
          };
          await new Promise<void>((resolve) => chromeApi.storage.local.set({ 'siages-extension-session': session }, resolve));
          callback({ ok: true, session });
        } catch (error) {
          callback({ ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      })();
    }),
  };
}

function loadProcessScript({ withPreferences = false, withClassifier = false } = {}) {
  const testWindow = window as typeof window & {
    __SIAGES_SUAP_PROCESS_TEST__?: boolean;
    __siagesSuapProcessDocument?: ExtensionApi;
    chrome?: unknown;
  };
  testWindow.__SIAGES_SUAP_PROCESS_TEST__ = true;
  const chromeApi = {
    storage: { local: storageArea(localValues), sync: storageArea(syncValues), onChanged: { addListener: vi.fn() } },
  };
  testWindow.chrome = { ...chromeApi, runtime: authRuntime(chromeApi) };
  window.eval(readFileSync(extensionFixturePath('extension-auth-client.js'), 'utf8'));
  // No manifest, user-preferences.js vem antes do process-document.js.
  if (withPreferences) window.eval(readFileSync(extensionFixturePath('user-preferences.js'), 'utf8'));
  if (withClassifier) window.eval(readFileSync(extensionFixturePath('process-classifier.js'), 'utf8'));
  window.eval(readFileSync(extensionFixturePath('process-document.js'), 'utf8'));
  if (!testWindow.__siagesSuapProcessDocument) throw new Error('Content script nao carregado.');
  return testWindow.__siagesSuapProcessDocument;
}

function financeSummary() {
  return {
    status: 'ready', beneficiario: { nome: 'Fornecedor Alfa' }, contrato: { numero: '00040/2026' }, escopoContrato: true,
    totais: { empenhado: 1000, saldo: 700 },
    empenhos: [{ numero: '2026NE000001', empenhado: 1000, saldo: 700, liquidacoes: [
      { numero: 'NF 123', data: '2026-02-20', situacao: 'Liquidada', valor: 280 },
      { numero: 'NF 124', data: '2026-02-21', situacao: 'Siafi Apropriado', valor: 20 },
    ] }],
  };
}

describe('process-document 1.9', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main><aside id="timeline"><div>Recebido por COFINC/CN</div><div>Encaminhado por DIAD/CN</div></aside><p>Processo 23035.000001.2026-11</p></main>';
    window.history.replaceState(null, '', '/processo_eletronico/processo/321/');
    window.sessionStorage.clear();
    Object.defineProperty(document, 'referrer', { configurable: true, value: '' });
    localValues['siages-extension-session'] = { accessToken: 'access', refreshToken: 'refresh', expiresAt: Date.now() / 1000 + 3600 };
    localValues['siages-toolkit-collapsed'] = false;
    delete localValues['siages-toolkit-sections-collapsed'];
    syncValues['siages-snippets'] = { '/cn': 'Currais Novos' };
  });

  afterEach(() => {
    const testWindow = window as typeof window & Record<string, unknown>;
    (testWindow.__siagesSuapProcessDocument as ExtensionApi | undefined)?.disposeDocumentAnalysis?.();
    delete testWindow.__SIAGES_SUAP_PROCESS_TEST__;
    delete testWindow.__siagesSuapProcessDocument;
    delete testWindow.SiagesExtensionAuth;
    delete testWindow.SiagesProcessClassifier;
    delete testWindow.chrome;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reconhece as duas rotas de processo e gera contexto sem tokens por padrao', () => {
    let api = loadProcessScript();
    expect(api.getProcessId()).toBe('321');
    expect(api.getProcessNumber()).toBe('23035.000001.2026-11');
    expect(api.buildContext()).toMatchObject({ payload: { suapId: '321', processNumber: '23035.000001.2026-11' } });
    expect(api.parseProcessRoute()).toEqual([
      expect.objectContaining({ unit: 'COFINC/CN' }),
      expect.objectContaining({ unit: 'DIAD/CN' }),
    ]);

    delete (window as typeof window & Record<string, unknown>).__siagesSuapProcessDocument;
    window.history.replaceState(null, '', '/processo_eletronico/visualizar_processo/654/');
    api = loadProcessScript();
    expect(api.getProcessId()).toBe('654');

    delete (window as typeof window & Record<string, unknown>).__siagesSuapProcessDocument;
    document.body.innerHTML = '<main><a href="/processo_eletronico/processo/789/">Processo 23035.000001.2026-11</a></main>';
    window.history.replaceState(null, '', '/documento_eletronico/visualizar_documento/1116308/');
    api = loadProcessScript();
    expect(api.getProcessId()).toBe('789');
  });

  it('extrai assunto e dados da página no payload do contexto', () => {
    document.body.innerHTML = '<main><aside id="timeline"><div>Recebido por COFINC/CN</div></aside> <p>Processo 23035.000001.2026-11</p> <p>Assunto: Pagamento de Bolsas do Edital 01/2026</p> <p>Interessado: Bolsista Maria</p> <p>CPF: 123.456.789-00</p></main>';
    window.history.replaceState(null, '', '/processo_eletronico/processo/321/');
    const api = loadProcessScript();
    const context = api.buildContext();

    expect(context).toMatchObject({
      payload: {
        suapId: '321',
        processNumber: '23035.000001.2026-11',
        assunto: 'Pagamento de Bolsas do Edital 01/2026',
        beneficiario: 'Bolsista Maria',
        cpfCnpj: '123.456.789-00',
        route: expect.objectContaining({
          assunto: 'Pagamento de Bolsas do Edital 01/2026',
        }),
      },
    });
  });

  it('injeta uma unica vez no topo da lateral sem cabecalho nem abas e com Gerar documento no topo', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await api.installToolkit();

    const root = document.getElementById('siages-suap-toolkit');
    expect(document.querySelectorAll('#siages-suap-toolkit')).toHaveLength(1);
    expect(document.getElementById('timeline')?.firstElementChild).toBe(root);
    expect(root?.querySelector('.suape-header')).toBeNull();
    expect(root?.querySelector('.suape-tabs')).toBeNull();
    expect(root?.querySelectorAll('[role="tab"]')).toHaveLength(0);
    expect(root?.querySelector('.suape-top-actions button[data-action="generate-document"]')).toHaveTextContent('Gerar documento');
    expect(root?.dataset.theme).toBe('dark');
  });

  it('insere o icone de analise dentro do card apenas para TR ou ETP', async () => {
    document.body.innerHTML = '<main><aside id="timeline"><div>Recebido por COFINC/CN</div></aside><section id="document-card" class="card"><a href="https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/987/">Termo de Referência: TR 2/2026</a><div>TERMO DE APROVAÇÃO do TERMO DE REFERÊNCIA</div></section><section class="card"><a href="https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/988/">TERMO DE APROVAÇÃO do TERMO DE REFERÊNCIA</a></section></main>';
    const api = loadProcessScript();
    await api.installToolkit();

    const card = document.getElementById('document-card')!;
    expect(card.querySelectorAll('.siages-suap-document-ai-slot')).toHaveLength(1);
    expect(card.querySelector('.siages-suap-document-ai-button')).toHaveAttribute('aria-label', 'Analisar Termo de Referência com IA');
    expect(card.querySelectorAll('.siages-suap-document-ai-button')).toHaveLength(2);
    expect(card.querySelector('[data-action="view-saved-analysis"]')).toHaveAttribute('aria-label', 'Consultar última análise salva de Termo de Referência');
    expect(card.querySelector('.siages-suap-document-ai-slot')?.previousElementSibling).toBe(card.querySelector('a'));
    expect(document.querySelectorAll('.siages-suap-document-ai-slot')).toHaveLength(1);

    api.scanDocumentCards();
    expect(card.querySelectorAll('.siages-suap-document-ai-slot')).toHaveLength(1);
  });

  it('prioriza a selecao do elemento aside.right quando presente no SUAP', async () => {
    document.body.innerHTML = '<main><aside class="right"><div class="box">Trâmites</div></aside><p>Processo 23035.000001.2026-11</p></main>';
    const api = loadProcessScript();
    await api.installToolkit();

    const root = document.getElementById('siages-suap-toolkit');
    const asideRight = document.querySelector('aside.right');
    expect(asideRight?.firstElementChild).toBe(root);
  });

  it('ignora a preferencia de tema antiga e nao altera o body do SUAP', async () => {
    localValues['siages-toolkit-theme'] = 'light';
    const originalBodyClass = document.body.className;
    const api = loadProcessScript();
    await api.installToolkit();
    const root = document.getElementById('siages-suap-toolkit')!;

    // Sem tema detectado, vale o modo escuro de reserva, não o "Claro" salvo.
    expect(root.dataset.theme).toBe('dark');
    delete localValues['siages-toolkit-theme'];
    expect(document.body.className).toBe(originalBodyClass);
  });

  it('posiciona Gerar documento so dentro de Beneficiario, sem botao na action-bar do SUAP, e oculta Orcamentario sem saldo', async () => {
    document.body.innerHTML = `
      <main>
        <div class="title-container">
          <h2>Processo 23035.000001.2026-11</h2>
          <div class="action-bar-container">
            <ul class="action-bar">
              <li><a href="#" class="btn primary">Encaminhar</a></li>
            </ul>
          </div>
        </div>
        <aside id="timeline"><div>Recebido por COFINC/CN</div></aside>
      </main>
    `;
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', beneficiario: 'Fornecedor Alfa', cpfCnpj: '12345678000190', dadosCompletos: { val_nf: '1.250,00' } },
      } },
    }));
    api.renderFinanceSummary(financeSummary());

    const root = document.getElementById('siages-suap-toolkit')!;
    expect(root.dataset.scanned).toBe('false');

    // Botão só dentro do card Beneficiário (sem botão solto fora dele)
    const beneficiaryBody = document.getElementById('suape-sec-beneficiario-body')!;
    expect(beneficiaryBody.querySelector('.suape-beneficiary-footer button[data-action="generate-document"]')).toHaveTextContent('Gerar documento');
    expect(root.querySelector('.suape-top-actions')).toBeNull();

    // Os botões nativos do SUAP ficam como estavam
    const actionBar = document.querySelector('ul.action-bar')!;
    expect(actionBar.querySelectorAll('li')).toHaveLength(1);
    expect(actionBar).not.toHaveTextContent('Gerar documento');
    beneficiaryBody.querySelector<HTMLButtonElement>('button[data-action="generate-document"]')!.click();
    expect(document.getElementById('siages-suap-dispatch-modal')).toBeTruthy();
    api.closeModal();

    const titles = Array.from(root.querySelectorAll('.suape-section-title')).map((el) => el.textContent);
    expect(titles.slice(0, 3)).toEqual(['Beneficiário', 'Orçamentário', 'Documento e pagamento']);

    const financePanel = document.getElementById('siages-suap-finance-panel')!;
    // Cabeçalho usa <span> igual aos demais cards e não repete o nome do beneficiário já exibido acima
    expect(financePanel.querySelector('.suape-section-header > span.suape-section-title')).toHaveTextContent('Orçamentário');
    expect(financePanel).not.toHaveTextContent('Fornecedor Alfa');
    expect(financePanel).toHaveTextContent('Filtrado pelo contrato 00040/2026');

    const orcHeader = financePanel.querySelector('.suape-section-header') as HTMLButtonElement;
    expect(orcHeader.getAttribute('aria-expanded')).toBe('true');
    orcHeader.click();
    expect(orcHeader.getAttribute('aria-expanded')).toBe('false');
    expect(localValues['siages-toolkit-sections-collapsed']).toContain('suape-sec-orcamentario');

    // Sem empenhos com saldo positivo, o bloco Orçamentário fica oculto
    api.renderFinanceSummary({
      status: 'ready',
      beneficiario: { nome: 'Fornecedor Alfa' },
      contrato: { numero: '00040/2026' },
      empenhos: [{ numero: '2024NE000320', empenhado: 1000, saldo: 0, liquidacoes: [] }],
    });
    expect(document.getElementById('siages-suap-finance-panel')).toBeNull();
  });

  it('renderiza snapshot com copia individual e lista de empenhos', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', beneficiario: 'Fornecedor Alfa', cpfCnpj: '12345678000190', assunto: 'Servico', dadosCompletos: { val_nf: '1.250,00', notas_fiscais: [{ numero: 'DANFE 2350', data_emissao: '2026-01-10', valor: '100,00' }, { numero: 'DANFE 2347', data_emissao: '2026-01-11', valor: '80,00' }], empenhos: ['2026NE000001', '2026NE000002'], dados_bancarios: { banco: 'Banco do Brasil', agencia: '1234', conta: '5678-9' }, retencoes_tributarias: { optante_simples_nacional: true, iss: '25,00', ir: '37,35', csll: '15,56', cofins: '37,65', pis_pasep: '8,16' } } },
      } },
    }));

    const summary = document.querySelector('[data-panel="summary"]');
    expect(summary).toHaveTextContent('Fornecedor Alfa');
    expect(summary).toHaveTextContent('DANFE 2350');
    expect(summary).toHaveTextContent('DANFE 2347');
    expect(summary).not.toHaveTextContent('Status');
    expect(summary).not.toHaveTextContent('Atualizado');
    expect(summary).toHaveTextContent('Banco do Brasil');
    expect(summary).toHaveTextContent('Empenhos');
    expect(summary).not.toHaveTextContent('Retenções e empenhos');
    expect(summary).not.toHaveTextContent('Regime');
    expect(summary).not.toHaveTextContent('ISS');
    expect(summary).not.toHaveTextContent('INSS');
    expect(summary).not.toHaveTextContent('IR');
    expect(summary).not.toHaveTextContent('CSLL');
    expect(summary).not.toHaveTextContent('COFINS');
    expect(summary).not.toHaveTextContent('PIS/PASEP');
    expect(summary).not.toHaveTextContent('25,00');
    expect(summary).toHaveTextContent('2026NE000002');
    expect(summary?.querySelectorAll('.suape-copy').length).toBeGreaterThan(8);
  });

  it('avisa onde a leitura do PDF discorda do Contratos.gov.br, sem o aviso de origem', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '322', processNumber: '23035.000002.2026-11' },
        process: { suapId: '322', numProcesso: '23035.000002.2026-11', status: 'processing_extraction', beneficiario: 'Fornecedor Beta', cpfCnpj: '11.205.406/0001-27', dadosCompletos: {
          val_nf: '4.100,00',
          notas_fiscais: [{ numero: '6396', data_emissao: '17/11/2026', valor: '4.100,00' }],
          empenhos: ['2026NE000083'],
          contratos_instrumento_cobranca: {
            fonte: 'contratos.gov.br',
            divergencias: [{ campo: 'valor', contratos: '4.100,00', ia: '4.010,00' }, { campo: 'notas', contratos: '421', ia: '521' }],
            numeros_corrigidos_pela_chave: [{ lancado: '3.396', chave: '6396' }],
          },
        } },
      } },
    }));

    const summary = document.querySelector('[data-panel="summary"]');
    expect(summary).not.toHaveTextContent('Fornecedor, nota, valor e empenho vieram do Contratos.gov.br.');
    expect(summary).toHaveTextContent('Confira o valor: no Contratos está 4.100,00, na leitura do PDF 4.010,00.');
    expect(summary).toHaveTextContent('Confira a nota: no Contratos está 421, na leitura do PDF 521.');
    expect(summary).toHaveTextContent('No Contratos a nota foi lançada como 3.396; vale 6396, da chave de acesso.');
    expect(summary).toHaveTextContent('2026NE000083');
  });

  it('oculta os blocos do Resumo escolhidos no popup e reage à mudança com o painel aberto', async () => {
    const testWindow = window as typeof window & { SiagesUserPreferences?: unknown; chrome?: { storage: { onChanged: { addListener: ReturnType<typeof vi.fn> } } } };
    syncValues['siages-user-preferences'] = { hiddenSummaryBlocks: ['beneficiario', 'dados-bancarios'] };
    try {
      const api = loadProcessScript({ withPreferences: true });
      await api.installToolkit();
      await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
      const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
      window.dispatchEvent(new MessageEvent('message', {
        origin: 'https://www.siages.com.br', source: frame.contentWindow,
        data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
          fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
          process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', beneficiario: 'Fornecedor Alfa', cpfCnpj: '12345678000190', assunto: 'Servico', dadosCompletos: { val_nf: '1.250,00', dados_bancarios: { banco: 'Banco do Brasil', agencia: '1234', conta: '5678-9' }, empenhos: ['2026NE000001'] } },
        } },
      }));

      const summary = document.querySelector('[data-panel="summary"]')!;
      await waitFor(() => expect(summary).toHaveTextContent('1.250,00'));
      expect(summary).toHaveTextContent('2026NE000001');
      expect(summary).not.toHaveTextContent('Fornecedor Alfa');
      expect(summary).not.toHaveTextContent('Banco do Brasil');

      const listeners = testWindow.chrome!.storage.onChanged.addListener.mock.calls.map(([listener]) => listener as (changes: object, area: string) => void);
      const change = (newValue: unknown) => listeners.forEach((listener) => listener({ 'siages-user-preferences': { newValue } }, 'sync'));
      change({ hiddenSummaryBlocks: ['beneficiario', 'rps-nps', 'documento-pagamento', 'dados-bancarios', 'retencoes-empenhos', 'conclusao', 'caminho-processo', 'lista-credores'] });
      expect(summary).not.toHaveTextContent('1.250,00');
      expect(summary).not.toHaveTextContent('Os blocos do Resumo estão ocultos');

      change({});
      expect(summary).toHaveTextContent('Fornecedor Alfa');
      expect(summary).toHaveTextContent('Banco do Brasil');
      expect(summary).not.toHaveTextContent('Os blocos do Resumo estão ocultos');
    } finally {
      delete syncValues['siages-user-preferences'];
      delete testWindow.SiagesUserPreferences;
    }
  });

  it('aplica a política do superadmin aos demais usuários no Resumo sem restringir o próprio superadmin', async () => {
    const testWindow = window as typeof window & {
      SiagesUserPreferences?: unknown;
      chrome?: { storage: { onChanged: { addListener: ReturnType<typeof vi.fn> } } };
    };
    const previousSession = localValues['siages-extension-session'];
    localValues['siages-summary-blocks-policy'] = { hiddenBlocks: ['dados-bancarios'] };
    const snapshotEvent = (frame: HTMLIFrameElement) => new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-process-snapshot',
        version: 1,
        payload: {
          fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
          process: {
            suapId: '321',
            numProcesso: '23035.000001.2026-11',
            status: 'success',
            beneficiario: 'Fornecedor Alfa',
            cpfCnpj: '12345678000190',
            assunto: 'Servico',
            dadosCompletos: {
              val_nf: '1.250,00',
              dados_bancarios: { banco: 'Banco do Brasil', agencia: '1234', conta: '5678-9' },
              empenhos: ['2026NE000001'],
            },
          },
        },
      },
    });

    try {
      // Usuário comum: Dados bancários fica oculto pela política administrativa.
      localValues['siages-extension-session'] = {
        accessToken: 'user-token',
        refreshToken: 'refresh',
        expiresAt: Date.now() / 1000 + 3600,
        user: { email: 'servidor@ifrn.edu.br' },
      };
      const api = loadProcessScript({ withPreferences: true });
      await api.installToolkit();
      await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
      const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
      window.dispatchEvent(snapshotEvent(frame));

      const summary = document.querySelector('[data-panel="summary"]')!;
      await waitFor(() => expect(summary).toHaveTextContent('Fornecedor Alfa'));
      expect(summary).not.toHaveTextContent('Banco do Brasil');

      // Atualização ao vivo da política administrativa (ocultando todos os blocos).
      const listeners = testWindow.chrome!.storage.onChanged.addListener.mock.calls.map(([listener]) => listener as (changes: object, area: string) => void);
      listeners.forEach((listener) => listener({
        'siages-summary-blocks-policy': {
          newValue: {
            hiddenBlocks: ['beneficiario', 'rps-nps', 'documento-pagamento', 'dados-bancarios', 'retencoes-empenhos', 'conclusao', 'caminho-processo', 'lista-credores'],
          },
        },
      }, 'local'));
      expect(summary).not.toHaveTextContent('Fornecedor Alfa');
      expect(summary).not.toHaveTextContent('Os blocos do Resumo estão ocultos');

      // Superadmin: continua enxergando Dados bancários mesmo com a política para outros usuários ativa.
      localValues['siages-extension-session'] = {
        accessToken: 'admin-token',
        refreshToken: 'refresh',
        expiresAt: Date.now() / 1000 + 3600,
        user: { email: 'cristiano.cnrn@gmail.com', app_metadata: { role: 'superadmin' } },
      };
      listeners.forEach((listener) => listener({ 'siages-extension-session': { newValue: localValues['siages-extension-session'] } }, 'local'));
      await waitFor(() => expect(summary).toHaveTextContent('Banco do Brasil'));
    } finally {
      localValues['siages-extension-session'] = previousSession;
      delete localValues['siages-summary-blocks-policy'];
      delete testWindow.SiagesUserPreferences;
    }
  });

  it('copia o assunto direto dos Dados gerais do SUAP e não o repete no Resumo', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const assunto = 'Pagamento do Programa de Auxílio Transporte referente ao mês de dezembro de 2026.';
    document.body.innerHTML = `<main><aside id="timeline"><div>Recebido por COFINC/CN</div></aside><p>Processo 23035.000001.2026-11</p>
      <dl class="definition-list"><div class="list-item"><dt>Tipo</dt><dd>Pagamento de Auxílio-Transporte</dd></div>
      <div class="list-item"><dt>Assunto</dt><dd>${assunto}</dd></div></dl></main>`;
    const api = loadProcessScript();
    await api.installToolkit();

    const dd = Array.from(document.querySelectorAll('dd')).find((item) => item.textContent?.includes('dezembro'))!;
    const button = dd.querySelector('.siages-page-copy') as HTMLButtonElement;
    expect(button).toHaveAttribute('aria-label', 'Copiar assunto');
    expect(document.querySelectorAll('.siages-page-copy')).toHaveLength(1);
    button.click();
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(assunto));
    // O botão não entra no assunto lido pela extensão.
    expect(api.buildContext()?.payload).toMatchObject({ assunto });
    // Reinstalar não duplica o botão.
    await api.installToolkit();
    expect(dd.querySelectorAll('.siages-page-copy')).toHaveLength(1);

    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', beneficiario: 'Fornecedor Alfa', cpfCnpj: '12345678000190', assunto, dadosCompletos: {} },
      } },
    }));
    const summary = document.querySelector('[data-panel="summary"]')!;
    await waitFor(() => expect(summary).toHaveTextContent('Fornecedor Alfa'));
    expect(summary).not.toHaveTextContent('dezembro de 2026');
    expect([...summary.querySelectorAll('.suape-data-row > span:first-child')].map((label) => label.textContent)).not.toContain('Assunto');
  });

  it('mostra o aviso de sincronização só enquanto atualiza e o esconde quando os dados estão atualizados', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    const summary = document.querySelector('[data-panel="summary"]')!;
    const postStatus = (payload: Record<string, unknown>) => window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-sync-status', version: 1, payload },
    }));

    postStatus({ stage: 'checking', message: 'Consultando o processo no SIAGES...' });
    await waitFor(() => expect(summary.querySelector('.suape-status')).toHaveTextContent('Consultando o processo no SIAGES...'));

    postStatus({ stage: 'ready', message: 'Dados do processo atualizados.' });
    await waitFor(() => expect(summary.querySelector('.suape-status')).toBeNull());
    expect(summary).not.toHaveTextContent('Dados do processo atualizados.');

    postStatus({ stage: 'error', message: 'Falha ao consultar.', retryable: true });
    await waitFor(() => expect(summary.querySelector('.suape-status')).toHaveTextContent('Falha ao consultar.'));
  });

  it('copia o número do processo no título da página do SUAP e não o repete no Resumo', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    document.body.innerHTML = '<main><span class="status">Em trâmite</span><h2>Processo 23035.000001.2026-11</h2><h2>Documentos</h2></main>';
    const api = loadProcessScript();
    await api.installToolkit();

    const heading = document.querySelector('main h2')!;
    const button = heading.querySelector('.siages-page-copy') as HTMLButtonElement;
    expect(button).toHaveAttribute('aria-label', 'Copiar número do processo');
    // Número e botão ficam juntos num span sem quebra, sem mexer no layout do cabeçalho do SUAP.
    expect(button.parentElement).toHaveClass('siages-page-copy-inline');
    expect(button.parentElement?.firstChild?.textContent).toBe('23035.000001.2026-11');
    expect(heading.className).toBe('');
    expect(heading.textContent).toBe('Processo 23035.000001.2026-11⧉');
    expect(document.querySelectorAll('.siages-page-copy')).toHaveLength(1);
    button.click();
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('23035.000001.2026-11'));
    // O botão não altera o número lido pela extensão nem é duplicado ao reinstalar.
    expect(api.getProcessNumber()).toBe('23035.000001.2026-11');
    await api.installToolkit();
    expect(heading.querySelectorAll('.siages-page-copy')).toHaveLength(1);

    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', beneficiario: 'Fornecedor Alfa', dadosCompletos: {} },
      } },
    }));
    const summary = document.querySelector('[data-panel="summary"]')!;
    await waitFor(() => expect(summary).toHaveTextContent('Fornecedor Alfa'));
    expect(summary).not.toHaveTextContent('23035.000001.2026-11');
  });

  it('permite copiar CPF/CNPJ somente com dígitos além do valor original', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', beneficiario: 'Fornecedor Alfa', cpfCnpj: '10.877.412/0011-30', dadosCompletos: {} },
      } },
    }));

    const row = await waitFor(() => {
      const cpfCnpjRow = [...document.querySelectorAll('.suape-data-row')]
        .find((item) => item.querySelector('span')?.textContent === 'CPF/CNPJ');
      expect(cpfCnpjRow).toBeTruthy();
      return cpfCnpjRow!;
    });
    expect(row.querySelectorAll('.suape-copy')).toHaveLength(2);
    (row.querySelector('[aria-label="Copiar CPF/CNPJ sem pontuação"]') as HTMLButtonElement).click();

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('10877412001130'));
  });

  it('substitui o carregamento financeiro por erro quando o iframe falha', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-process-sync-status',
        version: 1,
        payload: { stage: 'error', message: 'A consulta financeira demorou demais. Tente novamente.', retryable: true },
      },
    }));

    expect(document.getElementById('siages-suap-finance-panel')).toHaveTextContent(
      'A consulta financeira demorou demais. Tente novamente.',
    );
  });

  it('renderiza o caminho BPMN compacto e o link para o mapa completo', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: {
        source: 'siages', type: 'siages:suap-process-flow', version: 1,
        payload: {
          suapId: '321', mappings: [{ id: 'map-1', title: 'Liquidação e pagamento', code: 'PROC-FIN-001', version: '1.0' }],
          summary: {
            mappingId: 'map-1', mappingTitle: 'Liquidação e pagamento', mappingVersion: '1.0', fullPagePath: '/mapeamentos/map-1?suapId=321',
            confidence: 'medium', currentNodeId: 'step-2', nextNodeId: 'step-3', observedEvents: [], note: 'Acompanhamento assistido',
            steps: [
              { nodeId: 'step-1', code: '1', title: 'Conferir documentos', responsible: 'DIAD/CN', status: 'completed', evidence: 'Encaminhado por DIAD/CN' },
              { nodeId: 'step-2', code: '2', title: 'Registrar liquidação', responsible: 'COFINC/CN', status: 'current' },
              { nodeId: 'step-3', code: '3', title: 'Autorizar pagamento', responsible: 'Ordenador', status: 'next' },
            ],
          },
        },
      },
    }));

    const flow = document.querySelector('.suape-flow-card');
    expect(flow).toHaveTextContent('Liquidação e pagamento');
    expect(flow).toHaveTextContent('Etapa atual');
    expect(flow).toHaveTextContent('Registrar liquidação');
    expect(flow?.querySelector('.suape-flow-open')).toHaveAttribute('href', 'https://www.siages.com.br/mapeamentos/map-1?suapId=321');
  });
  it('mantem o snapshot ao navegar do processo para um documento relacionado', async () => {
    const firstApi = loadProcessScript();
    await firstApi.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const firstFrame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: firstFrame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', beneficiario: 'Fornecedor Alfa', dadosCompletos: {} },
      } },
    }));
    firstApi.renderFinanceSummary(financeSummary());
    expect(window.sessionStorage.getItem('siages-process-state:321')).toBeTruthy();

    document.body.innerHTML = '<main><p>Documento relacionado</p></main>';
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: 'https://suap.ifrn.edu.br/processo_eletronico/processo/321/',
    });
    window.history.replaceState(null, '', '/documento_eletronico/visualizar_documento/1129003/');
    delete (window as typeof window & Record<string, unknown>).__siagesSuapProcessDocument;

    const secondApi = loadProcessScript();
    await secondApi.installToolkit();

    expect(secondApi.getProcessId()).toBe('321');
    expect(document.querySelector('[data-panel="summary"]')).toHaveTextContent('Fornecedor Alfa');
    expect(document.querySelector('[data-panel="summary"]')).not.toHaveTextContent('Preparando a consulta do processo');
    expect(document.getElementById('siages-suap-finance-panel')).toHaveTextContent('00040/2026');
  });

  it('mantem as retenções quando o processo tem uma única nota', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', dadosCompletos: { notas_fiscais: [{ numero: 'DANFE 2350', data_emissao: '2026-01-10', valor: '100,00' }], empenhos: ['2026NE000001'], retencoes_tributarias: { optante_simples_nacional: true, iss: '25,00' } } },
      } },
    }));

    const summary = document.querySelector('[data-panel="summary"]');
    expect(summary).toHaveTextContent('Retenções e empenhos');
    expect(summary).toHaveTextContent('Regime');
    expect(summary).toHaveTextContent('ISS');
    expect(summary).toHaveTextContent('25,00');
    expect(summary).toHaveTextContent('2026NE000001');
  });

  it('normaliza empenhos, remove duplicados e nunca renderiza objetos brutos', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', dadosCompletos: { empenhos: [
          { numero: '2026NE000060' }, '158366264352026NE000060', { empenho: '158366264352025NE000297' }, '47NE2024', { invalido: true },
        ] } },
      } },
    }));

    const values = Array.from(document.querySelectorAll('[data-panel="summary"] .suape-mono'))
      .map((element) => element.textContent)
      .filter((value): value is string => Boolean(value?.match(/^20\d{2}NE\d{6}/)));
    expect(values).toEqual(['2026NE000060', '2025NE000297', '2026NE000060, 2025NE000297']);
    expect(document.querySelector('[data-panel="summary"]')).not.toHaveTextContent('[object Object]');
    expect(document.querySelector('[data-panel="summary"]')).not.toHaveTextContent('47NE2024');
  });
  it('preserva o resumo financeiro com empenhos e liquidacoes sem pagamento', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    api.renderFinanceSummary(financeSummary());
    api.selectTab('finance');

    const finance = document.getElementById('siages-suap-finance-panel');
    expect(finance).toHaveTextContent('Fornecedor Alfa');
    expect(finance).toHaveTextContent('00040/2026');
    expect(finance).toHaveTextContent('Empenhado');
    expect(finance).not.toHaveTextContent(/SIAGES - Empenhos do benefici?rio/i);
    expect(finance?.querySelector('.suape-liquidations')?.style.display).toBe('none');
    const commitmentToggle = finance?.querySelector('button[aria-expanded="false"]') as HTMLButtonElement;
    expect(commitmentToggle).toHaveTextContent('2026NE000001');
    commitmentToggle.click();
    expect(commitmentToggle.getAttribute('aria-expanded')).toBe('true');
    expect(finance?.querySelector('.suape-liquidations')?.style.display).toBe('grid');
    expect(finance).toHaveTextContent('NF 123');
    expect(finance).toHaveTextContent('NF 124');
    expect(finance?.textContent).not.toMatch(/pago|pagamento/i);
  });

  it('lista no financeiro somente os empenhos com saldo', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    const summary = financeSummary();
    summary.empenhos.push(
      { numero: '2024NE000320', empenhado: 150231.99, saldo: 0, liquidacoes: [] },
      { numero: '2024NE000321', empenhado: 79999.84, saldo: 0, liquidacoes: [] },
    );
    api.renderFinanceSummary(summary);
    api.selectTab('finance');

    const finance = document.getElementById('siages-suap-finance-panel');
    expect(finance?.querySelectorAll('article')).toHaveLength(1);
    // Os cards de totais (Empenhado / Saldo) nao sao exibidos no topo da aba.
    expect(finance?.querySelector('section.suape-section')?.children).toHaveLength(2);
    expect(finance).toHaveTextContent('2026NE000001');
    // O saldo fica na linha do empenho, sem a palavra "Saldo" e sem repetir na linha do empenhado.
    expect(finance?.querySelector('article button')?.textContent?.replace(/\s/g, ' ')).toBe('2026NE000001R$ 700,00');
    expect(finance?.querySelector('article')).not.toHaveTextContent(/saldo/i);
    expect(finance).not.toHaveTextContent('2024NE000320');
    expect(finance).not.toHaveTextContent('2024NE000321');
  });

  it('mantem o gerador em modal e nao duplica a abertura', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    api.openModal();
    api.openModal();
    expect(document.querySelectorAll('#siages-suap-dispatch-modal')).toHaveLength(1);
    expect(document.getElementById('siages-suap-dispatch-frame')).toBeTruthy();
    expect(document.querySelector('#siages-suap-dispatch-modal button')).toBeNull();
    api.closeModal();
    expect(document.getElementById('siages-suap-dispatch-modal')).toBeNull();
  });

  it('envia a sessao da extensao sem refresh token ao abrir o modal Gerar documento', async () => {
    localValues['siages-extension-session'] = {
      accessToken: 'jwt-modal-123',
      refreshToken: 'segredo-refresh-nao-enviar',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      campusUasg: '158370',
    };
    const api = loadProcessScript();
    await api.installToolkit();
    api.openModal();

    const frame = document.getElementById('siages-suap-dispatch-frame') as HTMLIFrameElement;
    const framePost = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-dispatch-ready', version: 1 },
    }));

    await waitFor(() => expect(framePost).toHaveBeenCalled());
    const [message, targetOrigin] = framePost.mock.calls[0] as [{ type: string; payload: { suapId: string; extensionSession?: Record<string, unknown> } }, string];
    expect(targetOrigin).toBe('https://www.siages.com.br');
    expect(message.type).toBe('siages:suap-process-context');
    expect(message.payload.suapId).toBe('321');
    expect(message.payload.extensionSession).toEqual({
      accessToken: 'jwt-modal-123',
      expiresAt: expect.any(Number),
      campusUasg: '158370',
    });
    expect(message.payload.extensionSession).not.toHaveProperty('refreshToken');
    api.closeModal();
  });

  it('abre o modal Gerar documento compacto com o tema do SUAP e redimensiona sob demanda', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    api.openModal();

    const overlay = document.getElementById('siages-suap-dispatch-modal') as HTMLElement;
    const panel = overlay.firstElementChild as HTMLElement;
    const frame = document.getElementById('siages-suap-dispatch-frame') as HTMLIFrameElement;

    expect(panel.dataset.modalSize).toBe('compact');
    expect(panel.style.width).toBe('700px');
    expect(panel.style.maxWidth).toBe('94vw');
    expect(panel.style.height).toBe('400px');
    expect(panel.style.maxHeight).toBe('88vh');
    expect(panel.dataset.theme).toMatch(/^(light|dark|high-contrast)$/);
    expect(frame.src).toContain('/suap-extensao/despacho?theme=');

    const framePost = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-dispatch-ready', version: 1 },
    }));
    await waitFor(() => expect(framePost).toHaveBeenCalled());
    const [ctxMsg] = framePost.mock.calls[0] as [{ payload: { suapTheme?: { mode?: string } } }];
    expect(ctxMsg.payload.suapTheme?.mode).toBe(panel.dataset.theme);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-dispatch-resize', version: 1, payload: { size: 'full' } },
    }));
    expect(panel.dataset.modalSize).toBe('full');
    expect(panel.style.width).toBe('1240px');
    expect(panel.style.height).toBe('920px');

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-dispatch-resize', version: 1, payload: { size: 'compact', height: 428 } },
    }));
    expect(panel.dataset.modalSize).toBe('compact');
    expect(panel.style.width).toBe('700px');
    expect(panel.style.height).toBe('430px');
    api.closeModal();
  });

  it('salva edicao de modelo padrao e cria/exclui modelo personalizado enviados pelo iframe', async () => {
    const api = loadProcessScript({ withPreferences: true });
    await api.installToolkit();
    api.openModal();

    const frame = document.getElementById('siages-suap-dispatch-frame') as HTMLIFrameElement;
    const framePost = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-dispatch-model-save',
        version: 1,
        payload: {
          requestId: 'req-1',
          action: 'save-builtin',
          finalidade: 'servico',
          template: {
            destinatario: 'À DIAD do Campus {campus}',
            assunto: 'Liquidação personalizada',
            texto: 'Autorizo o serviço {objeto} de {favorecido}.',
          },
        },
      },
    }));

    await waitFor(() => expect(framePost).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'siages:suap-dispatch-model-result',
        payload: expect.objectContaining({ requestId: 'req-1', ok: true }),
      }),
      'https://www.siages.com.br',
    ));

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-dispatch-model-save',
        version: 1,
        payload: {
          requestId: 'req-2',
          action: 'save-custom',
          model: {
            nome: 'Despacho de diárias',
            destinatario: 'À COFINC',
            assunto: 'Diárias',
            texto: 'Autorizo diárias para {favorecido}.',
          },
        },
      },
    }));

    await waitFor(() => expect(framePost).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'siages:suap-dispatch-model-result',
        payload: expect.objectContaining({
          requestId: 'req-2',
          ok: true,
          savedModel: expect.objectContaining({ nome: 'Despacho de diárias' }),
        }),
      }),
      'https://www.siages.com.br',
    ));

    const savedId = (framePost.mock.calls.find(([m]) => (m as { payload?: { requestId?: string } })?.payload?.requestId === 'req-2')?.[0] as { payload: { savedModel: { id: string } } }).payload.savedModel.id;
    expect(Array.isArray(syncValues['siages-despacho-custom-models'])).toBe(true);
    expect((syncValues['siages-despacho-custom-models'] as Array<{ id: string }>)[0].id).toBe(savedId);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-dispatch-model-save',
        version: 1,
        payload: { requestId: 'req-3', action: 'delete-custom', id: savedId },
      },
    }));

    await waitFor(() => expect(framePost).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'siages:suap-dispatch-model-result',
        payload: expect.objectContaining({ requestId: 'req-3', ok: true, customModels: [] }),
      }),
      'https://www.siages.com.br',
    ));
    api.closeModal();
  });

  it('nao injeta o toolkit fora de uma rota de processo', async () => {
    window.history.replaceState(null, '', '/plan_estrategico/plano_concluido/8/');
    const api = loadProcessScript();
    await api.installToolkit();
    expect(api.getProcessId()).toBeNull();
    expect(document.getElementById('siages-suap-toolkit')).toBeNull();
  });

  it('normaliza chaves de atalhos', () => {
    const api = loadProcessScript();
    expect(api.normalizeSnippetKey(' CN ')).toBe('/cn');
    expect(api.normalizeSnippetKey('/Lei 14133')).toBe('/lei14133');
  });

  it('isola o formulario de login dos estilos globais do SUAP', async () => {
    delete localValues['siages-extension-session'];
    const toolkitStyle = document.createElement('style');
    toolkitStyle.textContent = readFileSync(extensionFixturePath('process-toolkit.css'), 'utf8');
    document.head.appendChild(toolkitStyle);
    const hostileStyle = document.createElement('style');
    hostileStyle.textContent = '#timeline form label { float:left; position:absolute; width:50%; opacity:.05; grid-area:label } #timeline form input { position:absolute; width:20%; opacity:.05; grid-area:input } #timeline form button { float:left; width:49% }';
    document.head.appendChild(hostileStyle);
    const api = loadProcessScript();
    await api.installToolkit();

    const form = document.querySelector('.suape-auth-form') as HTMLFormElement;
    const label = form.querySelector('label') as HTMLLabelElement;
    const input = form.elements.namedItem('email') as HTMLInputElement;
    const button = form.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(form).toBeTruthy();
    expect(getComputedStyle(label).position).toBe('static');
    expect(getComputedStyle(label).float).toBe('none');
    expect(getComputedStyle(label).gridArea).toBe('auto');
    expect(getComputedStyle(input).position).toBe('static');
    expect(getComputedStyle(input).opacity).toBe('1');
    expect(getComputedStyle(input).gridArea).toBe('auto');
    expect(getComputedStyle(button).float).toBe('none');
    hostileStyle.remove();
    toolkitStyle.remove();
  });

  it('autentica pelo card de login, persiste a sessao e oculta o card apos conectar', async () => {
    delete localValues['siages-extension-session'];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ access_token: 'novo-access', refresh_token: 'novo-refresh', expires_in: 3600 }),
    }));
    const api = loadProcessScript();
    await api.installToolkit();

    const form = document.querySelector('.suape-auth-form') as HTMLFormElement;
    expect(form).toBeTruthy();
    (form.elements.namedItem('email') as HTMLInputElement).value = 'usuario@ifrn.edu.br';
    (form.elements.namedItem('password') as HTMLInputElement).value = 'senha-segura';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    await waitFor(() => expect(localValues['siages-extension-session']).toMatchObject({
      accessToken: 'novo-access', refreshToken: 'novo-refresh',
    }));
    await waitFor(() => expect(document.querySelector('[data-login-card]')).toBeNull());
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/auth/v1/token?grant_type=password'), expect.objectContaining({ method: 'POST' }));
  });

  it('traduz 401 do Supabase em erro de credencial e nao cria sessao', async () => {
    delete localValues['siages-extension-session'];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: vi.fn().mockResolvedValue({ error: 'invalid_grant' }),
    }));
    const api = loadProcessScript();
    await api.installToolkit();
    api.selectTab('settings');

    const form = document.querySelector('.suape-auth-form') as HTMLFormElement;
    (form.querySelector('input[name="email"]') as HTMLInputElement).value = 'usuario@ifrn.edu.br';
    (form.querySelector('input[name="password"]') as HTMLInputElement).value = 'senha-segura';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    await waitFor(() => expect(form.querySelector('[data-auth-message]')).toHaveTextContent('E-mail ou senha do SIAGES inválidos'));
    expect(localValues['siages-extension-session']).toBeUndefined();
  });

  it('traduz 400 invalid_grant do Supabase em erro de credencial', async () => {
    delete localValues['siages-extension-session'];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: vi.fn().mockResolvedValue({ error: 'invalid_grant', error_description: 'Invalid login credentials' }),
    }));
    const api = loadProcessScript();
    await api.installToolkit();
    api.selectTab('settings');

    const form = document.querySelector('.suape-auth-form') as HTMLFormElement;
    (form.querySelector('input[name="email"]') as HTMLInputElement).value = 'usuario@ifrn.edu.br';
    (form.querySelector('input[name="password"]') as HTMLInputElement).value = 'senha-segura';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    await waitFor(() => expect(form.querySelector('[data-auth-message]')).toHaveTextContent('E-mail ou senha do SIAGES inválidos'));
    expect(localValues['siages-extension-session']).toBeUndefined();
  });

  it('orienta recarregar a pagina quando o contexto da extensao foi invalidado', async () => {
    delete localValues['siages-extension-session'];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ access_token: 'novo-access', refresh_token: 'novo-refresh', expires_in: 3600 }),
    }));
    const api = loadProcessScript();
    await api.installToolkit();
    api.selectTab('settings');

    const chromeApi = (window as typeof window & { chrome?: any }).chrome;
    chromeApi.storage.local.set = vi.fn(() => { throw new Error('Extension context invalidated.'); });
    const form = document.querySelector('.suape-auth-form') as HTMLFormElement;
    (form.elements.namedItem('email') as HTMLInputElement).value = 'usuario@ifrn.edu.br';
    (form.elements.namedItem('password') as HTMLInputElement).value = 'senha-segura';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    await waitFor(() => expect(form.querySelector('[data-auth-message]')).toHaveTextContent('A extensão foi atualizada. Recarregue a página do SUAP e tente novamente.'));
    expect(localValues['siages-extension-session']).toBeUndefined();
  });
  it('explica que matricula do SUAP nao substitui o e-mail do SIAGES', async () => {
    delete localValues['siages-extension-session'];
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const api = loadProcessScript();
    await api.installToolkit();
    api.selectTab('settings');

    const form = document.querySelector('.suape-auth-form') as HTMLFormElement;
    (form.elements.namedItem('email') as HTMLInputElement).value = '1234567';
    (form.elements.namedItem('password') as HTMLInputElement).value = 'senha';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(form.querySelector('[data-auth-message]')).toHaveTextContent('A matrícula do SUAP não autentica neste campo.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('oculta o card de login quando autenticado e volta a exibi-lo se a sessao for encerrada', async () => {
    const fakeToken = 'header.' + btoa(JSON.stringify({ email: 'gestor@siages.gov.br' })) + '.sig';
    localValues['siages-extension-session'] = {
      accessToken: fakeToken,
      refreshToken: 'refresh-token',
      expiresAt: Date.now() / 1000 + 3600,
    };
    const api = loadProcessScript();
    await api.installToolkit();

    expect(document.querySelector('[data-login-card]')).toBeNull();

    delete localValues['siages-extension-session'];
    const chromeApi = (window as typeof window & { chrome?: { storage: { onChanged: { addListener: ReturnType<typeof vi.fn> } } } }).chrome!;
    const listeners = chromeApi.storage.onChanged.addListener.mock.calls.map(([listener]) => listener as (changes: object, area: string) => void);
    listeners.forEach((listener) => listener({ 'siages-extension-session': { newValue: null } }, 'local'));

    await waitFor(() => expect(document.querySelector('[data-login-card]')).toBeTruthy());
    expect(document.querySelector('.suape-auth-form input[name="email"]')).toBeTruthy();
  });

  it('aplica margem e borda no titulo estatico do card de login', async () => {
    delete localValues['siages-extension-session'];
    const toolkitStyle = document.createElement('style');
    toolkitStyle.textContent = readFileSync(extensionFixturePath('process-toolkit.css'), 'utf8');
    document.head.appendChild(toolkitStyle);

    const api = loadProcessScript();
    await api.installToolkit();

    const sectionTitle = document.querySelector('#siages-suap-toolkit [data-login-card] > .suape-section-title') as HTMLElement;
    expect(sectionTitle).toHaveTextContent('Acesso ao SIAGES');

    const titleComputed = getComputedStyle(sectionTitle);
    expect(titleComputed.display).toBe('block');
    expect(titleComputed.paddingTop).toBe('10px');
    expect(titleComputed.paddingLeft).toBe('12px');
    expect(titleComputed.paddingBottom).toBe('9px');
    expect(toolkitStyle.textContent).toContain('border-bottom: 1px solid var(--suape-border) !important;');

    toolkitStyle.remove();
  });

  it('permite colapsar e expandir secoes e caminho do processo persistindo o estado', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: { suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success', beneficiario: 'Fornecedor Alfa', cpfCnpj: '12345678000190', assunto: 'Servico', dadosCompletos: {} },
      } },
    }));

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-flow', version: 1, payload: {
        summary: {
          mappingId: 'bolsas', mappingTitle: 'Bolsas', mappingVersion: '1.0', fullPagePath: '/processos/bolsas',
          steps: [{ code: '01', title: 'Solicitacao', responsible: 'Setor', status: 'completed' }],
        },
      } },
    }));

    const summaryPanel = document.querySelector('[data-panel="summary"]')!;
    const processSectionHeader = summaryPanel.querySelector('.suape-section-header') as HTMLButtonElement;
    expect(processSectionHeader).toBeTruthy();
    expect(processSectionHeader.getAttribute('aria-expanded')).toBe('true');

    const processSectionBody = summaryPanel.querySelector('.suape-section-body') as HTMLDivElement;
    expect(processSectionBody.style.display).not.toBe('none');

    // Click to collapse
    processSectionHeader.click();
    expect(processSectionHeader.getAttribute('aria-expanded')).toBe('false');
    expect(processSectionBody.style.display).toBe('none');
    expect(localValues['siages-toolkit-sections-collapsed']).toContain('suape-sec-beneficiario');

    // Flow section toggle
    const flowToggle = summaryPanel.querySelector('.suape-flow-toggle') as HTMLButtonElement;
    expect(flowToggle).toBeTruthy();
    expect(flowToggle.getAttribute('aria-expanded')).toBe('true');

    const flowBody = summaryPanel.querySelector('.suape-flow-body') as HTMLDivElement;
    expect(flowBody.style.display).not.toBe('none');

    flowToggle.click();
    expect(flowToggle.getAttribute('aria-expanded')).toBe('false');
    expect(flowBody.style.display).toBe('none');
    expect(localValues['siages-toolkit-sections-collapsed']).toContain('suape-sec-caminho-do-processo');
  });

  it('permite ao usuário clicar em uma etapa para torná-la a etapa atual e persistir a seleção', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-flow', version: 1, payload: {
        summary: {
          mappingId: 'bolsas', mappingTitle: 'Bolsas', mappingVersion: '1.0', fullPagePath: '/processos/bolsas',
          currentNodeId: 'step-1',
          steps: [
            { nodeId: 'step-1', code: '01', title: 'Solicitacao', responsible: 'Setor A', status: 'current' },
            { nodeId: 'step-2', code: '02', title: 'Analise', responsible: 'Setor B', status: 'next' },
            { nodeId: 'step-3', code: '03', title: 'Pagamento', responsible: 'Setor C', status: 'pending' },
          ],
        },
      } },
    }));

    const summaryPanel = document.querySelector('[data-panel="summary"]')!;
    const steps = summaryPanel.querySelectorAll('.suape-flow-step');
    expect(steps).toHaveLength(3);

    // Click step 3 to make it current
    const step3 = summaryPanel.querySelector('[data-node-id="step-3"]') as HTMLElement;
    expect(step3).toBeTruthy();
    step3.click();

    expect(localValues['siages-process-step:321:bolsas']).toBe('step-3');
    // Não deve exibir barra ou aviso de etapa manual
    expect(summaryPanel.querySelector('.suape-flow-manual-bar')).toBeNull();
    expect(summaryPanel.querySelector('.suape-flow-note')).toBeNull();

    // Step 1 and 2 are now completed, step 3 is current
    expect(summaryPanel.querySelector('[data-node-id="step-1"]')?.className).toContain('suape-flow-step-completed');
    expect(summaryPanel.querySelector('[data-node-id="step-2"]')?.className).toContain('suape-flow-step-completed');
    expect(summaryPanel.querySelector('[data-node-id="step-3"]')?.className).toContain('suape-flow-step-current');

    // Clicar novamente na mesma etapa atual desativa a seleção manual e restaura automático
    step3.click();
    await waitFor(() => expect(localValues['siages-process-step:321:bolsas']).toBeUndefined());
  });

  it('exibe botão de check discreto na etapa atual e dispara a automação avançando a etapa', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-flow', version: 1, payload: {
        summary: {
          mappingId: 'bolsas', mappingTitle: 'Bolsas', mappingVersion: '1.0', fullPagePath: '/processos/bolsas',
          currentNodeId: 'step-1',
          steps: [
            {
              nodeId: 'step-1',
              code: '01',
              title: 'Solicitacao',
              responsible: 'Setor A',
              status: 'current',
              automation: {
                enabled: true,
                title: 'Concluir solicitação e avançar',
                action: 'advance_step',
                autoAdvanceStep: true,
                feedbackMessage: 'Solicitação concluída!',
              },
            },
            {
              nodeId: 'step-2',
              code: '02',
              title: 'Analise',
              responsible: 'Setor B',
              status: 'next',
            },
            {
              nodeId: 'step-3',
              code: '03',
              title: 'Pagamento',
              responsible: 'Setor C',
              status: 'pending',
            },
          ],
        },
      } },
    }));

    const summaryPanel = document.querySelector('[data-panel="summary"]')!;
    const currentStep = summaryPanel.querySelector('[data-node-id="step-1"]') as HTMLElement;
    expect(currentStep).toBeTruthy();

    // Botão de check discreto deve estar presente apenas na etapa atual
    const checkBtn = currentStep.querySelector('.suape-flow-step-check') as HTMLButtonElement;
    expect(checkBtn).toBeTruthy();
    expect(checkBtn.getAttribute('title')).toBe('Concluir solicitação e avançar');

    const nextStep = summaryPanel.querySelector('[data-node-id="step-2"]') as HTMLElement;
    expect(nextStep.querySelector('.suape-flow-step-check')).toBeNull();

    // Clicar no botão de check dispara a automação e avança para a próxima etapa (step-2)
    checkBtn.click();

    await waitFor(() => {
      expect(localValues['siages-process-step:321:bolsas']).toBe('step-2');
    });

    // Step 1 agora está concluído e step 2 tornou-se o atual
    expect(summaryPanel.querySelector('[data-node-id="step-1"]')?.className).toContain('suape-flow-step-completed');
    expect(summaryPanel.querySelector('[data-node-id="step-2"]')?.className).toContain('suape-flow-step-current');

    // Toast de feedback é exibido
    const root = document.getElementById('siages-suap-toolkit')!;
    const toast = root.querySelector('.suape-automation-toast');
    expect(toast).toBeTruthy();
    expect(toast?.textContent).toBe('Solicitação concluída!');
  });

  it('dispara a automação suap_upload_document pelo botão de check discreto e abre a tela de upload preenchendo os dados', async () => {
    let navigatedUrl = '';
    let navigatedPayload: any = null;
    (window as any).__siagesSuapUploadTestNavigate = (url: string, payload: any) => {
      navigatedUrl = url;
      navigatedPayload = payload;
    };

    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-flow', version: 1, payload: {
        summary: {
          mappingId: 'bolsas', mappingTitle: 'Bolsas', mappingVersion: '1.0', fullPagePath: '/processos/bolsas',
          observedEvents: [], steps: [
            {
              nodeId: 'step-upload',
              code: '04',
              title: 'Registrar a liquidação',
              responsible: 'COFINC',
              status: 'current',
              automation: {
                enabled: true,
                title: 'Fazer upload da liquidação no SUAP',
                action: 'suap_upload_document',
                tipoConferencia: 'Cópia Simples',
                tipoDocumento: 'Liquidação',
                assunto: 'Liquidação de Bolsa',
                autoAdvanceStep: true,
                feedbackMessage: 'Upload aberto!',
              },
            },
            {
              nodeId: 'step-next',
              code: '05',
              title: 'Autorizar o pagamento',
              responsible: 'DG',
              status: 'next',
            },
          ],
        },
      } },
    }));

    await waitFor(() => {
      expect(document.querySelector('[data-node-id="step-upload"] .suape-flow-step-check')).toBeTruthy();
    });

    const checkBtn = document.querySelector('[data-node-id="step-upload"] .suape-flow-step-check') as HTMLButtonElement;
    checkBtn.click();

    await waitFor(() => {
      expect(navigatedUrl).toContain('/processo_eletronico/documento_upload/321/');
      expect(navigatedUrl).toContain('#siagesUpload=');
    });

    expect(navigatedPayload).toMatchObject({
      action: 'suap_upload_document',
      tipoConferencia: 'Cópia Simples',
      tipoDocumento: 'Liquidação',
      assunto: 'Liquidação de Bolsa',
    });

    const root = document.getElementById('siages-suap-toolkit')!;
    const toast = root.querySelector('.suape-automation-toast');
    expect(toast?.textContent).toBe('Upload aberto!');
  });
  it('remove o item Caixa e posiciona Caminho do processo como ultima secao do resumo', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-snapshot', version: 1, payload: {
        fallback: { suapId: '321', processNumber: '23035.000001.2026-11' },
        process: {
          suapId: '321', numProcesso: '23035.000001.2026-11', status: 'success',
          beneficiario: 'Fornecedor Alfa', caixa: 'DIAD',
          dadosCompletos: { val_nf: 'R$ 1.500,00' },
        },
      } },
    }));

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow,
      data: { source: 'siages', type: 'siages:suap-process-flow', version: 1, payload: {
        summary: {
          mappingId: 'map-1', mappingTitle: 'Liquidação e pagamento', mappingVersion: '1.0', fullPagePath: '/mapeamentos/map-1?suapId=321',
          steps: [{ nodeId: 'step-1', code: '1', title: 'Conferir documentos', responsible: 'DIAD/CN', status: 'current' }],
        },
      } },
    }));

    const summaryPanel = document.querySelector('[data-panel="summary"]')!;
    expect(summaryPanel).toBeTruthy();
    expect(summaryPanel).not.toHaveTextContent('Caixa');
    const processSection = summaryPanel.querySelector('.suape-section');
    expect(processSection).toBeTruthy();
    expect(processSection).not.toHaveTextContent('Caixa');
    expect(processSection).not.toHaveTextContent('DIAD');
    expect(summaryPanel).toHaveTextContent('Fornecedor Alfa');

    const sections = summaryPanel.querySelectorAll('section');
    expect(sections.length).toBeGreaterThan(1);
    const lastSection = sections[sections.length - 1];
    expect(lastSection.classList.contains('suape-flow-card')).toBe(true);
  });

  it('inicializa a extensao minimizada por padrao ao abrir pdfs digitalizados', async () => {
    localValues['siages-toolkit-collapsed'] = false;
    document.body.innerHTML = `
      <main>
        <div id="breadcrumbs">
          <a href="/processo_eletronico/processo/321/">Processo 23035.000001.2026-11</a>
        </div>
        <p>Visualizador de documento digitalizado</p>
      </main>
    `;
    window.history.replaceState(null, '', '/documento_eletronico/visualizar_documento_digitalizado/2693291/');
    delete (window as typeof window & Record<string, unknown>).__siagesSuapProcessDocument;

    const api = loadProcessScript();
    expect(api.isScannedDocumentPage?.()).toBe(true);
    expect(api.getProcessId()).toBe('321');

    await api.installToolkit();

    const root = document.getElementById('siages-suap-toolkit')!;
    expect(root).toBeTruthy();
    expect(root.dataset.collapsed).toBe('true');

    const collapseButton = root.querySelector('[data-action="collapse"]') as HTMLButtonElement;
    expect(collapseButton).toBeTruthy();
    expect(collapseButton.textContent).toBe('+');
    expect(collapseButton.getAttribute('aria-label')).toBe('Expandir painel');
    expect(collapseButton.getAttribute('title')).toBe('Expandir painel');

    // Ao clicar para expandir temporariamente na tela de pdf digitalizado, não altera a preferência global persistida
    collapseButton.click();
    expect(root.dataset.collapsed).toBe('false');
    expect(collapseButton.textContent).toBe('−');
    expect(collapseButton.getAttribute('aria-label')).toBe('Minimizar painel');
    expect(localValues['siages-toolkit-collapsed']).toBe(false);
  });

  it('inicializa recolhida com barra compacta na tela de finalizacao de processo sem empurrar o formulario', async () => {
    document.body.innerHTML = `
      <main>
        <div id="breadcrumbs">
          <a href="/processo_eletronico/processo/505215/">Processo 23035.003263.2026-16</a>
        </div>
        <h2>Finalizar Processo 23035.003263.2026-16</h2>
        <form><textarea name="justificativa">Solicitação atendida</textarea></form>
      </main>
    `;
    window.history.replaceState(null, '', '/processo_eletronico/processo/finalizar/505215/');
    delete (window as typeof window & Record<string, unknown>).__siagesSuapProcessDocument;

    const api = loadProcessScript();
    expect(api.getProcessId()).toBe('505215');

    await api.installToolkit();

    const root = document.getElementById('siages-suap-toolkit')!;
    expect(root).toBeTruthy();
    expect(root.dataset.scanned).toBe('true');
    expect(root.dataset.collapsed).toBe('true');

    const collapseButton = root.querySelector('[data-action="collapse"]') as HTMLButtonElement;
    expect(collapseButton).toBeTruthy();
    expect(collapseButton.textContent).toBe('+');

    collapseButton.click();
    expect(root.dataset.collapsed).toBe('false');
    expect(localValues['siages-toolkit-collapsed']).toBe(false);
  });

  it('renderiza o botao Gerar documento no topo do painel sem aba de IA', async () => {
    document.body.innerHTML = `
      <main>
        <div id="breadcrumbs">
          <a href="/processo_eletronico/processo/321/">Processo 23035.000001.2026-11</a>
        </div>
      </main>
    `;
    window.history.replaceState(null, '', '/processo_eletronico/processo/321/');
    delete (window as typeof window & Record<string, unknown>).__siagesSuapProcessDocument;

    const api = loadProcessScript();
    await api.installToolkit();

    const topActions = document.querySelector('#siages-suap-toolkit .suape-top-actions')!;
    expect(topActions).toBeTruthy();
    expect(document.querySelector('[data-panel="ai"]')).toBeNull();
    expect(topActions).not.toHaveTextContent('Gerador de documentos com IA');
    expect(topActions).not.toHaveTextContent('Abra o gerador completo para revisar');

    const button = topActions.querySelector('button[data-action="generate-document"]') as HTMLButtonElement;
    expect(button).toBeTruthy();
    expect(button.textContent).toBe('Gerar documento');
    expect(button.className).toContain('suape-button');
    expect(button.className).toContain('suape-full');

    button.click();
    expect(document.getElementById('siages-suap-dispatch-modal')).toBeTruthy();
  });

  describe('leitura automatica so em processo de pagamento', () => {
    const FRAME = 'siages-suap-finance-frame';
    const DECISION = 'siages-process-decision:777';
    const page = (tipo: string, assunto: string, documentos = '') => `<main><aside id="timeline"><div>Recebido por COFINC/CN</div></aside>
      <p>Processo 23035.000777.2026-11</p>
      <div class="list-item"><dt>Tipo</dt><dd>${tipo}</dd></div><div class="list-item"><dt>Assunto</dt><dd>${assunto}</dd></div>
      <section id="documentos">${documentos}</section></main>`;
    const doc = (id: number, type: string, title: string, subject = '') => `<div class="primary-info"><a href="https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/${id}/"><strong>${type}:</strong> ${title}</a><div>${subject}</div></div>`;
    const statusMessages = () => {
      const { runtime } = (window as unknown as { chrome: { runtime: { sendMessage: ReturnType<typeof vi.fn> } } }).chrome;
      return runtime.sendMessage.mock.calls.map(([message]) => message).filter((message) => message.type === 'process-status');
    };
    const redoButton = () => document.querySelector<HTMLButtonElement>('#siages-suap-toolkit [data-action="redo-extraction"]')!;
    const sentContext = () => {
      const frame = document.getElementById(FRAME) as HTMLIFrameElement;
      const post = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);
      frame.dispatchEvent(new Event('load'));
      return (post.mock.calls[0][0] as unknown as { payload: Record<string, unknown> }).payload;
    };

    beforeEach(() => { window.history.replaceState(null, '', '/processo_eletronico/processo/777/'); });
    afterEach(() => { delete localValues[DECISION]; });

    it('nao le licitacao, mantem Gerar documento e libera a fila da sincronizacao', async () => {
      document.body.innerHTML = page('Licitação: Pregão Eletrônico', 'Aquisição e fornecimento de material de expediente');
      const api = loadProcessScript({ withClassifier: true });
      await api.installToolkit();
      await waitFor(() => expect(localValues[DECISION]).toMatchObject({ skipped: true, kind: 'outros' }));
      await waitFor(() => expect(statusMessages()).toHaveLength(1));

      expect(document.getElementById(FRAME)).toBeNull();
      const root = document.getElementById('siages-suap-toolkit')!;
      expect(root.querySelector('[data-action="generate-document"]')).toHaveTextContent('Gerar documento');
      expect(root).not.toHaveTextContent('Caminho do processo');
      expect(root.querySelector('.suape-status')).toBeNull();
      expect(statusMessages()).toEqual([expect.objectContaining({ payload: expect.objectContaining({ suapId: '777', status: 'ready' }) })]);
      api.openModal();
      expect(document.getElementById('siages-suap-dispatch-modal')).toBeTruthy();
      api.closeModal();
    });

    it('Refazer extracao le o processo ignorado e a escolha vale nas proximas aberturas', async () => {
      document.body.innerHTML = page('Licitação: Dispensa', 'Aquisição de material');
      await loadProcessScript({ withClassifier: true }).installToolkit();
      await waitFor(() => expect(localValues[DECISION]).toMatchObject({ skipped: true }));
      await waitFor(() => expect(statusMessages()).toHaveLength(1));
      expect(redoButton()).toHaveTextContent('Refazer extração');
      expect(redoButton().disabled).toBe(false);
      redoButton().click();
      expect(redoButton().disabled).toBe(true);
      await waitFor(() => expect(document.getElementById(FRAME)).toBeTruthy());
      expect(sentContext()).toMatchObject({ suapId: '777', refazerExtracao: true });
      expect(localValues[DECISION]).toMatchObject({ manual: true });

      window.sessionStorage.clear();
      document.body.innerHTML = page('Licitação: Dispensa', 'Aquisição de material');
      await loadProcessScript({ withClassifier: true }).installToolkit();
      await waitFor(() => expect(document.getElementById(FRAME)).toBeTruthy());
      expect(sentContext()).not.toHaveProperty('refazerExtracao');
    });

    it('le pagamento sozinho e permite refazer depois de pronto, sem pedir duas vezes', async () => {
      document.body.innerHTML = page('Administração: Pagamento', 'Pagamento da NF 10');
      await loadProcessScript({ withClassifier: true }).installToolkit();
      await waitFor(() => expect(document.getElementById(FRAME)).toBeTruthy());
      expect(redoButton().disabled).toBe(true);
      const first = document.getElementById(FRAME) as HTMLIFrameElement;
      window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.siages.com.br', source: first.contentWindow, data: { source: 'siages', type: 'siages:suap-process-sync-status', version: 1, payload: { stage: 'ready', message: '' } } }));
      redoButton().click(); redoButton().click();
      await waitFor(() => { const frame = document.getElementById(FRAME); expect(frame).toBeTruthy(); expect(frame).not.toBe(first); });
      expect(document.querySelectorAll(`#${FRAME}`)).toHaveLength(1);
      expect(sentContext()).toMatchObject({ refazerExtracao: true });
    });

    it('empenho espera e passa a ser lido quando a nota fiscal entra na pagina', async () => {
      document.body.innerHTML = page('Contabilidade: autorização de empenho', 'Empenho para pagamento de bolsas', doc(1, 'Despacho', 'Despacho 1/2026'));
      await loadProcessScript({ withClassifier: true }).installToolkit();
      await waitFor(() => expect(localValues[DECISION]).toMatchObject({ skipped: true, kind: 'empenho' }));
      expect(document.getElementById(FRAME)).toBeNull();
      document.getElementById('documentos')!.insertAdjacentHTML('beforeend', doc(2, 'Nota Fiscal', 'NF 123'));
      await waitFor(() => expect(document.getElementById(FRAME)).toBeTruthy());
      expect(localValues[DECISION]).toBeUndefined();
    });

    it('usa o assunto do cartao do documento, porque o link do despacho so traz o numero', async () => {
      document.body.innerHTML = page('Contabilidade: autorização de empenho', 'Empenho estimativo', doc(1, 'Ofício', 'Ofício 3/2026', 'Solicita empenho') + doc(2, 'Despacho', 'Despacho 9/2026', 'Despacho de liquidação'));
      await loadProcessScript({ withClassifier: true }).installToolkit();
      await waitFor(() => expect(document.getElementById(FRAME)).toBeTruthy());
    });

    it('na pagina de um documento respeita o que foi decidido no processo', async () => {
      localValues[DECISION] = { skipped: true, kind: 'outros', at: Date.now() };
      document.body.innerHTML = '<main><a href="/processo_eletronico/processo/777/">Processo 23035.000777.2026-11</a><p>Assunto: Pagamento de nota fiscal</p></main>';
      window.history.replaceState(null, '', '/documento_eletronico/visualizar_documento/55/');
      await loadProcessScript({ withClassifier: true }).installToolkit();
      await waitFor(() => expect(statusMessages()).toHaveLength(1));
      expect(document.getElementById(FRAME)).toBeNull();
    });
  });

  describe('lista de credores automatica', () => {
    const bolsaPage = `<main><aside id="timeline"><div>Recebido por COFINC/CN</div></aside><p>Processo 23035.003293.2026-22</p>
      <div class="list-item"><dt>Tipo</dt><dd>Ensino: Pagamento de Bolsa</dd></div>
      <div class="list-item"><dt>Assunto</dt><dd>Bolsa TAL 2026 - Outubro.</dd></div>
      <div class="primary-info"><a href="https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/1169322/"><strong>Despacho:</strong> Despacho 526/2026 - DIAD/DG/CN/RE/IFRN</a>
        <a href="https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/1169322/?original=sim">Visualizar Documento Original</a></div>
      <div class="primary-info"><a href="https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/1168328/"><strong>Ofício:</strong> Ofício Nº 156/2026 - DIAC/DG/CN/RE/IFRN</a></div>
      <div class="primary-info"><a href="https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento_digitalizado/2000001/"><strong>Planilha:</strong> Relação de bolsistas</a></div>
    </main>`;

    type LcApi = ExtensionApi & {
      htmlToBlockText: (html: string) => string;
      collectLcDocumentSources: () => Array<{ documentId: string; title: string; type: string; kind: string }>;
    };

    function frameMessage(frame: HTMLIFrameElement, type: string, payload: unknown) {
      window.dispatchEvent(new MessageEvent('message', {
        origin: 'https://www.siages.com.br', source: frame.contentWindow,
        data: { source: 'siages', type, version: 1, payload },
      }));
    }

    beforeEach(() => {
      document.body.innerHTML = bolsaPage;
      window.history.replaceState(null, '', '/processo_eletronico/processo/505643/');
    });

    it('envia Tipo e Assunto dos dados gerais (dt/dd) no contexto', () => {
      const api = loadProcessScript();
      expect(api.buildContext()).toMatchObject({ payload: { suapId: '505643', assunto: 'Bolsa TAL 2026 - Outubro.', tipoProcesso: 'Ensino: Pagamento de Bolsa' } });
    });

    it('converte o HTML do documento em texto com uma linha por bloco, sem estilos nem scripts', () => {
      const api = loadProcessScript() as LcApi;
      const text = api.htmlToBlockText('<style>p{color:red}</style><script>alert(1)</script><p>ALUNA FICTICIA (20241031120001)</p><table><tr><td>CPF</td><td>529.982.247-25</td></tr></table><div>Banco<br>Banco do Brasil S.A</div>');
      expect(text).toBe('ALUNA FICTICIA (20241031120001)\n\nCPF\t529.982.247-25\n\nBanco\nBanco do Brasil S.A');
    });

    it('lista os documentos do processo uma vez cada, priorizando oficio e relacao', () => {
      const api = loadProcessScript() as LcApi;
      expect(api.collectLcDocumentSources().map(({ documentId, title, type, kind }) => ({ documentId, title, type, kind }))).toEqual([
        { documentId: '1168328', title: 'Ofício Nº 156/2026 - DIAC/DG/CN/RE/IFRN', type: 'Ofício', kind: 'text' },
        { documentId: '2000001', title: 'Relação de bolsistas', type: 'Planilha', kind: 'pdf' },
        { documentId: '1169322', title: 'Despacho 526/2026 - DIAD/DG/CN/RE/IFRN', type: 'Despacho', kind: 'text' },
      ]);
    });

    it('responde ao pedido do iframe com o texto dos documentos eletronicos e o PDF dos anexados', async () => {
      const pdfBytes = new TextEncoder().encode('%PDF-1.7 ficticio').buffer;
      const fetchMock = vi.fn(async (url: string) => {
        if (url.includes('/conteudo_documento/1168328/')) return new Response('<p>Ofício com alunos</p><p>CPF 529.982.247-25</p>');
        if (url.includes('/conteudo_documento/1169322/')) return new Response('<p>Despacho</p>');
        if (url.includes('/visualizar_documento_digitalizado/2000001/?original=sim')) return new Response(pdfBytes);
        return new Response('', { status: 404 });
      });
      vi.stubGlobal('fetch', fetchMock);
      const api = loadProcessScript();
      await api.installToolkit();
      await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
      const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
      const framePost = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);

      frameMessage(frame, 'siages:suap-lc-documents-request', { suapId: '999' });
      frameMessage(frame, 'siages:suap-lc-documents-request', { suapId: '505643' });

      await waitFor(() => expect(framePost.mock.calls.some(([message]) => (message as { type?: string }).type === 'siages:suap-lc-documents-result')).toBe(true));
      const resultCalls = framePost.mock.calls.filter(([message]) => (message as { type?: string }).type === 'siages:suap-lc-documents-result');
      expect(resultCalls).toHaveLength(1);
      const [message, origin, transfer] = resultCalls[0] as [{ payload: { suapId: string; documents: Array<Record<string, unknown>> } }, string, ArrayBuffer[]];
      expect(origin).toBe('https://www.siages.com.br');
      expect(message.payload.suapId).toBe('505643');
      expect(message.payload.documents).toEqual([
        { id: '1168328', title: 'Ofício Nº 156/2026 - DIAC/DG/CN/RE/IFRN', type: 'Ofício', kind: 'text', text: 'Ofício com alunos\n\nCPF 529.982.247-25' },
        expect.objectContaining({ id: '2000001', kind: 'pdf', bytes: expect.any(ArrayBuffer) }),
        { id: '1169322', title: 'Despacho 526/2026 - DIAD/DG/CN/RE/IFRN', type: 'Despacho', kind: 'text', text: 'Despacho' },
      ]);
      expect(transfer).toHaveLength(1);
    });

    it('entrega a relacao e um documento por vez a janela Gerar documento, so deste processo', async () => {
      vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('/conteudo_documento/1169322/') ? new Response('<p>Despacho</p>') : new Response('', { status: 404 }))));
      const api = loadProcessScript();
      api.openModal();
      const frame = document.getElementById('siages-suap-dispatch-frame') as HTMLIFrameElement;
      const framePost = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);
      const recebidas = (tipo: string) => framePost.mock.calls.map(([m]) => m as { type?: string; payload: Record<string, unknown> }).filter((m) => m.type === tipo);

      frameMessage(frame, 'siages:suap-checklist-list-request', { suapId: '999' });
      frameMessage(frame, 'siages:suap-checklist-list-request', { suapId: '505643' });
      await waitFor(() => expect(recebidas('siages:suap-checklist-list-result')).toHaveLength(1));
      expect(recebidas('siages:suap-checklist-list-result')[0].payload).toMatchObject({ total: 3, documents: expect.arrayContaining([{ id: '1169322', title: 'Despacho 526/2026 - DIAD/DG/CN/RE/IFRN', type: 'Despacho', kind: 'text' }]) });

      frameMessage(frame, 'siages:suap-checklist-document-request', { suapId: '505643', documentId: '777' });
      frameMessage(frame, 'siages:suap-checklist-document-request', { suapId: '505643', documentId: '1169322' });
      await waitFor(() => expect(recebidas('siages:suap-checklist-document-result')).toHaveLength(1));
      expect(recebidas('siages:suap-checklist-document-result')[0].payload).toMatchObject({ document: { id: '1169322', text: 'Despacho' } });
    });

    // Processo 507612: o servidor informou a matricula do aluno no lugar do CPF.
    const alunoPage = `<html><head><title>Aluna Ficticia Bolsista (20251030480001) - SUAP</title></head><body>
      <h2>Aluna Ficticia Bolsista (20251030480001)</h2>
      <table><tr><td>Nome</td><td>Aluna Ficticia Bolsista</td></tr><tr><td>CPF</td><td>529.982.247-25</td></tr></table>
      <dl><dt>CPF do Responsável</dt><dd>111.444.777-35</dd></dl>
    </body></html>`;

    it('le CPF e nome do cadastro do aluno sem confundir com o CPF do responsavel', () => {
      const api = loadProcessScript() as LcApi & { parseAlunoPage: (html: string, matricula: string) => { cpf: string; nome: string } };
      expect(api.parseAlunoPage(alunoPage, '20251030480001')).toEqual({ cpf: '529.982.247-25', nome: 'Aluna Ficticia Bolsista' });
      // Sem rotulo em celula propria: usa o primeiro "CPF: ..." do texto e o nome do titulo.
      expect(api.parseAlunoPage('<h2>Aluno Ficticio (20241031120002)</h2><p>CPF: 111.444.777-35</p>', '20241031120002'))
        .toEqual({ cpf: '111.444.777-35', nome: 'Aluno Ficticio' });
      expect(api.parseAlunoPage('<p>CPF: 123.456.789-00</p>', '20241031120002').cpf).toBe('');
    });

    it('responde ao pedido de alunos pela matricula lendo a pagina do aluno no SUAP', async () => {
      const fetchMock = vi.fn(async (url: string) => {
        if (url === '/edu/aluno/20251030480001/') return new Response(alunoPage);
        if (url === '/edu/aluno/20241031120002/') return new Response('', { status: 403 });
        return new Response('', { status: 404 });
      });
      vi.stubGlobal('fetch', fetchMock);
      const api = loadProcessScript();
      await api.installToolkit();
      await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
      const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
      const framePost = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);

      frameMessage(frame, 'siages:suap-aluno-request', { suapId: '999', matriculas: ['20251030480001'] });
      frameMessage(frame, 'siages:suap-aluno-request', { suapId: '505643', matriculas: ['20251030480001', '20241031120002', '../admin', '20251030480001'] });

      await waitFor(() => expect(framePost.mock.calls.some(([message]) => (message as { type?: string }).type === 'siages:suap-aluno-result')).toBe(true));
      const resultCalls = framePost.mock.calls.filter(([message]) => (message as { type?: string }).type === 'siages:suap-aluno-result');
      expect(resultCalls).toHaveLength(1);
      const [message, origin] = resultCalls[0] as [{ payload: { suapId: string; alunos: unknown[] } }, string];
      expect(origin).toBe('https://www.siages.com.br');
      expect(message.payload).toEqual({
        suapId: '505643',
        alunos: [
          { matricula: '20251030480001', cpf: '529.982.247-25', nome: 'Aluna Ficticia Bolsista' },
          { matricula: '20241031120002', error: 'O SUAP respondeu 403.' },
        ],
      });
      expect(fetchMock.mock.calls.map(([url]) => url).filter((url) => String(url).startsWith('/edu/aluno/'))).toEqual(['/edu/aluno/20251030480001/', '/edu/aluno/20241031120002/']);
    });

    it('em bolsa, o card Beneficiario mostra o aluno da lista de credores e nao a pessoa do extrator', async () => {
      const api = loadProcessScript();
      await api.installToolkit();
      await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
      const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
      frameMessage(frame, 'siages:suap-process-snapshot', {
        suapId: '505643',
        process: { suapId: '505643', numProcesso: '23035.003293.2026-22', beneficiario: 'PROFESSORA FICTICIA ORIENTADORA', cpfCnpj: '111.444.777-35', dadosCompletos: {} },
      });
      const beneficiarySection = () => Array.from(document.querySelectorAll('.suape-section'))
        .find((section) => section.querySelector('.suape-section-title')?.textContent === 'Beneficiário');
      await waitFor(() => expect(beneficiarySection()).toHaveTextContent('PROFESSORA FICTICIA ORIENTADORA'));

      // Lista ainda nao montada: mantem o extrator, sem aviso.
      frameMessage(frame, 'siages:suap-lc-status', { suapId: '505643', stage: 'reading', message: 'Lendo...' });
      expect(beneficiarySection()).toHaveTextContent('PROFESSORA FICTICIA ORIENTADORA');
      expect(beneficiarySection()).not.toHaveTextContent('Processo de bolsa: o beneficiário é o aluno.');

      frameMessage(frame, 'siages:suap-lc-status', {
        suapId: '505643', stage: 'single', message: 'Apenas 1 estudante identificado; Lista de credores não é necessária.',
        found: 1, method: 'script',
        beneficiario: { nome: 'ALUNA FICTICIA BOLSISTA', cpf: '529.982.247-25' },
      });
      expect(beneficiarySection()).toHaveTextContent('ALUNA FICTICIA BOLSISTA');
      expect(beneficiarySection()).toHaveTextContent('529.982.247-25');
      expect(beneficiarySection()).not.toHaveTextContent('PROFESSORA');
      // Com apenas 1 estudante, o card Lista de credores nao aparece.
      expect(document.querySelector('.suape-lc-card')).toBeNull();

      // RPs/NPs da professora sao ignoradas; RPs/NPs da propria aluna aparecem no painel e no modal.
      frameMessage(frame, 'siages:suap-process-beneficiary-docs', {
        suapId: '505643', cpfCnpj: '111.444.777-35', total: 1, page: 1, perPage: 50, append: false,
        items: [{ id: '2026RP000099', valorOriginal: 100, valorPago: 100, estado: 'PAGO' }],
      });
      expect(document.body).not.toHaveTextContent('2026RP000099');

      frameMessage(frame, 'siages:suap-process-beneficiary-docs', {
        suapId: '505643', cpfCnpj: '529.982.247-25', total: 5, page: 1, perPage: 50, append: false,
        items: [
          { id: '2026RP000101', valorOriginal: 800, valorPago: 0, estado: 'PENDENTE DE REALIZAÇÃO' },
          { id: '2026RP000102', valorOriginal: 800, valorPago: 800, estado: 'PAGO' },
          { id: '2026RP000103', valorOriginal: 800, valorPago: 800, estado: 'PAGO' },
          { id: '2026RP000104', valorOriginal: 800, valorPago: 800, estado: 'PAGO' },
          { id: '2026RP000105', valorOriginal: 800, valorPago: 800, estado: 'PAGO' },
        ],
      });
      const rpsSection = Array.from(document.querySelectorAll('.suape-section'))
        .find((section) => section.querySelector('.suape-section-title')?.textContent?.startsWith('RPs / NPs'));
      expect(rpsSection).toHaveTextContent('2026RP000101');
      (rpsSection?.querySelector('button.suape-full') as HTMLButtonElement | null)?.click();
      expect(document.getElementById('siages-suap-beneficiary-docs-modal')).toHaveTextContent('ALUNA FICTICIA BOLSISTA');
      expect(document.getElementById('siages-suap-beneficiary-docs-modal')).not.toHaveTextContent('PROFESSORA');
      (document.querySelector('.suape-bdocs-modal-close') as HTMLButtonElement | null)?.click();

      // Status legado em cache com 1 aluno tambem nao mostra o card Lista de credores.
      frameMessage(frame, 'siages:suap-lc-status', {
        suapId: '505643', stage: 'existing', message: 'Lista de credores já montada para este processo.',
        listId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', found: 1, pendencias: 1, method: 'ia',
        beneficiario: { nome: 'ALUNA FICTICIA BOLSISTA', cpf: '529.982.247-25' },
      });
      expect(document.querySelector('.suape-lc-card')).toBeNull();

      frameMessage(frame, 'siages:suap-lc-status', {
        suapId: '505643', stage: 'existing', message: 'Lista de credores já montada para este processo.',
        listId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', found: 10, pendencias: 0, method: 'script',
      });
      expect(beneficiarySection()).toHaveTextContent('10 alunos (ver Lista de credores)');
      expect(beneficiarySection()).not.toHaveTextContent('PROFESSORA');
      expect(document.querySelector('.suape-lc-card')).toBeTruthy();
    });

    it('mostra o card com link para a lista no SIAGES e remonta sob confirmacao', async () => {
      const api = loadProcessScript();
      await api.installToolkit();
      await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
      const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
      const framePost = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);
      vi.spyOn(window, 'confirm').mockReturnValue(true);

      frameMessage(frame, 'siages:suap-lc-status', { suapId: '505643', stage: 'reading', message: 'Lendo 3 documento(s)...' });
      let card = document.querySelector('.suape-lc-card');
      expect(card).toHaveTextContent('Lendo 3 documento(s)...');
      expect(card?.querySelector('button')).toBeNull();

      frameMessage(frame, 'siages:suap-lc-status', {
        suapId: '505643', stage: 'ready', message: 'Lista de credores montada com 10 aluno(s).',
        listId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', found: 10, expected: 10, pendencias: 2, method: 'script',
      });
      card = document.querySelector('.suape-lc-card');
      expect(card).toHaveTextContent('10 aluno(s) · 10 declarado(s) · 2 pendência(s)');
      const buttons = Array.from(card?.querySelectorAll('button') || []);
      const openButton = buttons.find((btn) => btn.textContent === 'Abrir no SIAGES');
      const rebuildButton = buttons.find((btn) => btn.textContent === 'Remontar');
      const manualButton = buttons.find((btn) => btn.textContent === 'Montar manualmente');
      expect(openButton).toBeTruthy();
      expect(rebuildButton).toBeTruthy();
      expect(manualButton).toBeTruthy();

      const summaryPanel = document.querySelector('[data-panel="summary"]');
      expect(summaryPanel).not.toHaveTextContent('SUAP ID');
      expect(summaryPanel?.lastElementChild).toBe(card);

      // Abrir no SIAGES abre o modal /suap-extensao/lc dentro do proprio SUAP
      openButton!.click();
      await waitFor(() => expect(document.getElementById('siages-suap-lc-frame')).toBeTruthy());
      const lcFrame = document.getElementById('siages-suap-lc-frame') as HTMLIFrameElement;
      expect(lcFrame.src).toBe('https://www.siages.com.br/suap-extensao/lc');
      const lcFramePost = vi.spyOn(lcFrame.contentWindow!, 'postMessage').mockImplementation(() => undefined);
      frameMessage(lcFrame, 'siages:suap-lc-modal-ready', undefined);
      expect(lcFramePost).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'siages-suap-extension',
          type: 'siages:suap-lc-modal-init',
          payload: expect.objectContaining({ suapId: '505643', mode: 'open', listId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }),
        }),
        'https://www.siages.com.br',
      );
      frameMessage(lcFrame, 'siages:suap-lc-modal-close', undefined);
      expect(document.getElementById('siages-suap-lc-modal')).toBeNull();

      // Remontar confirma e envia pedido ao iframe bridge
      rebuildButton!.click();
      expect(window.confirm).toHaveBeenCalled();
      expect(framePost).toHaveBeenCalledWith(
        { source: 'siages-suap-extension', type: 'siages:suap-lc-rebuild', version: 1, payload: { suapId: '505643' } },
        'https://www.siages.com.br',
      );
    });
  });

  it('exibe card compacto de RPs/NPs apos Beneficiario e abre modal com busca, filtro e paginacao', async () => {
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    const framePost = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);
    const dispatchFromFrame = (type: string, payload: unknown) => window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: { source: 'siages', type, version: 1, payload },
    }));

    const currentSuapId = api.getProcessId() || '321';
    dispatchFromFrame('siages:suap-process-snapshot', {
      fallback: { suapId: currentSuapId, processNumber: '23035.000505.2026-11' },
      process: {
        suapId: currentSuapId,
        numProcesso: '23035.000505.2026-11',
        status: 'success',
        beneficiario: 'Fornecedor Alfa',
        cpfCnpj: '10.877.412/0011-30',
        dadosCompletos: {},
      },
    });

    dispatchFromFrame('siages:suap-process-beneficiary-docs', {
      suapId: currentSuapId,
      cpfCnpj: '10.877.412/0011-30',
      total: 6,
      page: 1,
      perPage: 50,
      items: [
        { id: '158366264352026NP000010', valorOriginal: 100, valorPago: 100, estado: 'PAGO', dataEmissao: '2026-10-10' },
        { id: '158366264352026NP000011', valorOriginal: 200, valorPago: 200, estado: 'PAGO', dataEmissao: '2026-10-11' },
        { id: '158366264352026NP000012', valorOriginal: 300, valorPago: 300, estado: 'PAGO', dataEmissao: '2026-10-12' },
        { id: '158366264352026NP000013', valorOriginal: 400, valorPago: 400, estado: 'PAGO', dataEmissao: '2026-10-13' },
        { id: '158366264352026RP000099', valorOriginal: 500, valorPago: 0, estado: 'PENDENTE DE REALIZAÇÃO', dataEmissao: '2026-10-14' },
      ],
    });

    const summaryPanel = document.querySelector('[data-panel="summary"]');
    const sectionTitles = [...(summaryPanel?.querySelectorAll('.suape-section-title') ?? [])].map((el) => el.textContent);
    const beneficiaryIdx = sectionTitles.indexOf('Beneficiário');
    const rpsIdx = sectionTitles.indexOf('RPs / NPs (6)');
    expect(beneficiaryIdx).toBeGreaterThan(-1);
    expect(rpsIdx).toBe(beneficiaryIdx + 1);

    const rpsSection = summaryPanel?.querySelectorAll('.suape-section')[rpsIdx];
    const previewCodes = [...(rpsSection?.querySelectorAll('.suape-bdocs-code') ?? [])].map((el) => el.textContent);
    expect(previewCodes).toEqual(['2026RP000099', '2026NP000010']);

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const cardCopyButtons = [...(rpsSection?.querySelectorAll<HTMLButtonElement>('.suape-bdocs-row .suape-copy') ?? [])];
    expect(cardCopyButtons).toHaveLength(2);
    cardCopyButtons[0].click();
    cardCopyButtons[1].click();
    expect(writeText).toHaveBeenNthCalledWith(1, '000099');
    expect(writeText).toHaveBeenNthCalledWith(2, '000010');

    const openAllBtn = [...(rpsSection?.querySelectorAll('button') ?? [])].find((btn) => btn.textContent?.includes('Ver todas (6)'));
    expect(openAllBtn).toBeTruthy();
    (openAllBtn as HTMLButtonElement).click();

    const modal = document.getElementById('siages-suap-beneficiary-docs-modal');
    expect(modal).toBeTruthy();
    expect(modal?.querySelectorAll('.suape-bdocs-modal-row')).toHaveLength(5);

    const pendingChip = [...(modal?.querySelectorAll('.suape-bdocs-chip') ?? [])].find((btn) => btn.textContent === 'Pendentes');
    (pendingChip as HTMLButtonElement).click();
    expect(modal?.querySelectorAll('.suape-bdocs-modal-row')).toHaveLength(1);
    expect(modal).toHaveTextContent('2026RP000099');

    writeText.mockClear();
    const modalCopyBtn = modal?.querySelector<HTMLButtonElement>('.suape-bdocs-modal-row .suape-copy');
    expect(modalCopyBtn?.getAttribute('aria-label')).toBe('Copiar 000099');
    modalCopyBtn?.click();
    expect(writeText).toHaveBeenCalledWith('000099');

    const loadMoreBtn = [...(modal?.querySelectorAll('button') ?? [])].find((btn) => btn.textContent === 'Carregar mais');
    expect(loadMoreBtn).toBeTruthy();
    (loadMoreBtn as HTMLButtonElement).click();
    expect(framePost).toHaveBeenCalledWith(
      {
        source: 'siages-suap-extension',
        type: 'siages:suap-process-beneficiary-docs-more',
        version: 1,
        payload: { suapId: currentSuapId, cpfCnpj: '10.877.412/0011-30', page: 2 },
      },
      'https://www.siages.com.br',
    );

    api.closeBeneficiaryDocsModal();
    expect(document.getElementById('siages-suap-beneficiary-docs-modal')).toBeNull();
  });

  it('exibe link direto filtrado para o Contratos.gov.br em Documento e pagamento (1 NF, varias NFs e correcao pela chave)', async () => {
    localValues['siages-extension-session'] = {
      accessToken: 'token-cn',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      campusUasg: '158366',
    };
    const api = loadProcessScript() as ReturnType<typeof loadProcessScript> & {
      normalizeContratosInvoiceNumber: (numero: string) => string;
      buildContratosFaturaUrl: (numero: string, ugIc?: string) => string;
      buildContratosEditUrl: (apiContratoId?: number | null, apiFaturaId?: number | null) => string;
    };

    expect(api.normalizeContratosInvoiceNumber('2.312')).toBe('2312');
    expect(api.normalizeContratosInvoiceNumber('NF-e 000.002.312')).toBe('2312');
    expect(api.normalizeContratosInvoiceNumber('2312-A')).toBe('2312-A');
    expect(api.buildContratosFaturaUrl('2.312', '158366')).toBe('https://contratos.comprasnet.gov.br/gescon/fatura?numero=2312&ug_ic=158366');
    expect(api.buildContratosFaturaUrl('2.312')).toBe('https://contratos.comprasnet.gov.br/gescon/fatura?numero=2312');
    expect(api.buildContratosEditUrl(684807, 2605997)).toBe(
      'https://contratos.comprasnet.gov.br/autenticarautomatica-v2?destino=meus-contratos%2F684807%2Finstrumento-cobranca%2F2605997%2Fedit',
    );
    expect(api.buildContratosEditUrl(684807, null)).toBe('');

    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    const currentSuapId = api.getProcessId() || '321';
    const sendSnapshot = (dadosCompletos: Record<string, unknown>) => window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-process-snapshot',
        version: 1,
        payload: {
          fallback: { suapId: currentSuapId, processNumber: '23421.008125.2026-70' },
          process: {
            suapId: currentSuapId,
            numProcesso: '23421.008125.2026-70',
            status: 'success',
            beneficiario: 'MERCATTO COMERCIALIZADORA DE ENERGIA LTDA',
            cpfCnpj: '37.028.928/0001-94',
            contrato: '00285/2025',
            dadosCompletos,
          },
        },
      },
    }));

    // 1 NF (caso 511468: NF 2.312) — posicionado logo abaixo de "Refazer extração"
    sendSnapshot({
      val_nf: 'R$ 9.763,58',
      notas_fiscais: [{ numero: '2.312', data_emissao: '02/12/2026', valor: 'R$ 9.763,58' }],
    });
    const beneficiaryFooter = document.querySelector('.suape-beneficiary-footer');
    expect(beneficiaryFooter).toBeTruthy();
    const footerActions = Array.from(beneficiaryFooter?.children ?? []).map((el) => (el as HTMLElement).dataset.action);
    expect(footerActions).toEqual(['generate-document', 'redo-extraction', 'open-contratos-fatura']);
    let links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-action="open-contratos-fatura"]'));
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toContain('Abrir no Contratos.gov.br');
    expect(links[0].href).toBe('https://contratos.comprasnet.gov.br/gescon/fatura?numero=2312&ug_ic=158366');
    expect(links[0].target).toBe('_blank');
    expect(links[0].rel).toBe('noopener noreferrer');

    // Numero corrigido pela chave + IDs do Contratos.gov.br: exibe link filtrado e link direto de edicao
    sendSnapshot({
      val_nf: 'R$ 9.763,58',
      notas_fiscais: [{ numero: '2312', data_emissao: '02/12/2026', valor: 'R$ 9.763,58' }],
      contratos_instrumento_cobranca: {
        fonte: 'contratos.gov.br',
        api_fatura_ids: [2605997],
        api_contrato_ids: [684807],
        notas_fiscais: [{ numero: '2312', data_emissao: '15/12/2026', valor: 'R$ 9.763,58' }],
        numeros_corrigidos_pela_chave: [{ lancado: '2312-A', chave: '2312' }],
        divergencias: [],
      },
    });
    links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-action="open-contratos-fatura"]'));
    expect(links).toHaveLength(1);
    expect(links[0].href).toBe('https://contratos.comprasnet.gov.br/gescon/fatura?numero=2312-A&ug_ic=158366');
    let editLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-action="edit-contratos-fatura"]'));
    expect(editLinks).toHaveLength(1);
    expect(editLinks[0].textContent).toContain('Editar instrumento de cobrança');
    expect(editLinks[0].href).toBe(
      'https://contratos.comprasnet.gov.br/autenticarautomatica-v2?destino=meus-contratos%2F684807%2Finstrumento-cobranca%2F2605997%2Fedit',
    );

    // Registro legado (so api_fatura_ids, sem api_contrato_ids): usa apiContratoId vindo do resumo financeiro
    sendSnapshot({
      val_nf: 'R$ 9.763,58',
      notas_fiscais: [{ numero: '2312', data_emissao: '02/12/2026', valor: 'R$ 9.763,58' }],
      contratos_instrumento_cobranca: {
        fonte: 'contratos.gov.br',
        api_fatura_ids: [2605997],
        notas_fiscais: [{ numero: '2312', data_emissao: '15/12/2026', valor: 'R$ 9.763,58' }],
        divergencias: [],
      },
    });
    expect(document.querySelectorAll('a[data-action="edit-contratos-fatura"]')).toHaveLength(0);
    api.renderFinanceSummary({
      status: 'ready',
      escopoContrato: true,
      contrato: { numero: '00285/2025', apiContratoId: 684807 },
      totais: { empenhado: 10000, saldo: 9763.58 },
      empenhos: [{ id: 'e1', numero: '2026NE000010', origem: 'local', empenhado: 10000, saldo: 9763.58, liquidacoes: [] }],
    });
    editLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-action="edit-contratos-fatura"]'));
    expect(editLinks).toHaveLength(1);
    expect(editLinks[0].href).toBe(
      'https://contratos.comprasnet.gov.br/autenticarautomatica-v2?destino=meus-contratos%2F684807%2Finstrumento-cobranca%2F2605997%2Fedit',
    );

    // Varias NFs: um link filtrado por NF
    sendSnapshot({
      val_nf: 'R$ 1.500,00',
      notas_fiscais: [
        { numero: '000.101', data_emissao: '01/12/2026', valor: 'R$ 700,00' },
        { numero: 'NF 000.102', data_emissao: '02/12/2026', valor: 'R$ 800,00' },
      ],
    });
    links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-action="open-contratos-fatura"]'));
    expect(links).toHaveLength(2);
    expect(links.map((a) => [a.textContent, a.href])).toEqual([
      ['Contratos.gov.br · NF 101 ↗', 'https://contratos.comprasnet.gov.br/gescon/fatura?numero=101&ug_ic=158366'],
      ['Contratos.gov.br · NF 102 ↗', 'https://contratos.comprasnet.gov.br/gescon/fatura?numero=102&ug_ic=158366'],
    ]);

    // Sem NF (ex.: bolsa): nao exibe link do Contratos.gov.br
    sendSnapshot({ val_nf: 'R$ 800,00', notas_fiscais: [] });
    expect(document.querySelectorAll('a[data-action="open-contratos-fatura"]')).toHaveLength(0);
  });

  it('exibe deducao consolidada no bloco Documento e pagamento (Layout A) com copia rapida de DARF, natureza e valor', async () => {
    const win = window as typeof window & Record<string, unknown>;
    win.eval(readFileSync(extensionFixturePath('siafi-deduction-rules.js'), 'utf8'));
    win.__SIAGES_DEDUCTION_INVENTORY__ = JSON.parse(readFileSync(extensionFixturePath('siafi-inventario-deducoes.json'), 'utf8'));
    localValues['siages-extension-session'] = {
      accessToken: 'token-cn',
      refreshToken: 'refresh-cn',
      expiresAt: Date.now() / 1000 + 3600,
      campusUasg: '158366',
      user: { email: 'servidor@ifrn.edu.br' },
    };
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    const currentSuapId = api.getProcessId() || '321';

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-process-snapshot',
        version: 1,
        payload: {
          fallback: { suapId: currentSuapId, processNumber: '23035.000505.2026-11' },
          process: {
            suapId: currentSuapId,
            numProcesso: '23035.000505.2026-11',
            status: 'success',
            beneficiario: 'COMPANHIA DE AGUAS E ESGOTOS DO RIO GRANDE DO NORTE',
            cpfCnpj: '08.334.385/0001-35',
            contrato: '00374/2024',
            dadosCompletos: {
              val_nf: '725.38',
              notas_fiscais: [{ numero: '003982289', data_emissao: '08/12/2026', valor: '725.38' }],
            },
          },
        },
      },
    }));

    const box = document.querySelector('.suape-deduction-box');
    expect(box).toBeTruthy();
    expect(box).toHaveTextContent('Dedução consolidada');
    expect(box).toHaveTextContent('Base R$ 760,75');
    expect(box).toHaveTextContent('DARF 6243');
    expect(box).toHaveTextContent('Nat. 17028');
    expect(box).toHaveTextContent('3,00%');
    expect(box).toHaveTextContent('R$ 22,82');
    expect(box).toHaveTextContent('DARF 6228');
    expect(box).toHaveTextContent('R$ 7,61');
    expect(box).toHaveTextContent('DARF 6230');
    expect(box).toHaveTextContent('R$ 4,94');
    expect(box).toHaveTextContent('Total (4,65%): R$ 35,37');
    expect(box).toHaveTextContent('A pagar R$ 725,38');

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    box?.querySelector<HTMLButtonElement>('button[aria-label="Copiar base de cálculo (760,75)"]')?.click();
    box?.querySelector<HTMLButtonElement>('button[aria-label="Copiar DARF 6243"]')?.click();
    box?.querySelector<HTMLButtonElement>('button[aria-label="Copiar natureza 17028"]')?.click();
    box?.querySelector<HTMLButtonElement>('button[aria-label="Copiar valor da dedução 6243"]')?.click();
    box?.querySelector<HTMLButtonElement>('button[aria-label="Copiar total retido"]')?.click();
    expect(writeText).toHaveBeenNthCalledWith(1, '760,75');
    expect(writeText).toHaveBeenNthCalledWith(2, '6243');
    expect(writeText).toHaveBeenNthCalledWith(3, '17028');
    expect(writeText).toHaveBeenNthCalledWith(4, '22,82');
    expect(writeText).toHaveBeenNthCalledWith(5, '35,37');

    delete win.__SIAGES_DEDUCTION_INVENTORY__;
    delete win.SiagesSiafiDeductionRules;
  });

  it('exibe apenas codigos, naturezas e percentuais como possibilidades na COSERN sem calcular base ou valores', async () => {
    const win = window as typeof window & Record<string, unknown>;
    win.eval(readFileSync(extensionFixturePath('siafi-deduction-rules.js'), 'utf8'));
    win.__SIAGES_DEDUCTION_INVENTORY__ = JSON.parse(readFileSync(extensionFixturePath('siafi-inventario-deducoes.json'), 'utf8'));
    localValues['siages-extension-session'] = {
      accessToken: 'token-cn',
      refreshToken: 'refresh-cn',
      expiresAt: Date.now() / 1000 + 3600,
      campusUasg: '158366',
      user: { email: 'servidor@ifrn.edu.br' },
    };
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    const currentSuapId = api.getProcessId() || '321';

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-process-snapshot',
        version: 1,
        payload: {
          fallback: { suapId: currentSuapId, processNumber: '23035.000777.2026-11' },
          process: {
            suapId: currentSuapId,
            numProcesso: '23035.000777.2026-11',
            status: 'success',
            beneficiario: 'COMPANHIA ENERGETICA DO RIO GRANDE DO NORTE COSERN',
            cpfCnpj: '08.324.196/0001-81',
            contrato: '00188/2026',
            dadosCompletos: {
              val_nf: '17.851,40',
              notas_fiscais: [{ numero: '001234', data_emissao: '10/12/2026', valor: '17.851,40' }],
            },
          },
        },
      },
    }));

    const box = document.querySelector('.suape-deduction-box');
    expect(box).toBeTruthy();
    expect(box).toHaveTextContent('Possíveis deduções');
    expect(box).toHaveTextContent('Possibilidades históricas');
    expect(box).toHaveTextContent('DARF 6147');
    expect(box).toHaveTextContent('Nat. 17002');
    expect(box).toHaveTextContent('5,85%');
    expect(box).toHaveTextContent('DARF 6190');
    expect(box).toHaveTextContent('Nat. 17099');
    expect(box).toHaveTextContent('9,45%');
    expect(box?.textContent).not.toContain('Base R$');
    expect(box?.textContent).not.toContain('R$');

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    box?.querySelector<HTMLButtonElement>('button[aria-label="Copiar DARF 6147"]')?.click();
    box?.querySelector<HTMLButtonElement>('button[aria-label="Copiar natureza 17002"]')?.click();
    box?.querySelector<HTMLButtonElement>('button[aria-label="Copiar DARF 6190"]')?.click();
    expect(writeText).toHaveBeenNthCalledWith(1, '6147');
    expect(writeText).toHaveBeenNthCalledWith(2, '17002');
    expect(writeText).toHaveBeenNthCalledWith(3, '6190');

    delete win.__SIAGES_DEDUCTION_INVENTORY__;
    delete win.SiagesSiafiDeductionRules;
  });

  it('isola fornecedores locais de Currais Novos em outro campus e exibe deducao aprendida para o proprio campus', async () => {
    const win = window as typeof window & Record<string, unknown>;
    win.eval(readFileSync(extensionFixturePath('siafi-deduction-rules.js'), 'utf8'));
    win.__SIAGES_DEDUCTION_INVENTORY__ = JSON.parse(readFileSync(extensionFixturePath('siafi-inventario-deducoes.json'), 'utf8'));
    win.__SIAGES_LEARNED_DEDUCTIONS__ = {
      version: 1,
      byCampus: {
        '158365': {
          '11222333000181': {
            credor: '11222333000181',
            nomes: ['EMPRESA MOSSORO LTDA'],
            items: [{ situacao: 'DDF055', codigo_receita: '6190', natureza: '17099', observedPct: 9.45, count: 2 }],
          },
        },
      },
    };
    localValues['siages-extension-session'] = {
      accessToken: 'token-mo',
      refreshToken: 'refresh-mo',
      expiresAt: Date.now() / 1000 + 3600,
      campusUasg: '158365',
      user: { email: 'servidor.mo@ifrn.edu.br' },
    };
    const api = loadProcessScript();
    await api.installToolkit();
    await waitFor(() => expect(document.getElementById('siages-suap-finance-frame')).toBeTruthy());
    const frame = document.getElementById('siages-suap-finance-frame') as HTMLIFrameElement;
    const currentSuapId = api.getProcessId() || '321';

    // 1. Fornecedor local de Currais Novos nao aparece para Mossoro (158365).
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-process-snapshot',
        version: 1,
        payload: {
          fallback: { suapId: currentSuapId, processNumber: '23035.000888.2026-11' },
          process: {
            suapId: currentSuapId,
            numProcesso: '23035.000888.2026-11',
            status: 'success',
            beneficiario: 'LG ADMINISTRADORA DE SERVICOS LTDA',
            cpfCnpj: '05.427.994/0001-40',
            dadosCompletos: { val_nf: '3.500,00', notas_fiscais: [{ numero: '10', data_emissao: '10/12/2026', valor: '3.500,00' }] },
          },
        },
      },
    }));
    expect(document.querySelector('.suape-deduction-box')).toBeNull();

    // 2. Fornecedor aprendido em Mossoro (158365) aparece normalmente com calculo exato.
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br',
      source: frame.contentWindow,
      data: {
        source: 'siages',
        type: 'siages:suap-process-snapshot',
        version: 1,
        payload: {
          fallback: { suapId: currentSuapId, processNumber: '23035.000889.2026-11' },
          process: {
            suapId: currentSuapId,
            numProcesso: '23035.000889.2026-11',
            status: 'success',
            beneficiario: 'EMPRESA MOSSORO LTDA',
            cpfCnpj: '11.222.333/0001-81',
            dadosCompletos: { val_nf: '2.000,00', notas_fiscais: [{ numero: '20', data_emissao: '10/12/2026', valor: '2.000,00' }] },
          },
        },
      },
    }));
    const box = document.querySelector('.suape-deduction-box');
    expect(box).toBeTruthy();
    expect(box).toHaveTextContent('Dedução consolidada');
    expect(box).toHaveTextContent('DARF 6190');
    expect(box).toHaveTextContent('Nat. 17099');
    expect(box).toHaveTextContent('R$ 189,00');

    delete win.__SIAGES_LEARNED_DEDUCTIONS__;
    delete win.__SIAGES_DEDUCTION_INVENTORY__;
    delete win.SiagesSiafiDeductionRules;
  });
});
