(function () {
  const ROOT_ID = 'siages-suap-toolkit';
  const MODAL_ID = 'siages-suap-dispatch-modal';
  const IFRAME_ID = 'siages-suap-dispatch-frame';
  const DOCUMENT_ANALYSIS_MODAL_ID = 'siages-suap-document-analysis-modal';
  const DOCUMENT_ANALYSIS_IFRAME_ID = 'siages-suap-document-analysis-frame';
  const LC_MODAL_ID = 'siages-suap-lc-modal';
  const LC_IFRAME_ID = 'siages-suap-lc-frame';
  const BENEFICIARY_DOCS_MODAL_ID = 'siages-suap-beneficiary-docs-modal';
  const BRIDGE_FRAME_ID = 'siages-suap-finance-frame';
  const FINANCE_PANEL_ID = 'siages-suap-finance-panel';
  const SIAGES_ORIGIN = 'https://www.siages.com.br';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1ucWh3eXJ6aGd5a2pseXlxb2RkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAyNzk4NjIsImV4cCI6MjA4NTg1NTg2Mn0.g9h5nF0l8yKG-yjQRI8i_mq084IzKTrH64F2FpreVIg';
  const COLLAPSED_KEY = 'siages-toolkit-collapsed';
  const SECTIONS_COLLAPSED_KEY = 'siages-toolkit-sections-collapsed';
  const SNIPPETS_KEY = 'siages-snippets';
  // Preferências do popup (user-preferences.js): textos do despacho de liquidação
  // (null = padrão do SIAGES) e blocos da aba Resumo ocultados pelo usuário ou pelo superadmin.
  const userPreferencesApi = globalThis.SiagesUserPreferences || null;
  const SUMMARY_BLOCKS_POLICY_KEY = userPreferencesApi?.SUMMARY_BLOCKS_POLICY_KEY || 'siages-summary-blocks-policy';
  const SUMMARY_BLOCKS_POLICY_SOURCE = 'siages-extension-summary-blocks-policy';
  const CUSTOM_DESPACHO_MODELS_KEY = 'siages-despacho-custom-models';
  const MAX_CUSTOM_DESPACHO_MODELS = 15;
  let despachoModelo = null;
  let customDespachoModels = [];
  let hiddenSummaryBlocks = new Set();
  let policyHiddenSummaryBlocks = new Set();
  let isSuperAdminUser = false;
  const PROCESS_STATE_KEY_PREFIX = 'siages-process-state:';
  const PROCESS_MAPPING_KEY_PREFIX = 'siages-process-mapping:';
  const PROCESS_STEP_KEY_PREFIX = 'siages-process-step:';
  // { manual: true } quando o usuário pediu "Refazer extração"; { skipped: true, kind, at } quando o processo
  // não é de pagamento. O background.js lê a mesma chave para não reabrir o processo a cada sincronização.
  const PROCESS_DECISION_KEY_PREFIX = 'siages-process-decision:';
  const DOCUMENT_REVIEW_MAX_BYTES = 20 * 1024 * 1024;
  const DOCUMENT_VIEWER_PATH = /^\/documento_eletronico\/visualizar_documento(?:_digitalizado)?\/(\d+)\/?$/;
  const SCANNED_DOCUMENT_PATH = /^\/documento_eletronico\/visualizar_documento_digitalizado\/\d+\/?$/;
  const MAIN_PROCESS_VIEW_PATH = /^\/processo_eletronico\/(?:processo|visualizar_processo)\/\d+\/?$/;
  const PROCESS_ACTION_SUBPAGE_PATH = /^\/processo_eletronico\/processo\/[a-z_]+\/\d+\/?$/i;

  function isScannedDocumentPage() {
    return SCANNED_DOCUMENT_PATH.test(location.pathname);
  }
  function isCompactCollapsiblePage(host = null) {
    if (isScannedDocumentPage() || PROCESS_ACTION_SUBPAGE_PATH.test(location.pathname)) return true;
    if (!MAIN_PROCESS_VIEW_PATH.test(location.pathname) && host?.matches?.('main, #content, .content, #main, [role="main"], body')) {
      return true;
    }
    return false;
  }
  const DEFAULT_SNIPPETS = {
    '/ifrn': 'Instituto Federal de Educação, Ciência e Tecnologia do Rio Grande do Norte',
    '/lei14133': 'Lei nº 14.133, de 1º de abril de 2021 (Lei de Licitações e Contratos Administrativos)',
    '/atpub': 'Atenciosamente, servidor público do IFRN',
  };
  const state = {
    activeTab: 'summary', theme: 'dark', detectedSuapTheme: null, collapsed: false, maximized: false, snapshot: null,
    syncStatus: { stage: 'checking', message: 'Preparando a consulta do processo...' },
    financeSummary: null, hasFinanceSummary: false, financeEmptyMessage: '', financeLoadingMessage: '',
    flow: null, selectedMappingId: '', manualStepNodeId: '', mappings: [], customMappings: [], snippets: { ...DEFAULT_SNIPPETS }, editingKey: null,
    collapsedSections: new Set(),
    authSession: null,
    lcStatus: null,
    beneficiaryDocs: null,
    processSkipped: false,
    reextractRequested: false,
  };
  const LC_MAX_DOCUMENTS = 15;
  const CHECKLIST_MAX_DOCUMENTS = 200;
  const LC_MAX_TEXT_CHARS = 500000;
  const LC_DOCUMENT_PRIORITY = /oficio|memorando|relacao|lista|planilha|folha|bolsa|bolsista|pagamento|requerimento/;
  let documentAnalysisObserver = null;
  let documentAnalysisCleanup = null;
  let suapThemeWatcherDispose = null;
  const LEARNED_DEDUCTION_PATTERNS_KEY = 'siages-deduction-patterns-v1';
  let deductionInventoryCache = null;
  let deductionInventoryPromise = null;
  let learnedDeductionStoreCache = null;
  let learnedDeductionStoreLoaded = false;

  function getDeductionRules() {
    return globalThis.SiagesSiafiDeductionRules || null;
  }
  function getLoadedDeductionInventory() {
    if (globalThis.__SIAGES_DEDUCTION_INVENTORY__) return globalThis.__SIAGES_DEDUCTION_INVENTORY__;
    return deductionInventoryCache;
  }
  function getLoadedLearnedDeductionStore() {
    if (globalThis.__SIAGES_LEARNED_DEDUCTIONS__) return globalThis.__SIAGES_LEARNED_DEDUCTIONS__;
    return learnedDeductionStoreCache;
  }
  function ensureLearnedDeductionStoreLoaded() {
    if (learnedDeductionStoreLoaded || globalThis.__SIAGES_LEARNED_DEDUCTIONS__) return;
    learnedDeductionStoreLoaded = true;
    const readArea = (area) => (area?.get ? Promise.resolve(area.get(LEARNED_DEDUCTION_PATTERNS_KEY)).then((r) => r?.[LEARNED_DEDUCTION_PATTERNS_KEY] || null).catch(() => null) : Promise.resolve(null));
    Promise.resolve()
      .then(() => readArea(globalThis.chrome?.storage?.local))
      .then((local) => (local && typeof local === 'object' ? local : readArea(globalThis.chrome?.storage?.sync)))
      .then((data) => {
        if (data && typeof data === 'object') {
          learnedDeductionStoreCache = data;
          if (state.snapshot && document.getElementById(ROOT_ID)) renderSummary();
        }
      })
      .catch(() => undefined);
  }
  function ensureDeductionInventoryLoaded() {
    ensureLearnedDeductionStoreLoaded();
    if (getLoadedDeductionInventory()) return;
    if (deductionInventoryPromise || typeof chrome?.runtime?.getURL !== 'function' || typeof fetch !== 'function') return;
    deductionInventoryPromise = Promise.resolve()
      .then(() => fetch(chrome.runtime.getURL('siafi-inventario-deducoes.json')))
      .then((response) => (response?.ok ? response.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.credores)) {
          deductionInventoryCache = data;
          if (state.snapshot && document.getElementById(ROOT_ID)) renderSummary();
        }
      })
      .catch(() => undefined);
  }
  function resolveGrossBaseValue(full, invoices) {
    const rules = getDeductionRules();
    if (!rules) return full?.val_nf || '';
    const direct = rules.centsFrom(full?.val_nf);
    if (direct !== null && direct > 0n) return direct;
    if (Array.isArray(invoices) && invoices.length > 0) {
      const parsed = invoices.map((inv) => rules.centsFrom(inv?.valor)).filter((c) => c !== null && c > 0n);
      if (parsed.length === invoices.length) return parsed.reduce((sum, c) => sum + c, 0n);
    }
    return null;
  }
  function createCompactCopyChip(label, copyValue, titleText) {
    const btn = createElement('button', 'suape-deduction-chip', label);
    btn.type = 'button';
    btn.title = titleText || `Copiar ${copyValue}`;
    btn.setAttribute('aria-label', titleText || `Copiar ${copyValue}`);
    btn.addEventListener('click', () => void copyText(copyValue, btn));
    return btn;
  }
  function appendConsolidatedDeduction(section, process, full, invoices, taxes) {
    const rules = getDeductionRules();
    const cnpj = String(process?.cpfCnpj || '').replace(/\D/g, '');
    if (!rules || cnpj.length !== 14) return;
    ensureLearnedDeductionStoreLoaded();
    const inventory = getLoadedDeductionInventory();
    const learnedStore = getLoadedLearnedDeductionStore();
    if (!inventory && !learnedStore) {
      ensureDeductionInventoryLoaded();
      return;
    }
    const baseCents = resolveGrossBaseValue(full, invoices);
    const campusUasg = state.authSession?.campusUasg || state.campusUasg || '';
    const plan = rules.resolveSupplierDeduction(inventory, cnpj, baseCents, { campusUasg, learnedStore });
    if (!plan) {
      if (!inventory) ensureDeductionInventoryLoaded();
      return;
    }

    const box = createElement('div', 'suape-deduction-box');
    const head = createElement('div', 'suape-deduction-header');
    const title = plan.codesOnly
      ? 'Possíveis deduções'
      : plan.mode === 'alternatives'
        ? 'Dedução (conferir objeto)'
        : 'Dedução consolidada';
    head.appendChild(createElement('span', 'suape-deduction-title', title));
    if (!plan.codesOnly) {
      if (plan.baseBr) {
        if (plan.inputIsNet && plan.basePlain) {
          head.appendChild(createCompactCopyChip(`Base R$ ${plan.baseBr}`, plan.basePlain, `Copiar base de cálculo (${plan.basePlain})`));
        } else {
          head.appendChild(createElement('span', 'suape-deduction-base', `Base R$ ${plan.baseBr}`));
        }
      } else if (plan.inputIsNet && plan.inputBr) {
        head.appendChild(createElement('span', 'suape-deduction-base', `A pagar R$ ${plan.inputBr}`));
      }
    }
    box.appendChild(head);

    if (plan.codesOnly) {
      box.appendChild(createElement('p', 'suape-deduction-note', 'Possibilidades históricas — base varia conforme os itens da fatura (pode haver mais de um código).'));
    }

    if (taxes?.optante_simples_nacional) {
      box.appendChild(createElement('p', 'suape-deduction-warn', 'Optante pelo Simples Nacional — conferir dispensa de retenção.'));
    }

    const list = createElement('div', 'suape-deduction-list');
    plan.items.forEach((item) => {
      const row = createElement('div', 'suape-deduction-item');
      const left = createElement('div', 'suape-deduction-codes');
      left.appendChild(createCompactCopyChip(`DARF ${item.code}`, item.code, `Copiar DARF ${item.code}`));
      if (item.nature) left.appendChild(createCompactCopyChip(`Nat. ${item.nature}`, item.nature, `Copiar natureza ${item.nature}`));

      const right = createElement('div', 'suape-deduction-amount');
      if (plan.codesOnly) {
        right.appendChild(createElement('span', 'suape-deduction-value', item.rateDisplay));
      } else {
        left.appendChild(createElement('span', 'suape-deduction-rate', item.rateDisplay));
        if (item.amountBr) {
          right.appendChild(createElement('span', 'suape-deduction-value', `R$ ${item.amountBr}`));
          const copyVal = createElement('button', 'suape-copy', '⧉');
          copyVal.type = 'button';
          copyVal.title = `Copiar valor da dedução ${item.code} (${item.amountPlain})`;
          copyVal.setAttribute('aria-label', `Copiar valor da dedução ${item.code}`);
          copyVal.addEventListener('click', () => void copyText(item.amountPlain, copyVal));
          right.appendChild(copyVal);
        } else {
          right.appendChild(createElement('span', 'suape-deduction-value', '—'));
        }
      }
      row.append(left, right);
      list.appendChild(row);
    });

    if (plan.inss) {
      const row = createElement('div', 'suape-deduction-item suape-deduction-inss');
      const left = createElement('div', 'suape-deduction-codes');
      left.appendChild(createCompactCopyChip(`INSS ${plan.inss.code}`, plan.inss.code, `Copiar código INSS ${plan.inss.code}`));
      left.appendChild(createElement('span', 'suape-deduction-rate', `${plan.inss.rateDisplay} ref.`));
      const right = createElement('div', 'suape-deduction-amount');
      if (plan.inss.amountBr) {
        right.appendChild(createElement('span', 'suape-deduction-value', `R$ ${plan.inss.amountBr}`));
        const copyVal = createElement('button', 'suape-copy', '⧉');
        copyVal.type = 'button';
        copyVal.title = `Copiar referência INSS (${plan.inss.amountPlain})`;
        copyVal.setAttribute('aria-label', 'Copiar referência INSS');
        copyVal.addEventListener('click', () => void copyText(plan.inss.amountPlain, copyVal));
        right.appendChild(copyVal);
      }
      row.append(left, right);
      list.appendChild(row);
    }

    box.appendChild(list);

    if (plan.mode === 'split' && plan.totalBr) {
      const totalRow = createElement('div', 'suape-deduction-total');
      const netLabel = plan.inputIsNet ? 'A pagar' : 'Líq.';
      const totalLabel = createElement(
        'span',
        '',
        `Total (${plan.totalRateDisplay}): R$ ${plan.totalBr}${plan.netBr ? ` · ${netLabel} R$ ${plan.netBr}` : ''}`,
      );
      const copyTotal = createElement('button', 'suape-copy', '⧉');
      copyTotal.type = 'button';
      copyTotal.title = `Copiar total retido (${plan.totalPlain})`;
      copyTotal.setAttribute('aria-label', 'Copiar total retido');
      copyTotal.addEventListener('click', () => void copyText(plan.totalPlain, copyTotal));
      totalRow.append(totalLabel, copyTotal);
      box.appendChild(totalRow);
    } else if (plan.mode === 'single' && plan.netBr) {
      const netRow = createElement('div', 'suape-deduction-total');
      netRow.appendChild(createElement('span', '', `Líquido estimado: R$ ${plan.netBr}`));
      box.appendChild(netRow);
    }

    section.appendChild(box);
  }

  function cleanText(value) { return value ? String(value).replace(/\s+/g, ' ').trim() : ''; }
  function normalizeDocumentReviewText(value) {
    return cleanText(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function classifyDocumentForAnalysis(title, documentType) {
    const normalized = `${normalizeDocumentReviewText(documentType)} ${normalizeDocumentReviewText(title)}`.trim();
    if (!normalized || /(?:termo de )?aprovacao\b|aprovacao do termo|aprovacao de termo/.test(normalized)) return null;
    if (/\banexo\b|\bminuta\b/.test(normalized) && !/termo de referencia|estudo tecnico preliminar/.test(normalized)) return null;
    if (normalized.includes('estudo tecnico preliminar') || /\betp\b/.test(normalized)) return 'etp';
    if (normalized.includes('termo de referencia') || /\btr\s*(?:n[ºo]?\s*)?\d/.test(normalized)) return 'tr';
    return null;
  }
  function getDocumentSource(link) {
    try {
      const url = new URL(link.getAttribute('href') || '', location.origin);
      const match = DOCUMENT_VIEWER_PATH.exec(url.pathname);
      if (!match || url.origin !== 'https://suap.ifrn.edu.br') return null;
      return { documentId: match[1], originalPath: `${url.pathname}?original=sim` };
    } catch { return null; }
  }
  function normalizeEmpenhos(values) {
    const numbers = []; const seen = new Set(); const visited = new WeakSet();
    const add = (number) => {
      const normalized = number.toUpperCase();
      if (!seen.has(normalized)) { seen.add(normalized); numbers.push(normalized); }
    };
    const visit = (value) => {
      if (value == null) return;
      if (Array.isArray(value)) { value.forEach((item) => visit(item)); return; }
      if (typeof value === 'object') {
        if (visited.has(value)) return; visited.add(value);
        const record = value;
        [record.numero, record.numeroEmpenho, record.numero_empenho, record.empenho, record.notaEmpenho, record.nota_empenho, record.ne, record.numeroNE, record.numero_ne, record.texto, record.value].forEach((candidate) => visit(candidate));
        return;
      }
      const raw = cleanText(value);
      if (!raw || raw === '[object Object]') return;
      const matches = Array.from(raw.matchAll(/(\d{4})\s*NE\s*(\d{6})/gi), (match) => `${match[1]}NE${match[2]}`);
      matches.forEach(add);
    };
    visit(values);
    return numbers;
  }
  function getProcessId() {
    const directMatch = location.pathname.match(/^\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)\/?$/);
    if (directMatch) return directMatch[1];

    const urlParams = new URLSearchParams(location.search);
    const paramId = urlParams.get('processo') || urlParams.get('processo_id') || urlParams.get('suapId');
    if (paramId && /^\d+$/.test(paramId)) return paramId;

    const processLink = document.querySelector('a[href*="/processo_eletronico/processo/"], a[href*="/processo_eletronico/visualizar_processo/"]');
    if (processLink) {
      const match = processLink.getAttribute('href')?.match(/\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)\/?/);
      if (match) return match[1];
    }

    if (document.referrer) {
      const refMatch = document.referrer.match(/\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)\/?/);
      if (refMatch) return refMatch[1];
    }

    return null;
  }
  function getProcessNumber() {
    const match = cleanText(document.body?.innerText || document.body?.textContent || '').match(/\b\d{5}\.\d{6}(?:[./])\d{4}-\d{2}\b/);
    return match?.[0] || state.snapshot?.process?.numProcesso || state.snapshot?.fallback?.processNumber || '';
  }
  function getProcessUrl() {
    const processPath = /^\/processo_eletronico\/(?:processo|visualizar_processo)\/\d+\/?$/;
    if (processPath.test(location.pathname)) return location.origin + location.pathname;
    try {
      const referrer = new URL(document.referrer || '');
      if (referrer.origin === 'https://suap.ifrn.edu.br' && processPath.test(referrer.pathname)) return referrer.origin + referrer.pathname;
    } catch {
      // O documento pode nao possuir referer quando aberto diretamente.
    }
    return location.origin + location.pathname;
  }
  function getProcessMappingKey(suapId = getProcessId()) {
    return suapId ? `${PROCESS_MAPPING_KEY_PREFIX}${suapId}` : '';
  }
  function getProcessCurrentStepKey(mappingId, suapId = getProcessId()) {
    if (!suapId) return '';
    const mid = mappingId || state.selectedMappingId || state.flow?.summary?.mappingId || 'default';
    return `${PROCESS_STEP_KEY_PREFIX}${suapId}:${mid}`;
  }
  function parseProcessRoute() {
    const containers = Array.from(document.querySelectorAll('#timeline > *, aside.right > *, aside > *, [id*="timeline"] > *, [class*="timeline"] > *'));
    const candidates = containers.length ? containers : Array.from(document.querySelectorAll('main div, main li, main article'));
    const events = []; const seen = new Set();
    candidates.forEach((element) => {
      const rawText = cleanText(element.textContent);
      if (!rawText || rawText.length > 320 || !/(recebido|encaminhado|enviado|distribu[ií]do|atribu[ií]do|movido|remetido)/i.test(rawText)) return;
      const key = rawText.toLowerCase(); if (seen.has(key)) return; seen.add(key);
      const match = rawText.match(/(?:recebido|encaminhado|enviado|distribu[ií]do|atribu[ií]do|movido|remetido)\s+(?:por|para|a|à)\s+(.+)/i);
      const unit = cleanText(match?.[1] || '').replace(/\s*[|·-]\s*\d{1,2}\/\d{1,2}\/\d{2,4}.*$/i, '').replace(/\s+às?\s+.*$/i, '').trim();
      events.push({ id: `route-${events.length + 1}`, label: rawText, unit: unit || undefined, rawText, order: events.length });
    });
    return events.slice(0, 100);
  }
  function getProcessStateKey(suapId = getProcessId()) {
    return suapId ? `${PROCESS_STATE_KEY_PREFIX}${suapId}` : '';
  }
  async function readPersistedProcessState() {
    const key = getProcessStateKey();
    if (!key) return null;
    let persisted = null;
    if (globalThis.sessionStorage) {
      try {
        const raw = globalThis.sessionStorage.getItem(key);
        if (raw) persisted = JSON.parse(raw);
      } catch {
        persisted = null;
      }
    }
    if (!persisted) persisted = await storageGet('session', key, null);
    return persisted?.suapId === getProcessId() ? persisted : null;
  }
  function persistProcessState() {
    const key = getProcessStateKey();
    if (!key) return;
    const persisted = {
      suapId: getProcessId(),
      snapshot: state.snapshot,
      syncStatus: state.syncStatus,
      activeTab: state.activeTab,
      collapsedSections: Array.from(state.collapsedSections || []),
      manualStepNodeId: state.manualStepNodeId || '',
      ...(state.hasFinanceSummary ? { financeSummary: state.financeSummary } : {}),
      ...(state.flow ? { flow: state.flow } : {}),
      ...(state.lcStatus ? { lcStatus: state.lcStatus } : {}),
      ...(state.beneficiaryDocs ? { beneficiaryDocs: state.beneficiaryDocs } : {}),
    };
    try {
      globalThis.sessionStorage?.setItem(key, JSON.stringify(persisted));
    } catch {
      // O cache e apenas uma otimizacao; a consulta continua funcionando sem ele.
    }
    void storageSet('session', { [key]: persisted });
    void storageSet('local', { [key]: persisted });
    syncProcessToRegistry();
  }

  function extractProcessDataFromPage() {
    const suapId = getProcessId();
    const processNumber = getProcessNumber();
    const result = {
      suapId: suapId || '',
      processNumber: processNumber || '',
      caixa: '',
      beneficiario: '',
      cpfCnpj: '',
      assunto: '',
      fields: [],
    };

    // Lê linhas do toolkit lateral se presentes
    document.querySelectorAll('.suape-data-row').forEach((row) => {
      const label = cleanText(row.firstElementChild?.textContent);
      const val = cleanText(row.querySelector('.suape-data-value')?.textContent);
      if (label && val && val !== '-') {
        result.fields.push({ label, value: val, category: 'Processo' });
        const l = label.toLowerCase();
        if (l.includes('beneficiário') || l.includes('beneficiario') || l === 'nome') result.beneficiario = val;
        if (l.includes('cpf') || l.includes('cnpj')) result.cpfCnpj = val;
        if (l.includes('assunto')) result.assunto = val;
        if (l.includes('caixa')) result.caixa = val;
      }
    });

    // Lê elementos e tabelas nativas do SUAP
    const elements = document.querySelectorAll('tr, dl, .field, .form-row, p, div');
    elements.forEach((el) => {
      const text = cleanText(el.textContent);
      if (!text || text.length > 300) return;

      if (!result.beneficiario && /(?:interessad[oa]s?|favorecid[oa]|fornecedor)\s*[:：]\s*([^\n\r]+)/i.test(text)) {
        const m = text.match(/(?:interessad[oa]s?|favorecid[oa]|fornecedor)\s*[:：]\s*([^\n\r]+)/i);
        const val = cleanText(m?.[1]).replace(/\s*(?:tipo|setor|data|assunto|status|cpf|cnpj).*$/i, '');
        if (val && val.length > 2 && val.length < 120) result.beneficiario = val;
      }

      if (!result.cpfCnpj) {
        const m = text.match(/(?:cpf|cnpj)\s*[:：]?\s*(\d{2,3}\.?\d{3}\.?\d{3}(?:[/-]\d{2,4})?-\d{2})/i) ||
                  text.match(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/);
        if (m?.[1] || m?.[0]) result.cpfCnpj = m[1] || m[0];
      }

      if (!result.assunto && /assunto\s*[:：]\s*([^\n\r]+)/i.test(text)) {
        const m = text.match(/assunto\s*[:：]\s*([^\n\r]+)/i);
        const val = cleanText(m?.[1]).replace(/\s*(?:interessado|setor|data|status|tipo).*$/i, '');
        if (val && val.length > 3 && val.length < 250) result.assunto = val;
      }

      if (!result.caixa && /caixa\s*[:：]\s*([^\n\r]+)/i.test(text)) {
        const m = text.match(/caixa\s*[:：]\s*([^\n\r]+)/i);
        if (m?.[1]) result.caixa = cleanText(m[1]).substring(0, 60);
      }
    });

    // "Dados gerais" do SUAP usam <dt>Rótulo</dt><dd>Valor</dd>, sem dois-pontos.
    if (!result.assunto) result.assunto = readDefinitionField('Assunto').slice(0, 250);
    result.tipoProcesso = readDefinitionField('Tipo').slice(0, 200);

    return result;
  }
  function findDefinitionValue(label) {
    const wanted = normalizeDocumentReviewText(label);
    const term = Array.from(document.querySelectorAll('dt')).find((dt) => normalizeDocumentReviewText(dt.textContent) === wanted);
    const value = term?.nextElementSibling;
    return value?.tagName === 'DD' ? value : null;
  }
  // Texto do <dd> sem os botões que a extensão insere nele.
  function definitionValueText(value) {
    if (!value) return '';
    const copy = value.cloneNode(true);
    copy.querySelectorAll(`.${PAGE_COPY_BUTTON_CLASS}`).forEach((button) => button.remove());
    return cleanText(copy.textContent);
  }
  function readDefinitionField(label) {
    return definitionValueText(findDefinitionValue(label));
  }

  // Botões de copiar no próprio SUAP: número do processo no título da página e campos dos "Dados gerais".
  const PAGE_COPY_BUTTON_CLASS = 'siages-page-copy';
  const PAGE_COPY_FIELDS = ['Assunto'];
  const PROCESS_TITLE_PATTERN = /^Processo\s+(\d{5}\.\d{6}[./]\d{4}-\d{2})\b/i;
  function createPageCopyButton(label, readValue) {
    const button = createElement('button', PAGE_COPY_BUTTON_CLASS, '⧉');
    button.type = 'button';
    button.title = `Copiar ${label} (SIAGES)`;
    button.setAttribute('aria-label', `Copiar ${label}`);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      void copyText(readValue(), button);
    });
    return button;
  }
  // O número é envolvido junto com o botão num <span> sem quebra de linha, no mesmo nó de texto do título:
  // assim o botão fica colado ao número sem depender do layout (flex, colunas) que o SUAP dá ao cabeçalho.
  function installProcessTitleCopyButton() {
    const heading = Array.from(document.querySelectorAll('h1, h2'))
      .find((item) => PROCESS_TITLE_PATTERN.test(definitionValueText(item)));
    if (!heading || heading.querySelector(`.${PAGE_COPY_BUTTON_CLASS}`)) return;
    const number = definitionValueText(heading).match(PROCESS_TITLE_PATTERN)?.[1];
    if (!number) return;
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    let textNode = walker.nextNode();
    while (textNode && !textNode.nodeValue.includes(number)) textNode = walker.nextNode();
    if (!textNode) return;
    const numberNode = textNode.splitText(textNode.nodeValue.indexOf(number));
    numberNode.splitText(number.length);
    const wrapper = createElement('span', 'siages-page-copy-inline');
    numberNode.parentNode.insertBefore(wrapper, numberNode);
    wrapper.append(numberNode, createPageCopyButton('número do processo', () => number));
  }
  function installPageCopyButtons() {
    installProcessTitleCopyButton();
    PAGE_COPY_FIELDS.forEach((label) => {
      const value = findDefinitionValue(label);
      if (!value || value.querySelector(`.${PAGE_COPY_BUTTON_CLASS}`) || !definitionValueText(value)) return;
      value.appendChild(createPageCopyButton(label.toLowerCase(), () => definitionValueText(value)));
    });
  }

  // Momento em que esta página de processo foi aberta; base da ordem do Alt+V (mais recente primeiro).
  const PAGE_OPENED_AT = Date.now();

  function syncProcessToRegistry() {
    const suapId = getProcessId();
    const processNumber = getProcessNumber();
    if (!suapId && !processNumber) return;

    const pageData = extractProcessDataFromPage();
    const process = state.snapshot?.process || {
      suapId: suapId || '',
      numProcesso: processNumber || '',
      caixa: pageData.caixa || '',
      beneficiario: pageData.beneficiario || '',
      cpfCnpj: pageData.cpfCnpj || '',
      assunto: pageData.assunto || '',
    };

    const payload = {
      suapId: suapId || '',
      processNumber: processNumber || '',
      process,
      fields: pageData.fields || [],
      title: document.title,
      url: location.href,
      openedAt: PAGE_OPENED_AT,
    };

    if (globalThis.chrome?.runtime?.sendMessage) {
      try {
        chrome.runtime.sendMessage({
          source: 'suape-process-registry',
          type: 'register-process',
          payload,
        }, () => {
          if (chrome.runtime?.lastError) {
            // Ignora canal fechado
          }
        });
      } catch {
        // Ignora erro
      }
    }

    if (globalThis.chrome?.storage?.local?.set && suapId) {
      try {
        chrome.storage.local.get('suape_active_processes', (stored) => {
          const map = stored?.suape_active_processes || {};
          map['tab_suap_' + suapId] = {
            openedAt: PAGE_OPENED_AT,
            suapId,
            processNumber: processNumber || `Processo #${suapId}`,
            process,
            fields: pageData.fields || [],
            url: location.href,
            title: document.title,
            updatedAt: Date.now(),
            activeAt: Date.now(),
          };
          chrome.storage.local.set({ suape_active_processes: map });
        });
      } catch {
        // Ignora
      }
    }
  }
  async function restorePersistedProcessState() {
    const persisted = await readPersistedProcessState();
    if (!persisted) return false;
    if (persisted.snapshot) state.snapshot = persisted.snapshot;
    if (persisted.syncStatus?.stage && persisted.syncStatus?.message) state.syncStatus = persisted.syncStatus;
    if (['success', 'incomplete_extraction'].includes(state.snapshot?.process?.status) && state.syncStatus.stage === 'checking') {
      state.syncStatus = { stage: 'ready', message: 'Dados do processo atualizados.' };
    }
    if (typeof persisted.activeTab === 'string') state.activeTab = persisted.activeTab;
    if (typeof persisted.manualStepNodeId === 'string') state.manualStepNodeId = persisted.manualStepNodeId;
    if (Array.isArray(persisted.collapsedSections)) {
      state.collapsedSections = new Set(persisted.collapsedSections);
    }
    if (Object.prototype.hasOwnProperty.call(persisted, 'financeSummary')) {
      state.financeSummary = persisted.financeSummary;
      state.hasFinanceSummary = true;
      window.__siagesLatestFinanceSummary = persisted.financeSummary;
    }
    if (persisted.flow) { state.flow = persisted.flow; state.mappings = persisted.flow.mappings || []; }
    if (persisted.lcStatus?.stage && persisted.lcStatus?.suapId === getProcessId()) state.lcStatus = persisted.lcStatus;
    if (persisted.beneficiaryDocs?.suapId === getProcessId()) state.beneficiaryDocs = persisted.beneficiaryDocs;
    const storedCustom = await storageGet('local', 'siages_custom_process_mappings', null);
    if (Array.isArray(storedCustom) && storedCustom.length > 0) {
      state.customMappings = storedCustom;
    }
    return Boolean(state.snapshot || state.hasFinanceSummary);
  }
  function storageGet(area, key, fallback) {
    return new Promise((resolve) => {
      const storage = globalThis.chrome?.storage?.[area];
      if (!storage?.get) return resolve(fallback);
      storage.get(key, (stored) => resolve(stored?.[key] ?? fallback));
    });
  }
  function storageSet(area, values) {
    return new Promise((resolve) => {
      const storage = globalThis.chrome?.storage?.[area];
      if (!storage?.set) return resolve();
      storage.set(values, resolve);
    });
  }
  function storageRemove(area, key) {
    return new Promise((resolve) => {
      const storage = globalThis.chrome?.storage?.[area];
      if (!storage?.remove) return resolve();
      storage.remove(key, resolve);
    });
  }
  function applyStepOverrideToSummary(summary, manualNodeId) {
    if (!summary?.steps?.length) return;
    if (!manualNodeId) {
      summary.isManualCurrentStep = false;
      return;
    }
    const targetIndex = summary.steps.findIndex((s) => s.nodeId === manualNodeId);
    if (targetIndex < 0) return;

    summary.isManualCurrentStep = true;
    summary.currentNodeId = manualNodeId;
    summary.nextNodeId = summary.steps[targetIndex + 1]?.nodeId;
    summary.note = undefined;

    summary.steps.forEach((step, index) => {
      if (index < targetIndex) {
        step.status = 'completed';
      } else if (index === targetIndex) {
        step.status = 'current';
      } else if (index === targetIndex + 1) {
        step.status = 'next';
      } else {
        step.status = 'pending';
      }
    });
  }
  function selectManualCurrentStep(nodeId) {
    const summary = state.flow?.summary;
    if (!summary) return;
    if (state.manualStepNodeId === nodeId) {
      resetManualCurrentStep();
      return;
    }
    state.manualStepNodeId = nodeId;
    const key = getProcessCurrentStepKey(summary.mappingId);
    if (key) {
      void storageSet('local', { [key]: state.manualStepNodeId });
    }
    applyStepOverrideToSummary(summary, state.manualStepNodeId);
    persistProcessState();
    renderSummary();
    restartBridge();
  }
  function resetManualCurrentStep() {
    const summary = state.flow?.summary;
    state.manualStepNodeId = '';
    if (summary) {
      const key = getProcessCurrentStepKey(summary.mappingId);
      if (key) void storageRemove('local', key);
    }
    persistProcessState();
    restartBridge();
  }
  function showAutomationFeedback(message, isSuccess = true) {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    let toast = root.querySelector('.suape-automation-toast');
    if (!toast) {
      toast = createElement('div', 'suape-automation-toast');
      root.appendChild(toast);
    }
    toast.textContent = message;
    toast.dataset.state = isSuccess ? 'success' : 'info';
    toast.classList.add('suape-toast-visible');
    if (toast._timer) clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      toast.classList.remove('suape-toast-visible');
    }, 3500);
  }
    function openTabSafe(rawUrl) {
    let fullUrl = rawUrl;
    try {
      fullUrl = new URL(rawUrl, window.location.origin).href;
    } catch (_) {}

    if (globalThis.chrome?.runtime?.sendMessage) {
      try {
        chrome.runtime.sendMessage({
          source: 'suape-process-document',
          type: 'open-tab',
          url: fullUrl,
        }, (response) => {
          if (chrome.runtime.lastError || !response?.ok) {
            try {
              window.open(fullUrl, '_blank', 'noopener,noreferrer');
            } catch (_) {}
          }
        });
        return;
      } catch (_) {}
    }

    try {
      window.open(fullUrl, '_blank', 'noopener,noreferrer');
    } catch (_) {}
  }
  async function triggerStepAutomation(step, summary, button, chosenAutomation) {
    if (button) {
      button.classList.add('suape-flow-step-check-active');
      setTimeout(() => button.classList.remove('suape-flow-step-check-active'), 800);
    }

        let automation = chosenAutomation || step.automation;
    if (!automation && Array.isArray(state.customMappings)) {
      const activeMappingId = summary?.mappingId || state.selectedMappingId || 'liquidacao-pagamento-bolsas';
      const foundMapping = state.customMappings.find((m) => m.id === activeMappingId || m.code === activeMappingId);
      const foundNode = foundMapping?.nodes?.find((n) => n.id === step.nodeId || n.code === step.code);
      const foundAutomations = Array.isArray(foundNode?.automations) ? foundNode.automations : (foundNode?.automation ? [foundNode.automation] : []);
      if (foundAutomations.length) {
        automation = foundAutomations.find((item) => item && item.enabled) || foundAutomations[0];
      }
    }
    const process = state.snapshot?.process;
    const fallback = state.snapshot?.fallback;
    const full = process?.dadosCompletos || {};

    const suapId = process?.suapId || fallback?.suapId || getProcessId();
    const processNumber = process?.numProcesso || fallback?.processNumber || getProcessNumber();
    const beneficiario = process?.beneficiario || '';
    const cpfCnpj = process?.cpfCnpj || '';
    const assunto = process?.assunto || '';
    const valor = full?.val_nf || '';
    const contrato = process?.contrato || full?.contrato_numero || '';
    const empenhosList = normalizeEmpenhos(full?.empenhos);
    const empenho = empenhosList[0] || '';

    const replacePlaceholders = (template) => {
      if (!template || typeof template !== 'string') return '';
      return template
        .replace(/\{suapId\}/gi, suapId)
        .replace(/\{processNumber\}/gi, processNumber)
        .replace(/\{numProcesso\}/gi, processNumber)
        .replace(/\{beneficiario\}/gi, beneficiario)
        .replace(/\{cpfCnpj\}/gi, cpfCnpj)
        .replace(/\{assunto\}/gi, assunto)
        .replace(/\{valor\}/gi, valor)
        .replace(/\{etapa\}/gi, step.title)
        .replace(/\{contrato\}/gi, contrato)
        .replace(/\{empenho\}/gi, empenho);
    };

    const advanceToNextStep = () => {
      if (!summary?.steps?.length) return false;
      const currentIndex = summary.steps.findIndex((s) => s.nodeId === step.nodeId);
      if (currentIndex >= 0 && currentIndex < summary.steps.length - 1) {
        const nextNodeId = summary.steps[currentIndex + 1].nodeId;
        selectManualCurrentStep(nextNodeId);
        return true;
      }
      return false;
    };

    const frame = document.getElementById(BRIDGE_FRAME_ID);
    if (frame?.contentWindow) {
      frame.contentWindow.postMessage({
        source: 'siages-suap-extension',
        type: 'siages:suap-step-automation-triggered',
        version: 1,
        payload: { suapId, stepId: step.nodeId, stepTitle: step.title, automation },
      }, SIAGES_ORIGIN);
    }

    if (!automation || !automation.enabled) {
      const advanced = advanceToNextStep();
      showAutomationFeedback(advanced ? `Etapa "${step.title}" concluída (sem automação vinculada). Avançado para a próxima etapa.` : `Etapa final "${step.title}" concluída (sem automação vinculada)!`, false);
      return;
    }

    const action = automation.action || 'advance_step';
    let feedback = automation.feedbackMessage;

    if (action === 'advance_step') {
      const advanced = advanceToNextStep();
      if (!feedback) {
        feedback = advanced
          ? `Etapa "${step.title}" concluída. Avançado para a próxima etapa.`
          : `Etapa final "${step.title}" concluída!`;
      }
    } else if (action === 'open_url') {
      const targetUrl = replacePlaceholders(automation.targetUrl);
      if (targetUrl) {
        openTabSafe(targetUrl);
      }
      if (automation.autoAdvanceStep !== false) {
        advanceToNextStep();
      }
      if (!feedback) feedback = targetUrl ? 'Sistema aberto em nova aba.' : 'Automação executada.';
    } else if (action === 'copy_text') {
      const textToCopy = replacePlaceholders(automation.templateText);
      if (textToCopy) {
        await copyText(textToCopy, button);
      }
      if (automation.autoAdvanceStep) {
        advanceToNextStep();
      }
      if (!feedback) feedback = 'Texto da etapa copiado para a área de transferência!';
    } else if (action === 'suap_document') {
      const docType = cleanText(automation.documentType || 'despacho').toLowerCase();
      const subject = encodeURIComponent(replacePlaceholders(automation.title || `Documento - ${step.title}`));
      const createUrl = `/documento_eletronico/adicionar_documento/?tipo=${encodeURIComponent(docType)}&assunto=${subject}`;
      openTabSafe(createUrl);
      if (automation.autoAdvanceStep) {
        advanceToNextStep();
      }
      if (!feedback) feedback = 'Iniciada a criação do documento no SUAP.';
    } else if (action === 'suap_upload_document') {
      const tipoConferencia = cleanText(automation.tipoConferencia || 'Cópia Simples');
      const tipoDocumento = cleanText(automation.tipoDocumento || 'Liquidação');
      const assuntoFilled = cleanText(replacePlaceholders(automation.assunto || 'Liquidação'));
      const uploadPayload = {
        source: 'siages',
        version: 1,
        action: 'suap_upload_document',
        suapId,
        processNumber,
        tipoConferencia,
        tipoDocumento,
        assunto: assuntoFilled,
      };
      const hashPayload = encodeURIComponent(JSON.stringify(uploadPayload));
      try {
        sessionStorage.setItem('siagesUploadPendingV1', JSON.stringify({
          payload: uploadPayload,
          createdAt: Date.now(),
        }));
        localStorage.setItem('siagesUploadPendingV1', JSON.stringify({
          payload: uploadPayload,
          createdAt: Date.now(),
        }));
        if (globalThis.chrome?.storage?.local) {
          globalThis.chrome.storage.local.set({ siagesUploadPendingV1: uploadPayload });
        }
      } catch (_) {}

      const relativeUploadUrl = `/processo_eletronico/documento_upload/${encodeURIComponent(suapId)}/#siagesUpload=${hashPayload}`;
      let fullUploadUrl = relativeUploadUrl;
      try {
        fullUploadUrl = new URL(relativeUploadUrl, window.location.origin).href;
      } catch (_) {}

      if (typeof window.__siagesSuapUploadTestNavigate === 'function') {
        window.__siagesSuapUploadTestNavigate(fullUploadUrl, uploadPayload);
      } else {
        openTabSafe(fullUploadUrl);
      }
      if (automation.autoAdvanceStep !== false) {
        advanceToNextStep();
      }
      if (!feedback) feedback = 'Página de upload aberta e campos preparados no SUAP!';
    } else if (action === 'custom_webhook') {
      const webhookUrl = replacePlaceholders(automation.targetUrl);
      if (webhookUrl) {
        try {
          await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: 'siages-suap-extension',
              suapId,
              processNumber,
              beneficiario,
              cpfCnpj,
              step: step.title,
              stepCode: step.code,
              timestamp: new Date().toISOString(),
            }),
          });
        } catch {
          // Ignora falha de rede em webhook externo
        }
      }
      if (automation.autoAdvanceStep) {
        advanceToNextStep();
      }
      if (!feedback) feedback = 'Webhook disparado com sucesso!';
    }

    showAutomationFeedback(feedback || 'Automação concluída com sucesso!');
  }
  function isExtensionContextInvalidated(error) {
    return String(error?.message || error || '').toLowerCase().includes('extension context invalidated');
  }
  function formatAuthError(error) {
    if (isExtensionContextInvalidated(error)) return 'A extens\u00e3o foi atualizada. Recarregue a p\u00e1gina do SUAP e tente novamente.';
    return error instanceof Error ? error.message : 'Falha na autenticacao.';
  }
  function isSectionCollapsed(sectionId) {
    return state.collapsedSections ? state.collapsedSections.has(sectionId) : false;
  }
  function toggleSectionCollapsed(sectionId, isCollapsed) {
    if (!state.collapsedSections) state.collapsedSections = new Set();
    if (isCollapsed) {
      state.collapsedSections.add(sectionId);
    } else {
      state.collapsedSections.delete(sectionId);
    }
    persistProcessState();
    void storageSet('local', { [SECTIONS_COLLAPSED_KEY]: Array.from(state.collapsedSections) });
  }
  async function getExtensionSession() {
    if (!globalThis.SiagesExtensionAuth?.getSession) throw new Error('O serviço de autenticação da extensão não está disponível.');
    const session = await globalThis.SiagesExtensionAuth.getSession();
    if (!session?.accessToken) throw new Error('Entre no SIAGES pela aba Configurações.');
    return session;
  }
  function buildContext(session) {
    const suapId = getProcessId();
    if (!suapId) return null;
    const pageData = extractProcessDataFromPage();
    return {
      source: 'siages-suap-extension', type: 'siages:suap-process-context', version: 1,
      payload: {
        suapId, processNumber: getProcessNumber(), processUrl: getProcessUrl(),
        assunto: pageData.assunto || '',
        tipoProcesso: pageData.tipoProcesso || '',
        beneficiario: pageData.beneficiario || '',
        cpfCnpj: pageData.cpfCnpj || '',
        caixa: pageData.caixa || '',
        route: {
          events: parseProcessRoute(),
          assunto: pageData.assunto || '',
          ...(state.selectedMappingId ? { selectedMappingId: state.selectedMappingId } : {}),
          ...(state.manualStepNodeId ? { manualCurrentStepNodeId: state.manualStepNodeId } : {}),
        },
        ...(session ? { extensionSession: { accessToken: session.accessToken, ...(session.expiresAt ? { expiresAt: session.expiresAt } : {}), ...(session.campusUasg ? { campusUasg: session.campusUasg } : (state.campusUasg ? { campusUasg: state.campusUasg } : {})) } } : {}),
        ...(despachoModelo ? { despachoModelo } : {}),
        ...(customDespachoModels.length ? { despachoCustomModelos: customDespachoModels } : {}),
        ...(state.reextractRequested ? { refazerExtracao: true } : {}),
      },
    };
  }
  function isSiagesFrameMessage(event, frame, type) {
    return event.origin === SIAGES_ORIGIN && event.source === frame.contentWindow && event.data?.source === 'siages' && event.data?.type === type && event.data?.version === 1;
  }
  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }
  function normalizeSnippetKey(value) {
    const compact = String(value || '').trim().replace(/\s+/g, '');
    if (!compact) return '';
    return `${compact.startsWith('/') ? '' : '/'}${compact}`.toLowerCase();
  }
  function formatCurrency(value) { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0); }
  function formatDate(value) {
    if (!value) return '';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? String(value).slice(0, 10) : parsed.toLocaleDateString('pt-BR');
  }
  function copyText(value, button) {
    const text = String(value ?? '');
    const done = () => {
      const previous = button.textContent;
      button.textContent = '✓';
      window.setTimeout(() => { button.textContent = previous; }, 1200);
    };
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(done);
    const textarea = document.createElement('textarea');
    textarea.value = text; textarea.style.position = 'fixed'; textarea.style.opacity = '0';
    document.body.appendChild(textarea); textarea.select(); document.execCommand('copy'); textarea.remove(); done();
    return Promise.resolve();
  }

  function findToolkitHost() {
    const directAside = document.querySelector('aside.right, .right-col, aside[class*="right"]');
    if (directAside) return directAside;
    const candidates = Array.from(document.querySelectorAll('aside, .right-col, [class*="right"], [id*="right"], section, article, .box, .card, .panel'));
    let best = null; let bestScore = -1;
    candidates.forEach((element) => {
      const text = cleanText(element.textContent).toLowerCase();
      let score = 0;
      if (text.includes('recebido por')) score += 80;
      if (text.includes('encaminhado por')) score += 70;
      if (text.includes('registro de ações') || text.includes('registro de acoes')) score += 35;
      const rect = element.getBoundingClientRect?.();
      if (rect?.width > 200 && rect.width < 600) score += 20;
      if (rect?.left > innerWidth * .45) score += 20;
      if (score > bestScore) { best = element; bestScore = score; }
    });
    if (bestScore > 0 && best) {
      const parentAside = best.closest('aside.right, aside, .right-col, [class*="right"]');
      return parentAside || best;
    }
    return document.querySelector('main, #content, .content, #main, [role="main"]') || document.body;
  }

  function buildShell(compactCollapsible = isCompactCollapsiblePage()) {
    const root = document.createElement('section');
    root.id = ROOT_ID;
    root.dataset.theme = state.theme;
    root.dataset.scanned = String(compactCollapsible);
    root.dataset.collapsed = String(compactCollapsible ? state.collapsed : false);
    root.dataset.maximized = 'false';
    root.setAttribute('aria-label', 'SIAGES - ferramentas do processo');
    const collapseLabel = state.collapsed ? 'Expandir painel' : 'Minimizar painel';
    const collapseIcon = state.collapsed ? '+' : '−';
    const scannedHeaderHtml = compactCollapsible
      ? `
        <header class="suape-header">
          <div class="suape-brand">
            <div class="suape-brand-row">
              <strong class="suape-brand-title">SIAGES</strong>
              <div class="suape-header-actions">
                <button type="button" class="suape-icon-button" data-action="collapse" aria-label="${collapseLabel}" title="${collapseLabel}">${collapseIcon}</button>
              </div>
            </div>
          </div>
        </header>`
      : '';
    root.innerHTML = `
      <div class="suape-shell">${scannedHeaderHtml}
        <div class="suape-panels">
          <section class="suape-panel" data-panel="summary" data-active="true"></section>
        </div>
      </div>`;
    root.querySelector('[data-action="collapse"]')?.addEventListener('click', toggleCollapsed);
    return root;
  }
  function selectTab(tab) {
    state.activeTab = tab || 'summary';
    const root = document.getElementById(ROOT_ID);
    const panelEl = root?.querySelector('[data-panel="summary"]');
    if (panelEl) panelEl.dataset.active = 'true';
    persistProcessState();
  }
  function getSuapThemeApi() {
    return globalThis.SiagesSuapTheme || null;
  }
  function detectCurrentSuapTheme(hostEl = null) {
    const api = getSuapThemeApi();
    if (!api?.detectSuapTheme) return null;
    try {
      return api.detectSuapTheme({ hostEl });
    } catch {
      return null;
    }
  }
  function getThemedTargets(extraTargets = []) {
    const targets = [];
    const root = document.getElementById(ROOT_ID);
    if (root) targets.push(root);
    document.querySelectorAll('.siages-suap-document-ai-slot').forEach((slot) => targets.push(slot));
    const bdocsModal = document.getElementById(BENEFICIARY_DOCS_MODAL_ID);
    if (bdocsModal) targets.push(bdocsModal);
    extraTargets.forEach((el) => { if (el && !targets.includes(el)) targets.push(el); });
    return targets;
  }
  // O painel sempre segue o tema do SUAP; o modo escuro só vale quando o tema não é detectado.
  function applyToolkitTheme(extraTargets = [], hostEl = null) {
    const api = getSuapThemeApi();
    state.detectedSuapTheme = detectCurrentSuapTheme(hostEl);
    const targets = getThemedTargets(extraTargets);
    if (api?.applyToToolkit) {
      const overrideMode = state.detectedSuapTheme?.detected ? 'auto' : 'dark';
      state.theme = api.applyToToolkit(targets, state.detectedSuapTheme, { overrideMode });
      syncDispatchModalTheme();
      return state.theme;
    }
    state.theme = 'dark';
    targets.forEach((el) => {
      el.dataset.theme = state.theme;
      delete el.dataset.suapTheme;
    });
    syncDispatchModalTheme();
    return state.theme;
  }
  function getModalSurfaceBackground() {
    if (state.detectedSuapTheme?.detected && state.detectedSuapTheme.tokens?.surface) {
      return state.detectedSuapTheme.tokens.surface;
    }
    return state.theme === 'light' ? '#ffffff' : '#18181b';
  }
  function getDispatchThemePayload() {
    const detected = state.detectedSuapTheme?.detected ? state.detectedSuapTheme : detectCurrentSuapTheme();
    const tokens = detected?.detected ? detected.tokens : null;
    const mode = detected?.detected
      ? detected.mode
      : (state.theme === 'light' ? 'light' : 'dark');
    if (!tokens) return { mode };
    const pickHex = (value) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : undefined);
    const primary = pickHex(tokens.primaryStrong) || pickHex(tokens.primary);
    return {
      mode,
      ...(pickHex(tokens.bg) ? { bg: pickHex(tokens.bg) } : {}),
      ...(pickHex(tokens.surface) ? { surface: pickHex(tokens.surface) } : {}),
      ...(pickHex(tokens.surface2) ? { surface2: pickHex(tokens.surface2) } : {}),
      ...(pickHex(tokens.border) ? { border: pickHex(tokens.border) } : {}),
      ...(pickHex(tokens.text) ? { text: pickHex(tokens.text) } : {}),
      ...(pickHex(tokens.muted) ? { muted: pickHex(tokens.muted) } : {}),
      ...(primary ? { primary } : {}),
      ...(pickHex(tokens.onPrimary) ? { onPrimary: pickHex(tokens.onPrimary) } : {}),
      ...(pickHex(tokens.danger) ? { danger: pickHex(tokens.danger) } : {}),
    };
  }
  function syncDispatchModalTheme() {
    const overlay = document.getElementById(MODAL_ID);
    if (!overlay) return;
    const panel = overlay.firstElementChild;
    const frame = document.getElementById(IFRAME_ID);
    const themePayload = getDispatchThemePayload();
    const tokens = state.detectedSuapTheme?.detected ? state.detectedSuapTheme.tokens : null;
    overlay.style.background = tokens?.backdrop || (themePayload.mode === 'light' ? 'rgba(15,23,42,.55)' : 'rgba(0,0,0,.72)');
    if (panel) {
      panel.dataset.theme = themePayload.mode;
      panel.style.background = themePayload.surface || getModalSurfaceBackground();
      panel.style.border = `1px solid ${themePayload.border || (themePayload.mode === 'light' ? '#d9e2dd' : '#3f3f46')}`;
      panel.style.boxShadow = tokens?.shadow || (themePayload.mode === 'light'
        ? '0 20px 45px -10px rgba(15,23,42,.25)'
        : '0 25px 50px -12px rgba(0,0,0,.55)');
    }
    if (frame?.contentWindow) {
      frame.contentWindow.postMessage({
        source: 'siages-suap-extension',
        type: 'siages:suap-dispatch-theme',
        version: 1,
        payload: themePayload,
      }, SIAGES_ORIGIN);
    }
  }
  async function toggleCollapsed() {
    state.collapsed = !state.collapsed;
    if (state.collapsed && state.maximized) { state.maximized = false; }
    const root = document.getElementById(ROOT_ID);
    if (root) {
      root.dataset.collapsed = String(state.collapsed);
      root.dataset.maximized = String(state.maximized);
      const button = root.querySelector('[data-action="collapse"]');
      if (button) {
        button.textContent = state.collapsed ? '+' : '−';
        button.setAttribute('aria-label', state.collapsed ? 'Expandir painel' : 'Minimizar painel');
        button.setAttribute('title', state.collapsed ? 'Expandir painel' : 'Minimizar painel');
      }
      const maxButton = root.querySelector('[data-action="maximize"]');
      if (maxButton) {
        maxButton.textContent = state.maximized ? '🗗' : '⛶';
        maxButton.setAttribute('aria-label', state.maximized ? 'Restaurar tamanho' : 'Maximizar painel');
        maxButton.setAttribute('title', state.maximized ? 'Restaurar tamanho' : 'Maximizar painel');
      }
    }
    if (root?.dataset.scanned !== 'true' && !isCompactCollapsiblePage()) {
      await storageSet('local', { [COLLAPSED_KEY]: state.collapsed });
    }
  }
  function toggleMaximized() {
    state.maximized = !state.maximized;
    if (state.maximized && state.collapsed) { state.collapsed = false; }
    if (!state.maximized && state.activeTab === 'shortcuts') { selectTab('summary'); }
    const root = document.getElementById(ROOT_ID);
    if (root) {
      root.dataset.maximized = String(state.maximized);
      root.dataset.collapsed = String(state.collapsed);
      const collapseButton = root.querySelector('[data-action="collapse"]');
      if (collapseButton) {
        collapseButton.textContent = state.collapsed ? '+' : '−';
        collapseButton.setAttribute('aria-label', state.collapsed ? 'Expandir painel' : 'Minimizar painel');
        collapseButton.setAttribute('title', state.collapsed ? 'Expandir painel' : 'Minimizar painel');
      }
      const maxButton = root.querySelector('[data-action="maximize"]');
      if (maxButton) {
        maxButton.textContent = state.maximized ? '🗗' : '⛶';
        maxButton.setAttribute('aria-label', state.maximized ? 'Restaurar tamanho' : 'Maximizar painel');
        maxButton.setAttribute('title', state.maximized ? 'Restaurar tamanho' : 'Maximizar painel');
      }
      const shortcutsTab = root.querySelector('.suape-tab[data-tab="shortcuts"]');
      if (shortcutsTab) {
        shortcutsTab.style.setProperty('display', state.maximized ? 'flex' : 'none', 'important');
      }
    }
  }
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.maximized) { toggleMaximized(); }
  });

  function panel(name) { return document.querySelector(`#${ROOT_ID} [data-panel="${name}"]`); }
  function appendCopyRow(container, label, value, mono = false, copyDigits = false) {
    if (value == null || cleanText(value) === '' || cleanText(value) === '-') return;
    const row = createElement('div', `suape-data-row${copyDigits ? ' suape-data-row-with-digits-copy' : ''}`);
    const labelElement = createElement('span', '', label);
    const valueElement = createElement('span', `suape-data-value${mono ? ' suape-mono' : ''}`, String(value));
    const button = createElement('button', 'suape-copy', '⧉');
    button.type = 'button'; button.title = `Copiar ${label}`; button.setAttribute('aria-label', `Copiar ${label}`);
    button.addEventListener('click', () => void copyText(value, button));
    row.append(labelElement, valueElement, button);
    if (copyDigits) {
      const digitsButton = createElement('button', 'suape-copy', '⧉');
      digitsButton.type = 'button';
      digitsButton.title = `Copiar ${label} sem pontuação`;
      digitsButton.setAttribute('aria-label', `Copiar ${label} sem pontuação`);
      digitsButton.addEventListener('click', () => void copyText(String(value).replace(/\D/g, ''), digitsButton));
      row.appendChild(digitsButton);
    }
    container.appendChild(row);
  }
  function appendSection(container, title, rows) {
    const sectionId = 'suape-sec-' + cleanText(title).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
    const isCollapsed = isSectionCollapsed(sectionId);
    const section = createElement('section', 'suape-section');
    if (isCollapsed) section.classList.add('suape-section-collapsed');

    const header = createElement('button', 'suape-section-header');
    header.type = 'button';
    header.setAttribute('aria-expanded', String(!isCollapsed));
    header.setAttribute('aria-controls', `${sectionId}-body`);

    const titleSpan = createElement('span', 'suape-section-title', title);
    const chevron = createElement('span', 'suape-section-chevron', isCollapsed ? '▸' : '▾');
    header.append(titleSpan, chevron);

    const body = createElement('div', 'suape-section-body');
    body.id = `${sectionId}-body`;
    if (isCollapsed) body.style.display = 'none';

    rows(body);

    header.addEventListener('click', () => {
      const currentlyCollapsed = body.style.display === 'none';
      const nextCollapsed = !currentlyCollapsed;
      body.style.display = nextCollapsed ? 'none' : 'block';
      header.setAttribute('aria-expanded', String(!nextCollapsed));
      chevron.textContent = nextCollapsed ? '▸' : '▾';
      section.classList.toggle('suape-section-collapsed', nextCollapsed);
      toggleSectionCollapsed(sectionId, nextCollapsed);
    });

    if (body.children.length > 0) {
      section.append(header, body);
      container.appendChild(section);
    }
  }
  function renderSyncStatus(container) {
    // Com tudo atualizado o aviso some; ele só aparece enquanto sincroniza ou quando há erro.
    if (state.syncStatus.stage === 'ready' && !state.syncStatus.retryable) return;
    const status = createElement('div', 'suape-status', state.syncStatus.message);
    status.dataset.stage = state.syncStatus.stage;
    if (state.syncStatus.retryable) {
      const retry = createElement('button', 'suape-button suape-button-secondary', 'Tentar novamente');
      retry.type = 'button'; retry.addEventListener('click', retrySync); status.appendChild(retry);
    }
    container.appendChild(status);
  }
  function isSuperAdminSession(session) {
    const user = session?.user;
    return Boolean(session?.accessToken && user && (
      String(user.email || '').trim().toLowerCase() === 'cristiano.cnrn@gmail.com' ||
      user.app_metadata?.role === 'superadmin' || user.app_metadata?.is_superadmin === true
    ));
  }
  function updateSuperAdminState(session) {
    const next = isSuperAdminSession(session);
    if (next === isSuperAdminUser) return;
    isSuperAdminUser = next;
    if (document.getElementById(ROOT_ID)) renderSummary();
  }
  const isSummaryBlockVisible = (blockId) => (
    !hiddenSummaryBlocks.has(blockId) &&
    (isSuperAdminUser || !policyHiddenSummaryBlocks.has(blockId))
  );
  const CONTRATOS_FATURA_LIST_URL = 'https://contratos.comprasnet.gov.br/gescon/fatura';
  const CONTRATOS_EDIT_AUTH_URL = 'https://contratos.comprasnet.gov.br/autenticarautomatica-v2';

  function toPositiveIntId(value) {
    const num = Number(value);
    return Number.isInteger(num) && num > 0 ? num : null;
  }

  function normalizeContratosInvoiceNumber(numero) {
    const text = cleanText(numero);
    if (!text) return '';
    const stripped = text.replace(/^(?:nfs?-?e|nf|n[º°o.]*)\s*/i, '').trim();
    if (/^[\d.\s]+$/.test(stripped)) {
      return stripped.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    }
    return stripped;
  }

  function buildContratosFaturaUrl(numero, ugIc) {
    const normalized = normalizeContratosInvoiceNumber(numero);
    if (!normalized) return '';
    const params = new URLSearchParams();
    params.set('numero', normalized);
    const ug = String(ugIc || '').replace(/\D/g, '');
    if (/^\d{6}$/.test(ug)) params.set('ug_ic', ug);
    return `${CONTRATOS_FATURA_LIST_URL}?${params.toString()}`;
  }

  function buildContratosEditUrl(apiContratoId, apiFaturaId) {
    const contratoId = toPositiveIntId(apiContratoId);
    const faturaId = toPositiveIntId(apiFaturaId);
    if (!contratoId || !faturaId) return '';
    const destino = `meus-contratos/${contratoId}/instrumento-cobranca/${faturaId}/edit`;
    return `${CONTRATOS_EDIT_AUTH_URL}?destino=${encodeURIComponent(destino)}`;
  }

  function buildContratosInvoiceLinks(invoices, contratosBlock, ugIc, fallbackApiContratoId) {
    const corrections = new Map();
    const list = Array.isArray(contratosBlock?.numeros_corrigidos_pela_chave) ? contratosBlock.numeros_corrigidos_pela_chave : [];
    list.forEach((item) => {
      const chave = normalizeContratosInvoiceNumber(item?.chave);
      const lancado = cleanText(item?.lancado);
      if (chave && lancado) corrections.set(chave, lancado);
    });
    const blockNotas = Array.isArray(contratosBlock?.notas_fiscais) ? contratosBlock.notas_fiscais : [];
    const blockFaturaIds = Array.isArray(contratosBlock?.api_fatura_ids) ? contratosBlock.api_fatura_ids : [];
    const blockContratoIds = Array.isArray(contratosBlock?.api_contrato_ids) ? contratosBlock.api_contrato_ids : [];
    const fallbackContratoId = toPositiveIntId(fallbackApiContratoId);

    const resolveBlockIndex = (normalized, invoiceIndex, totalInvoices) => {
      const exactIdx = blockNotas.findIndex((item) => normalizeContratosInvoiceNumber(item?.numero) === normalized);
      if (exactIdx >= 0) return exactIdx;
      if (totalInvoices === 1 && blockFaturaIds.length === 1) return 0;
      if (invoiceIndex < blockFaturaIds.length && blockNotas.length === 0 && totalInvoices === blockFaturaIds.length) return invoiceIndex;
      return -1;
    };

    const seen = new Set();
    const links = [];
    invoices.forEach((invoice, invoiceIndex) => {
      const normalized = normalizeContratosInvoiceNumber(invoice?.numero);
      if (!normalized || seen.has(normalized)) return;
      seen.add(normalized);
      const queryNumber = corrections.get(normalized) || normalized;
      const href = buildContratosFaturaUrl(queryNumber, ugIc);
      const blockIdx = resolveBlockIndex(normalized, invoiceIndex, invoices.length);
      const apiFaturaId = blockIdx >= 0 ? toPositiveIntId(blockFaturaIds[blockIdx]) : null;
      const apiContratoId = (blockIdx >= 0 ? toPositiveIntId(blockContratoIds[blockIdx]) : null) || fallbackContratoId;
      const editHref = buildContratosEditUrl(apiContratoId, apiFaturaId);
      if (href || editHref) links.push({ numero: normalized, href, ...(editHref ? { editHref } : {}) });
    });
    return links;
  }

  // Nota casada com o instrumento de cobrança do Contratos.gov.br (process-pdf-worker): avisa só onde a
  // leitura do PDF discorda do que o fiscal lançou.
  function contratosNotes(block) {
    if (!block || typeof block !== 'object' || block.fonte !== 'contratos.gov.br') return [];
    const notes = [];
    const labels = { cpf_cnpj: 'CNPJ', valor: 'valor', notas: 'nota', inss: 'INSS', optante_simples: 'Simples Nacional' };
    (Array.isArray(block.divergencias) ? block.divergencias : []).forEach((item) => {
      const label = labels[item?.campo];
      if (label) notes.push(`Confira ${item.campo === 'notas' ? 'a' : 'o'} ${label}: no Contratos está ${cleanText(item.contratos) || '-'}, na leitura do PDF ${cleanText(item.ia) || '-'}.`);
    });
    (Array.isArray(block.numeros_corrigidos_pela_chave) ? block.numeros_corrigidos_pela_chave : []).forEach((item) => {
      notes.push(`No Contratos a nota foi lançada como ${cleanText(item?.lancado) || '-'}; vale ${cleanText(item?.chave) || '-'}, da chave de acesso.`);
    });
    return notes;
  }
  async function triggerGenerateDocument() {
    if (!window.__suapeFlowChain?.groupDespachoAcao) { openModal(); return; }
    let acao = null;
    try { acao = await window.__suapeFlowChain?.groupDespachoAcao?.(getProcessId()); } catch { acao = null; }
    openModal(acao || undefined);
  }

  function createGenerateDocumentButton() {
    const button = createElement('button', 'suape-button suape-full', 'Gerar documento');
    button.type = 'button';
    button.dataset.action = 'generate-document';
    // Se um fluxo ligado começa por "Despachos de liquidação (grupo)", o gerador já leva a próxima etapa dele.
    button.addEventListener('click', () => { void triggerGenerateDocument(); });
    return button;
  }

  function isSyncRunning() {
    return !state.processSkipped && !['ready', 'error'].includes(state.syncStatus.stage);
  }
  function createReextractButton() {
    const button = createElement('button', 'suape-button suape-button-secondary suape-full suape-reextract', 'Refazer extração');
    button.type = 'button';
    button.dataset.action = 'redo-extraction';
    button.disabled = isSyncRunning();
    button.addEventListener('click', () => { void requestReextraction(); });
    return button;
  }
  function appendProcessActions(container, contratosLinks = []) {
    container.appendChild(createGenerateDocumentButton());
    if (state.authSession?.accessToken) container.appendChild(createReextractButton());
    contratosLinks.forEach(({ numero, href, editHref }) => {
      if (href) {
        const label = contratosLinks.length === 1 ? 'Abrir no Contratos.gov.br ↗' : `Contratos.gov.br · NF ${numero} ↗`;
        const link = createElement('a', 'suape-button suape-button-secondary suape-full suape-contratos-link', label);
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.dataset.action = 'open-contratos-fatura';
        link.title = `Abrir instrumentos de cobrança filtrados pela NF ${numero} no Contratos.gov.br`;
        container.appendChild(link);
      }
      if (editHref) {
        const editLabel = contratosLinks.length === 1 ? 'Editar instrumento de cobrança ↗' : `Editar IC · NF ${numero} ↗`;
        const editLink = createElement('a', 'suape-button suape-button-secondary suape-full suape-contratos-link', editLabel);
        editLink.href = editHref;
        editLink.target = '_blank';
        editLink.rel = 'noopener noreferrer';
        editLink.dataset.action = 'edit-contratos-fatura';
        editLink.title = `Abrir edição do instrumento de cobrança da NF ${numero} no Contratos.gov.br`;
        container.appendChild(editLink);
      }
    });
  }

  function getLcBeneficiaryState() {
    const lc = state.lcStatus?.suapId === getProcessId() ? state.lcStatus : null;
    const lcSingle = Boolean(lc && lc.stage === 'single');
    const lcReady = Boolean(lc && ['ready', 'existing'].includes(lc.stage) && lc.listId);
    const lcAluno = (lcSingle || lcReady) && lc.beneficiario && (lc.beneficiario.nome || lc.beneficiario.cpf)
      ? lc.beneficiario
      : null;
    const lcVariosAlunos = lcReady && !lcAluno && ((lc.found ?? 0) > 1 || (lc.expected ?? 0) > 1);
    return { lc, lcSingle, lcReady, lcAluno, lcVariosAlunos };
  }

  function renderSummary(snapshot = state.snapshot) {
    const container = panel('summary'); if (!container) return;
    container.innerHTML = '';

    const isAuthenticated = Boolean(state.authSession?.accessToken);
    if (!isAuthenticated) {
      renderLoginCard(container);
    }

    renderSyncStatus(container);
    const process = snapshot?.process;
    const financeMount = createElement('div', 'suape-finance-mount');
    financeMount.dataset.financeMount = 'true';
    let generateButtonPlaced = false;
    let financeInserted = false;
    // O número do processo é copiado no título da própria página do SUAP (installProcessTitleCopyButton).
    if (process) {
      const full = process.dadosCompletos || {}; const bank = full.dados_bancarios || {}; const taxes = full.retencoes_tributarias || {};
      const dedupeInvoices = globalThis.SiagesInvoiceDedupe?.dedupeInvoices || ((list) => list);
      const invoices = Array.isArray(full.notas_fiscais)
        ? dedupeInvoices(full.notas_fiscais)
          .filter((invoice) => invoice && typeof invoice === 'object')
          .map((invoice) => ({
            numero: cleanText(invoice.numero),
            data_emissao: cleanText(invoice.data_emissao),
            valor: cleanText(invoice.valor),
          }))
          .filter((invoice) => invoice.numero || invoice.data_emissao || invoice.valor)
        : [];
      const hasMultipleInvoices = invoices.length > 1;
      const workflow = full.workflow || {};
      const contratosLinks = buildContratosInvoiceLinks(
        invoices,
        full.contratos_instrumento_cobranca,
        state.authSession?.campusUasg || state.campusUasg,
        state.financeSummary?.contrato?.apiContratoId,
      );
      // Processo de bolsa: o beneficiário é o aluno identificado (com um só, sem montar Lista de credores),
      // não a pessoa que o extrator geral escolheu (pode ser o servidor que abriu o processo).
      const { lc, lcSingle, lcAluno, lcVariosAlunos } = getLcBeneficiaryState();
      if (isSummaryBlockVisible('beneficiario')) appendSection(container, 'Beneficiário', (section) => {
        if (lcAluno) {
          appendCopyRow(section, 'Aluno', lcAluno.nome);
          appendCopyRow(section, 'CPF', lcAluno.cpf, true, true);
          if (!lcAluno.cpf) {
            section.appendChild(createElement(
              'p',
              'suape-beneficiary-note',
              lcSingle
                ? 'CPF do aluno não encontrado no processo nem no cadastro do SUAP.'
                : 'CPF do aluno não encontrado: confira na Lista de credores.',
            ));
          }
        } else if (lcVariosAlunos) {
          const count = (lc.found ?? 0) > 1 ? lc.found : lc.expected;
          appendCopyRow(section, 'Alunos', `${count} alunos (ver Lista de credores)`);
        } else {
          appendCopyRow(section, 'Nome', process.beneficiario);
          appendCopyRow(section, 'CPF/CNPJ', process.cpfCnpj, true, true);
        }
        if (section.children.length > 0) {
          const footer = createElement('div', 'suape-beneficiary-footer');
          appendProcessActions(footer, contratosLinks);
          section.appendChild(footer);
          generateButtonPlaced = true;
        }
        // O assunto já aparece nos "Dados gerais" do SUAP, que ganham o botão de copiar (installPageCopyButtons).
      });
      if (!generateButtonPlaced) {
        const topActions = createElement('div', 'suape-top-actions');
        appendProcessActions(topActions, contratosLinks);
        container.appendChild(topActions);
        generateButtonPlaced = true;
      }
      container.appendChild(financeMount);
      financeInserted = true;
      // As RPs/NPs são buscadas pelo CPF/CNPJ do extrator geral: em bolsa só valem se forem do próprio aluno.
      const docsDigits = String(state.beneficiaryDocs?.cpfCnpj || '').replace(/\D/g, '');
      const lcAlunoDigits = String(lcAluno?.cpf || '').replace(/\D/g, '');
      const docsMatchBeneficiary = !(lcAluno || lcVariosAlunos) || (lcAlunoDigits && docsDigits === lcAlunoDigits);
      if (isSummaryBlockVisible('rps-nps') && docsMatchBeneficiary) renderBeneficiaryDocsCard(container, lcAluno?.cpf || process.cpfCnpj);
      if (isSummaryBlockVisible('documento-pagamento')) appendSection(container, 'Documento e pagamento', (section) => {
        appendCopyRow(section, 'Valor', full.val_nf);
        appendCopyRow(section, 'NS', workflow.nsNumero || full.ns_numero, true);
        appendCopyRow(section, 'Contrato', process.contrato || full.contrato_numero, true);
        invoices.forEach((invoice, index) => {
          const suffix = invoices.length > 1 ? ` ${index + 1}` : '';
          appendCopyRow(section, `Nota fiscal${suffix}`, invoice.numero, true);
          appendCopyRow(section, `Emissão${suffix}`, invoice.data_emissao);
          appendCopyRow(section, `Valor NF${suffix}`, invoice.valor);
        });
        appendConsolidatedDeduction(section, process, full, invoices, taxes);
        contratosNotes(full.contratos_instrumento_cobranca).forEach((text) => section.appendChild(createElement('p', 'suape-beneficiary-note', text)));
      });
      if (isSummaryBlockVisible('dados-bancarios')) appendSection(container, 'Dados bancários', (section) => {
        appendCopyRow(section, 'Banco', bank.banco);
        appendCopyRow(section, 'Agência', bank.agencia, true);
        appendCopyRow(section, 'Conta', bank.conta, true);
      });
      const empenhos = normalizeEmpenhos(full.empenhos);
      if (isSummaryBlockVisible('retencoes-empenhos')) appendSection(container, hasMultipleInvoices ? 'Empenhos' : 'Retenções e empenhos', (section) => {
        if (!hasMultipleInvoices) {
          if (taxes.optante_simples_nacional) appendCopyRow(section, 'Regime', 'Optante pelo Simples Nacional');
          [['ISS', taxes.iss], ['INSS', taxes.inss], ['IR', taxes.ir], ['CSLL', taxes.csll], ['COFINS', taxes.cofins], ['PIS/PASEP', taxes.pis_pasep]].forEach(([label, value]) => appendCopyRow(section, label, value));
        }
        empenhos.forEach((value, index) => appendCopyRow(section, `Empenho ${index + 1}`, value, true));
        if (empenhos.length > 1) appendCopyRow(section, 'Todos', empenhos.join(', '), true);
      });
      if (workflow.concluido && isSummaryBlockVisible('conclusao')) appendSection(container, 'Conclusão', (section) => {
        appendCopyRow(section, 'NS registrada', workflow.nsNumero || full.ns_numero, true);
        appendCopyRow(section, 'Concluído em', workflow.concluidoEm ? formatDate(workflow.concluidoEm) : '');
        appendCopyRow(section, 'Concluído por', workflow.concluidoPor);
        appendCopyRow(section, 'Análise', workflow.analiseLiquidacao?.resumo);
      });
    }
    if (!generateButtonPlaced) {
      const topActions = createElement('div', 'suape-top-actions');
      appendProcessActions(topActions);
      container.appendChild(topActions);
    }
    if (!financeInserted) container.appendChild(financeMount);
    renderFinanceInto(financeMount);
    if (isSummaryBlockVisible('caminho-processo')) renderProcessFlow(container);
    if (isSummaryBlockVisible('lista-credores')) renderLcCard(container);
  }

  function normalizeCustomDespachoModels(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const nome = typeof item.nome === 'string' ? item.nome.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
      const destinatario = typeof item.destinatario === 'string' ? item.destinatario.trim().slice(0, 300) : '';
      const assunto = typeof item.assunto === 'string' ? item.assunto.trim().slice(0, 200) : '';
      const texto = typeof item.texto === 'string' ? item.texto.trim().slice(0, 3800) : '';
      if (!id || !/^[a-z0-9][a-z0-9_-]{0,59}$/i.test(id) || seen.has(id) || !nome || !texto) continue;
      seen.add(id);
      out.push({ id, nome, destinatario, assunto, texto });
      if (out.length >= MAX_CUSTOM_DESPACHO_MODELS) break;
    }
    return out;
  }

  async function loadCustomDespachoModels() {
    const syncRaw = await storageGet('sync', CUSTOM_DESPACHO_MODELS_KEY, null);
    if (Array.isArray(syncRaw)) {
      customDespachoModels = normalizeCustomDespachoModels(syncRaw);
      return customDespachoModels;
    }
    const localRaw = await storageGet('local', CUSTOM_DESPACHO_MODELS_KEY, null);
    customDespachoModels = normalizeCustomDespachoModels(localRaw);
    return customDespachoModels;
  }

  async function persistCustomDespachoModels(models) {
    const normalized = normalizeCustomDespachoModels(models);
    const bytes = typeof TextEncoder === 'function'
      ? new TextEncoder().encode(JSON.stringify(normalized)).length
      : JSON.stringify(normalized).length * 2;
    if (bytes <= 7800 && globalThis.chrome?.storage?.sync?.set) {
      await storageSet('sync', { [CUSTOM_DESPACHO_MODELS_KEY]: normalized });
    } else {
      await storageSet('local', { [CUSTOM_DESPACHO_MODELS_KEY]: normalized });
    }
    customDespachoModels = normalized;
    return normalized;
  }

  async function replyDispatchModelSave(event, frame) {
    if (!isSiagesFrameMessage(event, frame, 'siages:suap-dispatch-model-save')) return;
    const payload = event.data?.payload || {};
    const requestId = typeof payload.requestId === 'string' ? payload.requestId : '';
    if (!requestId) return;
    const reply = (body) => frame.contentWindow?.postMessage({
      source: 'siages-suap-extension',
      type: 'siages:suap-dispatch-model-result',
      version: 1,
      payload: { requestId, ...body },
    }, SIAGES_ORIGIN);

    try {
      const action = payload.action;
      const prefKey = userPreferencesApi?.STORAGE_KEY || 'siages-user-preferences';

      if (action === 'save-builtin' || action === 'restore-builtin') {
        const finalidade = typeof payload.finalidade === 'string' ? payload.finalidade : '';
        const allowed = userPreferencesApi?.DESPACHO_MODELO_IDS || ['servico', 'aquisicao', 'projeto', 'bolsa-sem-projeto', 'auxilio-transporte', 'pafe', 'auxilio-moradia'];
        if (!allowed.includes(finalidade)) throw new Error('Finalidade de despacho inválida.');

        const currentRaw = await storageGet('sync', prefKey, null);
        const currentPrefs = userPreferencesApi ? userPreferencesApi.normalize(currentRaw) : (currentRaw && typeof currentRaw === 'object' ? { ...currentRaw } : {});
        const nextDespachoModelos = { ...(currentPrefs.despachoModelos || {}) };

        if (action === 'save-builtin') {
          const tpl = payload.template || {};
          nextDespachoModelos[finalidade] = {
            destinatario: typeof tpl.destinatario === 'string' ? tpl.destinatario.trim().slice(0, 300) : '',
            assunto: typeof tpl.assunto === 'string' ? tpl.assunto.trim().slice(0, 200) : '',
            texto: typeof tpl.texto === 'string' ? tpl.texto.trim().slice(0, 3800) : '',
          };
        } else {
          const legacy = Object.entries(currentPrefs.despacho || {}).filter(([, value]) => value);
          if (legacy.length && userPreferencesApi?.defaultDespachoTemplate) {
            const defaults = userPreferencesApi.defaultDespachoTemplate(finalidade);
            nextDespachoModelos[finalidade] = Object.fromEntries(legacy.map(([field]) => [field, defaults[field]]));
          } else {
            delete nextDespachoModelos[finalidade];
          }
        }

        const nextPrefs = { ...currentPrefs, despachoModelos: nextDespachoModelos };
        if (userPreferencesApi?.save && globalThis.chrome?.storage?.sync) {
          const saved = await userPreferencesApi.save(nextPrefs, globalThis.chrome.storage.sync);
          applyUserPreferences(saved);
        } else {
          await storageSet('sync', { [prefKey]: nextPrefs });
          despachoModelo = Object.keys(nextDespachoModelos).length ? { modelos: nextDespachoModelos } : null;
        }
        reply({ ok: true, ...(despachoModelo ? { despachoModelo } : {}), customModels: customDespachoModels });
        return;
      }

      if (action === 'save-custom') {
        await loadCustomDespachoModels();
        const raw = payload.model || {};
        const nome = typeof raw.nome === 'string' ? raw.nome.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
        const texto = typeof raw.texto === 'string' ? raw.texto.trim().slice(0, 3800) : '';
        if (!nome) throw new Error('Dê um nome ao modelo.');
        if (!texto) throw new Error('Escreva o texto do modelo.');
        const id = typeof raw.id === 'string' && /^[a-z0-9][a-z0-9_-]{0,59}$/i.test(raw.id.trim())
          ? raw.id.trim()
          : `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const savedModel = {
          id,
          nome,
          destinatario: typeof raw.destinatario === 'string' ? raw.destinatario.trim().slice(0, 300) : '',
          assunto: typeof raw.assunto === 'string' ? raw.assunto.trim().slice(0, 200) : '',
          texto,
        };
        const exists = customDespachoModels.some((item) => item.id === id);
        if (!exists && customDespachoModels.length >= MAX_CUSTOM_DESPACHO_MODELS) {
          throw new Error(`Limite de ${MAX_CUSTOM_DESPACHO_MODELS} modelos personalizados atingido.`);
        }
        const nextList = exists
          ? customDespachoModels.map((item) => (item.id === id ? savedModel : item))
          : [...customDespachoModels, savedModel];
        const persisted = await persistCustomDespachoModels(nextList);
        reply({ ok: true, ...(despachoModelo ? { despachoModelo } : {}), customModels: persisted, savedModel });
        return;
      }

      if (action === 'delete-custom') {
        await loadCustomDespachoModels();
        const id = typeof payload.id === 'string' ? payload.id.trim() : '';
        const persisted = await persistCustomDespachoModels(customDespachoModels.filter((item) => item.id !== id));
        reply({ ok: true, ...(despachoModelo ? { despachoModelo } : {}), customModels: persisted });
        return;
      }

      throw new Error('Ação de modelo desconhecida.');
    } catch (error) {
      reply({ ok: false, error: error instanceof Error ? error.message : 'Não foi possível salvar o modelo.' });
    }
  }

  function applyUserPreferences(raw) {
    if (!userPreferencesApi) return;
    const preferences = userPreferencesApi.normalize(raw);
    despachoModelo = userPreferencesApi.despachoModelo(preferences);
    const nextHidden = new Set(preferences.hiddenSummaryBlocks);
    const changed = nextHidden.size !== hiddenSummaryBlocks.size || [...nextHidden].some((blockId) => !hiddenSummaryBlocks.has(blockId));
    hiddenSummaryBlocks = nextHidden;
    // Com o painel já aberto, a escolha feita no popup vale na hora.
    if (changed && document.getElementById(ROOT_ID)) renderSummary();
  }

  function applySummaryBlocksPolicy(raw) {
    const list = userPreferencesApi?.normalizeSummaryBlocksPolicy
      ? userPreferencesApi.normalizeSummaryBlocksPolicy(raw)
      : (Array.isArray(raw) ? raw : Array.isArray(raw?.hiddenBlocks) ? raw.hiddenBlocks : []);
    const nextPolicyHidden = new Set(list);
    const changed = nextPolicyHidden.size !== policyHiddenSummaryBlocks.size ||
      [...nextPolicyHidden].some((blockId) => !policyHiddenSummaryBlocks.has(blockId));
    policyHiddenSummaryBlocks = nextPolicyHidden;
    if (changed && !isSuperAdminUser && document.getElementById(ROOT_ID)) renderSummary();
  }

  function refreshSummaryBlocksPolicy() {
    if (typeof globalThis.chrome?.runtime?.sendMessage !== 'function') return;
    try {
      globalThis.chrome.runtime.sendMessage(
        { source: SUMMARY_BLOCKS_POLICY_SOURCE, type: 'get-policy' },
        (response) => {
          void globalThis.chrome?.runtime?.lastError;
          if (response?.ok && Array.isArray(response.hiddenBlocks)) {
            applySummaryBlocksPolicy(response.hiddenBlocks);
          }
        },
      );
    } catch {
      // Ignora quando o contexto da extensão for recarregado.
    }
  }

  function renderProcessFlow(container) {
    if (!state.flow?.summary) return;
    const summary = state.flow.summary;
    const sectionId = 'suape-sec-caminho-do-processo';
    const isCollapsed = isSectionCollapsed(sectionId);

    const section = createElement('section', 'suape-flow-card');
    if (isCollapsed) section.classList.add('suape-flow-collapsed');

    const header = createElement('div', 'suape-flow-header');

    const toggle = createElement('button', 'suape-flow-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', String(!isCollapsed));
    toggle.setAttribute('aria-controls', 'suape-flow-body');

    const eyebrow = createElement('span', 'suape-flow-eyebrow', 'Caminho do processo');
    const chevron = createElement('span', 'suape-flow-chevron', isCollapsed ? '▸' : '▾');
    toggle.append(eyebrow, chevron);
    header.appendChild(toggle);

    const open = createElement('a', 'suape-flow-open', 'Mapa completo ↗');
    open.href = `${SIAGES_ORIGIN}${summary.fullPagePath}`;
    open.target = '_blank';
    open.rel = 'noreferrer';
    header.appendChild(open);
    section.appendChild(header);

    const body = createElement('div', 'suape-flow-body');
    body.id = 'suape-flow-body';
    if (isCollapsed) body.style.display = 'none';

    const mappingsToDisplay = state.mappings.length > 0
      ? state.mappings
      : [{ id: summary.mappingId, title: summary.mappingTitle, version: summary.mappingVersion }];
    const chooser = createElement('label', 'suape-flow-chooser');
    chooser.appendChild(createElement('span', '', 'Mapeamento aplicado'));
    const select = document.createElement('select');
    select.className = 'suape-flow-select';
    mappingsToDisplay.forEach((mapping) => {
      const option = document.createElement('option');
      option.value = mapping.id;
      option.textContent = `${mapping.title} · v${mapping.version}`;
      option.selected = mapping.id === state.selectedMappingId || mapping.id === summary.mappingId;
      select.appendChild(option);
    });
    select.addEventListener('change', async () => {
      state.selectedMappingId = select.value;
      const key = getProcessMappingKey();
      await storageSet('local', { [key]: state.selectedMappingId });
      const stepKey = getProcessCurrentStepKey(state.selectedMappingId);
      state.manualStepNodeId = await storageGet('local', stepKey, '');
      state.flow = null;
      renderSummary();
      restartBridge();
    });
    chooser.appendChild(select);
    body.appendChild(chooser);

    const list = createElement('div', 'suape-flow-list');
    summary.steps.forEach((step) => {
      const isCurrent = step.status === 'current';
      const item = createElement('div', `suape-flow-step suape-flow-step-${step.status}${isCurrent ? ' suape-flow-step-is-current' : ''}`);
      item.dataset.nodeId = step.nodeId;
      item.setAttribute('role', 'button');
      item.setAttribute('tabindex', '0');
      item.setAttribute('title', isCurrent
        ? (summary.isManualCurrentStep
            ? 'Etapa atual definida manualmente. Clique para restaurar detecção automática.'
            : 'Etapa atual identificada.')
        : 'Clique para definir como etapa atual deste processo.');

      const dot = createElement('span', 'suape-flow-dot');
      const stepBody = createElement('div', 'suape-flow-step-body');
      const title = createElement('div', 'suape-flow-step-title');
      const titleStrong = createElement('strong', '', step.title);
      titleStrong.title = step.title;
      title.append(createElement('span', 'suape-flow-code', step.code), titleStrong);
      const statusLabel = step.status === 'completed'
        ? 'Concluída'
        : step.status === 'current'
          ? 'Etapa atual'
          : step.status === 'next'
            ? 'Próxima etapa'
            : 'Pendente';
      const meta = createElement('div', 'suape-flow-step-meta', [step.responsible, statusLabel].join(' · '));
      stepBody.append(title, meta);
      if (step.evidence) stepBody.appendChild(createElement('div', 'suape-flow-evidence', `SUAP: ${step.evidence}`));
      item.append(dot, stepBody);

      if (isCurrent) {
        // Uma etapa pode ter várias automações: um botão de check para cada uma ativa
        const stepAutomations = Array.isArray(step.automations)
          ? step.automations
          : (step.automation ? [step.automation] : []);
        const enabledAutomations = stepAutomations.filter((entry) => entry && entry.enabled);
        const buttonTargets = enabledAutomations.length ? enabledAutomations : [step.automation || null];
        buttonTargets.forEach((chosenAutomation) => {
          const checkBtn = createElement('button', 'suape-flow-step-check');
          checkBtn.type = 'button';
          const automationTitle = chosenAutomation?.title || 'Concluir etapa e disparar automação';
          checkBtn.setAttribute('title', automationTitle);
          checkBtn.setAttribute('aria-label', automationTitle);
          checkBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';

          checkBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            void triggerStepAutomation(step, summary, checkBtn, chosenAutomation || undefined);
          });
          checkBtn.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              void triggerStepAutomation(step, summary, checkBtn, chosenAutomation || undefined);
            }
          });
          item.appendChild(checkBtn);
        });
      }

      item.addEventListener('click', () => {
        void selectManualCurrentStep(step.nodeId);
      });
      item.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          void selectManualCurrentStep(step.nodeId);
        }
      });
      list.appendChild(item);
    });
    body.appendChild(list);

    if (!summary.isManualCurrentStep && summary.note) {
      body.appendChild(createElement('div', 'suape-flow-note', summary.note));
    }
    section.appendChild(body);

    toggle.addEventListener('click', () => {
      const currentlyCollapsed = body.style.display === 'none';
      const nextCollapsed = !currentlyCollapsed;
      body.style.display = nextCollapsed ? 'none' : 'block';
      toggle.setAttribute('aria-expanded', String(!nextCollapsed));
      chevron.textContent = nextCollapsed ? '▸' : '▾';
      section.classList.toggle('suape-flow-collapsed', nextCollapsed);
      toggleSectionCollapsed(sectionId, nextCollapsed);
    });

    container.appendChild(section);
  }

  function getThemeColors() {
    return {
      panelBg: 'var(--suape-surface)',
      panelBorder: 'var(--suape-border)',
      panelText: 'var(--suape-text)',
      mutedText: 'var(--suape-muted)',
      heading: 'var(--suape-primary)',
      chipBg: 'var(--suape-chip-bg, var(--suape-primary-soft))',
      chipText: 'var(--suape-chip-text, var(--suape-primary))',
      metricBg: 'var(--suape-bg)',
      metricBorder: 'var(--suape-border)',
      itemBg: 'var(--suape-surface)',
      accent: 'var(--suape-primary)',
    };
  }
  function getFinanceMount() {
    return document.getElementById(ROOT_ID)?.querySelector('[data-finance-mount]') || panel('summary');
  }
  function ensureFinancePanel(mountEl = null) {
    const mount = mountEl || getFinanceMount();
    let finance = document.getElementById(FINANCE_PANEL_ID);
    if (!finance) {
      finance = document.createElement('section');
      finance.id = FINANCE_PANEL_ID;
      finance.setAttribute('aria-live', 'polite');
      mount?.appendChild(finance);
    } else if (mount && finance.parentElement !== mount) {
      mount.appendChild(finance);
    }
    return finance;
  }
  function removeFinancePanel() { document.getElementById(FINANCE_PANEL_ID)?.remove(); }
  function buildCollapsibleFinanceSection(title, populateBody) {
    const sectionId = 'suape-sec-orcamentario';
    const isCollapsed = isSectionCollapsed(sectionId);
    const section = createElement('section', 'suape-section');
    if (isCollapsed) section.classList.add('suape-section-collapsed');

    const headerBtn = createElement('button', 'suape-section-header');
    headerBtn.type = 'button';
    headerBtn.setAttribute('aria-expanded', String(!isCollapsed));
    headerBtn.setAttribute('aria-controls', `${sectionId}-body`);
    headerBtn.appendChild(createElement('span', 'suape-section-title', title));
    const chevron = createElement('span', 'suape-section-chevron', isCollapsed ? '▸' : '▾');
    headerBtn.appendChild(chevron);

    const body = createElement('div', 'suape-section-body');
    body.id = `${sectionId}-body`;
    if (isCollapsed) body.style.display = 'none';
    populateBody(body);

    headerBtn.addEventListener('click', () => {
      const nextCollapsed = !section.classList.contains('suape-section-collapsed');
      section.classList.toggle('suape-section-collapsed', nextCollapsed);
      body.style.display = nextCollapsed ? 'none' : '';
      headerBtn.setAttribute('aria-expanded', String(!nextCollapsed));
      chevron.textContent = nextCollapsed ? '▸' : '▾';
      toggleSectionCollapsed(sectionId, nextCollapsed);
    });

    section.append(headerBtn, body);
    return section;
  }
  function renderFinanceInto(mountEl = null) {
    const mount = mountEl || getFinanceMount();
    if (!mount) return;
    if (!isSummaryBlockVisible('orcamentario')) {
      mount.innerHTML = '';
      return;
    }
    if (state.financeSummary) {
      const summary = state.financeSummary;
      if (summary.status === 'missing-process' || summary.status === 'missing-beneficiary' || summary.status === 'empty') {
        mount.innerHTML = '';
        return;
      }
      const positiveCommitments = (summary.empenhos || []).filter((commitment) => Number(commitment.saldo) > 0);
      if (!positiveCommitments.length) {
        mount.innerHTML = '';
        return;
      }
      const colors = getThemeColors();
      const finance = ensureFinancePanel(mount);
      finance.innerHTML = '';
      const hasBeneficiaryCard = Boolean(document.getElementById('suape-sec-beneficiario-body'));
      const section = buildCollapsibleFinanceSection('Orçamentário', (body) => {
        const content = createElement('div', 'suape-finance-body');
        const meta = createElement('div', 'suape-finance-meta');
        if (!hasBeneficiaryCard) {
          const beneficiary = createElement('span', '', summary.beneficiario?.nome || summary.beneficiario?.documento || 'Beneficiário identificado');
          Object.assign(beneficiary.style, { color: colors.panelText, fontWeight: '600' });
          meta.append(beneficiary);
        }
        if (summary.contrato?.numero) {
          const chip = createElement('span', '', `Filtrado pelo contrato ${summary.contrato.numero}`);
          Object.assign(chip.style, { display: 'inline-block', padding: '2px 7px', borderRadius: '999px', background: colors.chipBg, color: colors.chipText, fontSize: '10.5px', fontWeight: '700' });
          meta.appendChild(chip);
        }
        if (meta.childNodes.length) content.appendChild(meta);
        const list = createElement('div', 'suape-finance-list');
        positiveCommitments.forEach((commitment) => {
          const item = document.createElement('article'); Object.assign(item.style, { border: `1px solid ${colors.metricBorder}`, borderRadius: '9px', padding: '9px', background: colors.itemBg });
          const number = createElement('strong', '', commitment.numero || 'Empenho sem \u00famero');
          const balance = createElement('span', '', formatCurrency(commitment.saldo)); balance.title = 'Saldo do empenho'; Object.assign(balance.style, { color: colors.accent, fontWeight: '700', whiteSpace: 'nowrap' });
          const toggle = document.createElement('button'); toggle.type = 'button'; toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', `Exibir liquida\u00e7\u00f5es de ${commitment.numero || 'empenho'}, saldo ${formatCurrency(commitment.saldo)}`);
          Object.assign(toggle.style, { display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: '8px', border: '0', padding: '0', background: 'transparent', color: 'inherit', cursor: 'pointer', textAlign: 'left' }); toggle.append(number, balance); item.appendChild(toggle);
          const values = createElement('div', '', `Empenhado ${formatCurrency(commitment.empenhado)}`); Object.assign(values.style, { marginTop: '5px', color: colors.mutedText, fontSize: '11px' }); item.appendChild(values);
          if ((commitment.liquidacoes || []).length) {
            const liquidations = document.createElement('div'); liquidations.className = 'suape-liquidations'; Object.assign(liquidations.style, { marginTop: '9px', display: 'none', gap: '5px' }); liquidations.setAttribute('aria-hidden', 'true'); liquidations.appendChild(createElement('strong', '', 'Liquida\u00e7\u00f5es em cache'));
            commitment.liquidacoes.forEach((liquidation) => {
              const row = document.createElement('div'); Object.assign(row.style, { border: `1px solid ${colors.metricBorder}`, borderRadius: '7px', padding: '7px', background: colors.metricBg, fontSize: '11px' });
              row.append(createElement('strong', '', liquidation.numero || 'NF sem \u00famero'), createElement('div', '', [formatDate(liquidation.data), liquidation.situacao].filter(Boolean).join(' - ')), createElement('div', '', liquidation.valor != null ? formatCurrency(liquidation.valor) : '-')); liquidations.appendChild(row);
            });
            item.appendChild(liquidations);
            toggle.addEventListener('click', () => {
              const expanded = toggle.getAttribute('aria-expanded') === 'true';
              toggle.setAttribute('aria-expanded', String(!expanded)); liquidations.setAttribute('aria-hidden', String(expanded)); liquidations.style.display = expanded ? 'none' : 'grid';
            });
          }
          list.appendChild(item);
        });
        content.appendChild(list);
        body.appendChild(content);
      });
      finance.appendChild(section);
      return;
    }
    if (state.financeEmptyMessage) {
      const finance = ensureFinancePanel(mount);
      finance.innerHTML = '';
      finance.appendChild(buildCollapsibleFinanceSection('Orçamentário', (body) => {
        body.appendChild(createElement('div', 'suape-empty', state.financeEmptyMessage));
      }));
      return;
    }
    mount.innerHTML = '';
  }
  function renderFinanceLoading() {
    state.financeEmptyMessage = '';
  }
  function renderFinanceEmpty(message) {
    state.financeLoadingMessage = '';
    state.financeEmptyMessage = message || '';
    renderFinanceInto();
  }
  function renderFinanceSummary(summary) {
    const previousApiContratoId = state.financeSummary?.contrato?.apiContratoId ?? null;
    state.financeSummary = summary;
    state.hasFinanceSummary = true;
    state.financeLoadingMessage = '';
    state.financeEmptyMessage = summary?.status === 'empty'
      ? (summary.escopoContrato ? 'Nenhum empenho do beneficiário foi encontrado para o contrato deste processo.' : 'Nenhum empenho foi encontrado para o beneficiário identificado neste processo.')
      : '';
    window.__siagesLatestFinanceSummary = summary;
    persistProcessState();
    const nextApiContratoId = summary?.contrato?.apiContratoId ?? null;
    const hasMatchedFaturaIds = Boolean(state.snapshot?.process?.dadosCompletos?.contratos_instrumento_cobranca?.api_fatura_ids?.length);
    if (nextApiContratoId !== previousApiContratoId && hasMatchedFaturaIds) {
      renderSummary();
      persistProcessState();
      return;
    }
    if (!summary || summary.status === 'missing-process' || summary.status === 'missing-beneficiary') { removeFinancePanel(); persistProcessState(); return; }
    renderFinanceInto();
    persistProcessState();
  }

  function renderAiPanel() {
    // O botão "Gerar documento" fica fixo no topo do painel único (renderSummary).
  }
  function renderShortcuts(filter = '') {
    const container = panel('shortcuts'); if (!container) return;
    container.innerHTML = '';
    const help = createElement('p', 'suape-help', 'Digite um atalho seguido de espaço em qualquer campo de texto. Com a conta SIAGES conectada, os atalhos são compartilhados entre os perfis do Chrome.'); container.appendChild(help);
    const form = createElement('form', 'suape-form'); form.innerHTML = '<label>Atalho<input class="suape-input" name="trigger" placeholder="/exemplo" autocomplete="off"></label><label>Texto expandido<textarea class="suape-input" name="expansion" placeholder="Texto completo..."></textarea></label><div class="suape-form-actions"><button class="suape-button" type="submit">Salvar atalho</button><button class="suape-button suape-button-secondary" type="button" data-cancel hidden>Cancelar</button></div><div class="suape-help" data-form-message aria-live="polite"></div>';
    if (state.editingKey) { form.elements.trigger.value = state.editingKey; form.elements.expansion.value = state.snippets[state.editingKey]; form.querySelector('[data-cancel]').hidden = false; }
    form.addEventListener('submit', saveShortcut); form.querySelector('[data-cancel]').addEventListener('click', () => { state.editingKey = null; renderShortcuts(filter); }); container.appendChild(form);
    const toolbar = createElement('div', 'suape-toolbar'); const search = createElement('input', 'suape-input'); search.placeholder = 'Buscar atalhos'; search.value = filter; search.addEventListener('input', () => renderShortcuts(search.value)); toolbar.appendChild(search); container.appendChild(toolbar);
    const list = createElement('div', 'suape-snippet-list'); const query = filter.toLowerCase();
    Object.keys(state.snippets).filter((key) => key.includes(query) || state.snippets[key].toLowerCase().includes(query)).sort().forEach((key) => {
      const item = createElement('div', 'suape-snippet'); item.append(createElement('span', 'suape-trigger', key), createElement('span', 'suape-expansion', state.snippets[key]));
      const actions = createElement('div', 'suape-snippet-actions'); const edit = createElement('button', 'suape-icon-button', '✎'); edit.type = 'button'; edit.setAttribute('aria-label', `Editar ${key}`); edit.addEventListener('click', () => { state.editingKey = key; renderShortcuts(filter); });
      const remove = createElement('button', 'suape-icon-button', '×'); remove.type = 'button'; remove.setAttribute('aria-label', `Remover ${key}`); remove.addEventListener('click', () => void deleteShortcut(key, filter)); actions.append(edit, remove); item.appendChild(actions); list.appendChild(item);
    });
    if (!list.children.length) list.appendChild(createElement('div', 'suape-empty', 'Nenhum atalho encontrado.')); container.appendChild(list); isolateShortcutsLayout(container);
  }
  async function saveShortcut(event) {
    event.preventDefault(); const form = event.currentTarget; const message = form.querySelector('[data-form-message]');
    const key = normalizeSnippetKey(form.elements.trigger.value); const value = form.elements.expansion.value.trim();
    if (!key || key === '/') { message.textContent = 'Informe um atalho válido.'; return; }
    if (!value) { message.textContent = 'Informe o texto expandido.'; return; }
    if (state.snippets[key] && key !== state.editingKey) { message.textContent = 'Este atalho já existe. Edite o item existente.'; return; }
    const next = { ...state.snippets }; if (state.editingKey && state.editingKey !== key) delete next[state.editingKey]; next[key] = value; state.snippets = next; state.editingKey = null;
    await storageSet('sync', { [SNIPPETS_KEY]: next }); renderShortcuts();
  }
  async function deleteShortcut(key, filter) { const next = { ...state.snippets }; delete next[key]; state.snippets = next; await storageSet('sync', { [SNIPPETS_KEY]: next }); renderShortcuts(filter); }

  function extractEmailFromSession(session) {
    if (session?.user?.email) return session.user.email;
    if (!session?.accessToken || typeof session.accessToken !== 'string') return '';
    try {
      const parts = session.accessToken.split('.');
      if (parts.length < 2) return '';
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      return payload?.email || '';
    } catch {
      return '';
    }
  }

  function isolateAuthFormLayout(form) {
    const force = (element, styles) => Object.entries(styles).forEach(([property, value]) => element?.style.setProperty(property, value, 'important'));
    force(form, { display: 'grid', 'grid-template-columns': 'minmax(0, 1fr)', gap: '10px', clear: 'both' });
    const userBox = form.querySelector('.suape-auth-user-box');
    if (userBox) {
      force(userBox, { display: 'grid', 'grid-template-columns': 'minmax(0, 1fr)', gap: '4px', padding: '9px 11px', 'border-radius': '8px', border: '1px solid var(--suape-border)', background: 'var(--suape-bg)' });
      const label = userBox.querySelector('.suape-auth-user-label');
      force(label, { display: 'block', 'font-size': '10px', 'font-weight': '700', 'letter-spacing': '.05em', 'text-transform': 'uppercase', color: 'var(--suape-muted)', margin: '0', padding: '0', float: 'none', position: 'static' });
      const email = userBox.querySelector('.suape-auth-user-email');
      force(email, { display: 'block', 'font-size': '12px', 'font-weight': '600', color: 'var(--suape-text)', 'word-break': 'break-all', margin: '0', padding: '0', float: 'none', position: 'static' });
    }
    form.querySelectorAll(':scope > label').forEach((label) => force(label, { display: 'grid', 'grid-template-columns': 'minmax(0, 1fr)', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', gap: '4px', float: 'none', position: 'static', width: 'auto', height: 'auto', margin: '0', padding: '0', opacity: '1', visibility: 'visible', 'text-align': 'left' }));
    form.querySelectorAll('.suape-input').forEach((input) => force(input, { display: 'block', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', float: 'none', position: 'static', width: '100%', 'max-width': 'none', height: '38px', margin: '0', opacity: '1', visibility: 'visible' }));
    const actions = form.querySelector('.suape-auth-actions');
    if (actions) {
      force(actions, { display: 'grid', 'grid-template-columns': 'minmax(0, 1fr)', gap: '8px', width: '100%' });
      actions.querySelectorAll('button').forEach((button) => force(button, { float: 'none', position: 'static', width: '100%', margin: '0' }));
    }
  }

  function isolateShortcutsLayout(container) {
    const force = (element, styles) => Object.entries(styles).forEach(([property, value]) => element?.style.setProperty(property, value, 'important'));
    const form = container.querySelector('form.suape-form');
    force(form, { display: 'grid', 'grid-template-columns': 'minmax(0, 1fr)', gap: '9px', clear: 'both', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', width: '100%' });
    form?.querySelectorAll(':scope > label').forEach((label) => force(label, { display: 'grid', 'grid-template-columns': 'minmax(0, 1fr)', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', gap: '4px', float: 'none', position: 'static', width: 'auto', height: 'auto', margin: '0', padding: '0', 'text-align': 'left', 'writing-mode': 'horizontal-tb', 'text-orientation': 'mixed' }));
    form?.querySelectorAll('.suape-input').forEach((input) => force(input, { display: 'block', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', float: 'none', position: 'static', width: '100%', 'max-width': 'none', 'min-width': '0', height: 'auto', margin: '0', 'writing-mode': 'horizontal-tb', 'text-orientation': 'mixed', 'white-space': 'normal' }));
    const actions = form?.querySelector('.suape-form-actions');
    force(actions, { display: 'flex', 'align-items': 'center', gap: '7px', 'grid-area': 'auto', 'grid-column': '1 / -1', 'grid-row': 'auto', width: '100%' });
    actions?.querySelectorAll('button').forEach((button) => force(button, { float: 'none', position: 'static', width: 'auto', 'min-width': '0', margin: '0', 'writing-mode': 'horizontal-tb' }));
    force(container.querySelector('.suape-toolbar'), { display: 'flex', 'align-items': 'center', gap: '7px', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', width: '100%' });
    container.querySelectorAll('.suape-snippet').forEach((item) => {
      force(item, { display: 'grid', 'grid-template-columns': 'max-content minmax(0, 1fr) max-content', 'align-items': 'center', gap: '8px', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', width: '100%', 'min-width': '0', overflow: 'hidden' });
      item.children && Array.from(item.children).forEach((child) => force(child, { display: child.classList.contains('suape-snippet-actions') ? 'flex' : 'block', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', float: 'none', position: 'static', width: 'auto', 'min-width': '0', 'max-width': '100%', 'writing-mode': 'horizontal-tb', 'text-orientation': 'mixed' }));
    });
  }

  function isolateTabTitles(root) {
    const force = (element, styles) => Object.entries(styles).forEach(([property, value]) => element.style.setProperty(property, value, 'important'));
    root.querySelectorAll('.suape-tab').forEach((tab) => {
      const isShortcuts = tab.dataset.tab === 'shortcuts';
      const displayVal = (isShortcuts && !state.maximized) ? 'none' : 'flex';
      force(tab, { display: displayVal, 'align-items': 'center', 'justify-content': 'center', 'grid-area': 'auto', 'grid-column': 'auto', 'grid-row': 'auto', float: 'none', position: 'static', width: 'auto', 'min-width': '0', 'writing-mode': 'horizontal-tb', 'text-orientation': 'mixed', 'white-space': 'nowrap', 'text-align': 'center' });
    });
  }

  function renderLoginCard(container) {
    if (!container) return;
    const authSection = createElement('section', 'suape-section suape-login-card');
    authSection.dataset.loginCard = 'true';
    authSection.appendChild(createElement('h3', 'suape-section-title', 'Acesso ao SIAGES'));
    const form = createElement('form', 'suape-form suape-auth-form'); form.noValidate = true; form.style.padding = '11px'; form.dataset.authenticated = 'false';
    form.innerHTML = [
      '<label for="suape-auth-email" data-auth-field><span>E-mail cadastrado no SIAGES</span><input id="suape-auth-email" class="suape-input" name="email" type="text" inputmode="email" autocomplete="username" placeholder="nome@dominio.com" required></label>',
      '<label for="suape-auth-password" data-auth-field><span>Senha do SIAGES</span><input id="suape-auth-password" class="suape-input" name="password" type="password" autocomplete="current-password" required></label>',
      '<div class="suape-auth-actions"><button class="suape-button suape-full" type="submit" data-signin>Entrar</button></div>',
      '<div class="suape-help suape-auth-message" data-auth-message aria-live="polite">Entre com seu e-mail e senha do SIAGES para consultar e sincronizar processos.</div>'
    ].join('');
    isolateAuthFormLayout(form);
    form.addEventListener('submit', signIn);
    authSection.appendChild(form);
    container.appendChild(authSection);
  }

  function renderSettings() {
    // Configurações (conta e blocos) ficam centralizadas no painel de configurações da extensão (popup.html).
  }

  async function updateAuthStatus(form, givenSession = null, customMessage = null) {
    if (!form) return;
    const requestId = String(Number(form.dataset.authStatusRequest || 0) + 1);
    form.dataset.authStatusRequest = requestId;
    let session = givenSession;
    if (!session && globalThis.SiagesExtensionAuth?.getSession) {
      try {
        session = await globalThis.SiagesExtensionAuth.getSession();
      } catch {
        session = null;
      }
    }
    if (form.dataset.authStatusRequest !== requestId) return;
    const isAuthenticated = Boolean(session?.accessToken);
    state.authSession = isAuthenticated ? session : null;
    updateSuperAdminState(session);
    form.dataset.authenticated = isAuthenticated ? 'true' : 'false';

    if (isAuthenticated) {
      renderSummary();
      return;
    }

    const message = form.querySelector('[data-auth-message]');
    if (message) {
      message.dataset.state = '';
      message.textContent = customMessage || 'Entre com seu e-mail e senha do SIAGES para consultar e sincronizar processos.';
    }
  }

  async function signIn(event) {
    event.preventDefault(); const form = event.currentTarget; const message = form.querySelector('[data-auth-message]'); const button = form.querySelector('button[type="submit"]');
    form.dataset.authStatusRequest = String(Number(form.dataset.authStatusRequest || 0) + 1);
    const emailInput = form.querySelector('input[name="email"]'); const passwordInput = form.querySelector('input[name="password"]');
    const email = emailInput?.value.trim() || ''; const password = passwordInput?.value || '';
    message.dataset.state = 'error';
    if (!email || !password) { message.textContent = 'Informe o e-mail e a senha cadastrados no SIAGES.'; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { message.textContent = 'Use o e-mail cadastrado no SIAGES. A matrícula do SUAP não autentica neste campo.'; return; }
    button.disabled = true; message.dataset.state = 'loading'; message.textContent = 'Autenticando...';
    try {
      if (!globalThis.SiagesExtensionAuth?.signIn) throw new Error('O serviço de autenticação da extensão não está disponível.');
      const session = await globalThis.SiagesExtensionAuth.signIn(email, password);
      if (passwordInput) passwordInput.value = '';
      void updateAuthStatus(form, session);
      restartBridge();
    } catch (error) { message.dataset.state = 'error'; message.textContent = formatAuthError(error); } finally { button.disabled = false; }
  }

  async function signOut(event) {
    const button = event.currentTarget;
    const form = button.closest('form');
    button.disabled = true;
    try {
      if (!globalThis.SiagesExtensionAuth?.signOut) throw new Error('O serviço de autenticação da extensão não está disponível.');
      await globalThis.SiagesExtensionAuth.signOut();
      await updateAuthStatus(form, null, 'Sessão encerrada.');
    } catch (error) {
      const message = form?.querySelector('[data-auth-message]');
      if (message) { message.dataset.state = 'error'; message.textContent = formatAuthError(error); }
    } finally {
      button.disabled = false;
    }
  }
  function closeModal() { document.getElementById(MODAL_ID)?.remove(); }

  function documentReviewLabel(documentType) {
    return documentType === 'etp' ? 'Estudo Técnico Preliminar' : 'Termo de Referência';
  }

  function setDocumentReviewButtonState(button, stateValue) {
    if (!button) return;
    button.dataset.state = stateValue;
    button.disabled = stateValue === 'loading';
    button.setAttribute('aria-busy', String(stateValue === 'loading'));
  }

  function createDocumentReviewSlot(link, source, documentType, title) {
    const existing = Array.from(document.querySelectorAll('[data-siages-suap-document-ai-id]')).some((element) => element.getAttribute('data-siages-suap-document-ai-id') === source.documentId);
    if (existing) return;

    const slot = document.createElement('span');
    slot.className = 'siages-suap-document-ai-slot';
    slot.dataset.siagesSuapDocumentAiId = source.documentId;
    applyToolkitTheme([slot]);
    slot.setAttribute('data-document-type', documentType);

    const analyzeButton = document.createElement('button');
    analyzeButton.type = 'button';
    analyzeButton.className = 'siages-suap-document-ai-button';
    analyzeButton.dataset.action = 'analyze-document';
    analyzeButton.title = `Analisar ${documentReviewLabel(documentType)} com IA`;
    analyzeButton.setAttribute('aria-label', `Analisar ${documentReviewLabel(documentType)} com IA`);
    analyzeButton.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="m12 3 1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4L12 3Zm6.3 10.2.8 2.7 2.7.8-2.7.8-.8 2.7-.8-2.7-2.7-.8 2.7-.8.8-2.7ZM5.2 14l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1Z"/></svg>`;
    analyzeButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      setDocumentReviewButtonState(analyzeButton, 'loading');
      void getExtensionSession().catch(() => null).then((session) => {
        openDocumentAnalysisModal({ documentId: source.documentId, documentTitle: title, documentType, documentOriginalPath: source.originalPath, button: analyzeButton, session });
      });
    });

    const savedButton = document.createElement('button');
    savedButton.type = 'button';
    savedButton.className = 'siages-suap-document-ai-button';
    savedButton.dataset.action = 'view-saved-analysis';
    savedButton.title = `Consultar última análise salva de ${documentReviewLabel(documentType)}`;
    savedButton.setAttribute('aria-label', `Consultar última análise salva de ${documentReviewLabel(documentType)}`);
    savedButton.innerHTML = "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" focusable=\"false\"><path d=\"M3 12a9 9 0 1 0 3-6.7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"/><path d=\"M3 4v4h4M12 7v5l3 2\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"/></svg>";
    savedButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      setDocumentReviewButtonState(savedButton, 'loading');
      void getExtensionSession().catch(() => null).then((session) => {
        openDocumentAnalysisModal({ documentId: source.documentId, documentTitle: title, documentType, documentOriginalPath: source.originalPath, reviewMode: 'latest', button: savedButton, session });
      });
    });

    slot.append(analyzeButton, savedButton);
    link.insertAdjacentElement('afterend', slot);
  }
  function scanDocumentCards() {
    if (!getProcessId()) return;
    const links = Array.from(document.querySelectorAll('a[href*="/documento_eletronico/visualizar_documento"]'));
    links.forEach((link) => {
      const anchor = link;
      const source = getDocumentSource(anchor);
      if (!source) return;
      const title = cleanText(anchor.textContent);
      const documentType = cleanText(anchor.querySelector('strong')?.textContent).replace(/:\s*$/, '');
      const reviewType = classifyDocumentForAnalysis(title, documentType);
      if (!reviewType) return;
      createDocumentReviewSlot(anchor, source, reviewType, title || documentType);
    });
    applyToolkitTheme();
  }

  function installDocumentAnalysis() {
    scanDocumentCards();
    if (documentAnalysisObserver || !document.body) return;
    let queued = false;
    documentAnalysisObserver = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      window.setTimeout(() => { queued = false; scanDocumentCards(); recheckSkippedProcess(); }, 0);
    });
    documentAnalysisObserver.observe(document.body, { childList: true, subtree: true });
  }

  function disposeDocumentAnalysis() {
    documentAnalysisObserver?.disconnect();
    documentAnalysisObserver = null;
    suapThemeWatcherDispose?.();
    suapThemeWatcherDispose = null;
    closeDocumentAnalysisModal();
  }

  function isValidDocumentPdfRequest(event, frame, documentInfo) {
    const message = event.data;
    const payload = message?.payload;
    if (event.origin !== SIAGES_ORIGIN || event.source !== frame.contentWindow || message?.source !== 'siages' || message.type !== 'siages:suap-document-pdf-request' || message.version !== 1) return false;
    if (payload?.suapId !== getProcessId() || payload?.documentId !== documentInfo.documentId) return false;
    return payload.documentOriginalPath === documentInfo.documentOriginalPath;
  }

  function closeDocumentAnalysisModal() {
    if (documentAnalysisCleanup) {
      documentAnalysisCleanup();
      return;
    }
    document.getElementById(DOCUMENT_ANALYSIS_MODAL_ID)?.remove();
  }

  function openDocumentAnalysisModal(documentInfo) {
    if (document.getElementById(DOCUMENT_ANALYSIS_MODAL_ID)) return false;
    const session = documentInfo.session;
    const context = {
      source: 'siages-suap-extension', type: 'siages:suap-document-analysis-context', version: 1,
      payload: {
        suapId: getProcessId(), processNumber: getProcessNumber(), processUrl: location.origin + location.pathname,
        documentId: documentInfo.documentId, documentTitle: documentInfo.documentTitle, documentType: documentInfo.documentType,
        documentOriginalPath: documentInfo.documentOriginalPath,
        ...(documentInfo.reviewMode ? { reviewMode: documentInfo.reviewMode } : {}),
        ...(session ? { extensionSession: { accessToken: session.accessToken, ...(session.expiresAt ? { expiresAt: session.expiresAt } : {}) } } : {}),
      },
    };
    const overlay = document.createElement('div');
    overlay.id = DOCUMENT_ANALYSIS_MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `Análise de ${documentReviewLabel(documentInfo.documentType)}`);
    Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '2147483647', background: 'rgba(15,23,42,.68)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' });
    const modalPanel = document.createElement('div');
    Object.assign(modalPanel.style, { position: 'relative', width: 'min(1120px,96vw)', height: 'min(880px,94vh)', overflow: 'hidden', borderRadius: '12px', background: getModalSurfaceBackground(), boxShadow: '0 25px 50px -12px rgba(0,0,0,.55)' });
    const frame = document.createElement('iframe');
    frame.id = DOCUMENT_ANALYSIS_IFRAME_ID;
    frame.src = `${SIAGES_ORIGIN}/suap-extensao/documento-analise`;
    frame.title = `Análise de ${documentReviewLabel(documentInfo.documentType)}`;
    frame.allow = 'clipboard-read; clipboard-write';
    Object.assign(frame.style, { width: '100%', height: '100%', border: '0' });
    let pdfInFlight = false;
    const postContext = async () => {
        if (!state.customMappings?.length) {
          const custom = await storageGet('local', 'siages_custom_process_mappings', null);
          if (Array.isArray(custom)) state.customMappings = custom;
        }
        frame.contentWindow?.postMessage(buildContext(session), SIAGES_ORIGIN);
      };
    const cleanup = () => {
      window.removeEventListener('message', receive);
      frame.removeEventListener('load', postContext);
      if (documentInfo.button) setDocumentReviewButtonState(documentInfo.button, 'idle');
      if (documentAnalysisCleanup === cleanup) documentAnalysisCleanup = null;
      overlay.remove();
    };
    const sendPdfError = (message) => frame.contentWindow?.postMessage({ source: 'siages-suap-extension', type: 'siages:suap-document-pdf-result', version: 1, payload: { suapId: getProcessId(), documentId: documentInfo.documentId, error: message } }, SIAGES_ORIGIN);
    const receive = async (event) => {
      if (event.origin !== SIAGES_ORIGIN || event.source !== frame.contentWindow) return;
      if (event.data?.source === 'siages' && event.data?.type === 'siages:suap-document-analysis-ready' && event.data?.version === 1) { postContext(); return; }
      if (event.data?.source === 'siages' && event.data?.type === 'siages:suap-document-analysis-close' && event.data?.version === 1) { cleanup(); return; }
      if (!isValidDocumentPdfRequest(event, frame, documentInfo) || pdfInFlight) return;
      pdfInFlight = true;
      try {
        const response = await fetch(documentInfo.documentOriginalPath, { credentials: 'include' });
        const contentLength = Number(response.headers.get('content-length') || 0);
        if (!response.ok) throw new Error(`O SUAP respondeu ${response.status}.`);
        if (contentLength > DOCUMENT_REVIEW_MAX_BYTES) throw new Error('O PDF excede o limite de 20 MB para análise.');
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > DOCUMENT_REVIEW_MAX_BYTES) throw new Error('O PDF excede o limite de 20 MB para análise.');
        const signature = new TextDecoder().decode(bytes.slice(0, 4));
        if (signature !== '%PDF') throw new Error('O SUAP não devolveu um PDF válido.');
        frame.contentWindow?.postMessage({ source: 'siages-suap-extension', type: 'siages:suap-document-pdf-result', version: 1, payload: { suapId: getProcessId(), documentId: documentInfo.documentId, bytes } }, SIAGES_ORIGIN, [bytes]);
      } catch (error) {
        sendPdfError(error instanceof Error ? error.message : 'Falha ao baixar o PDF do documento.');
      } finally { pdfInFlight = false; }
    };
    documentAnalysisCleanup = cleanup;
    frame.addEventListener('load', postContext);
    window.addEventListener('message', receive);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) cleanup(); });
    modalPanel.append(frame); overlay.appendChild(modalPanel); document.body.appendChild(overlay);
    return true;
  }
  // Etapa "despacho de liquidação" de um fluxo da extensão: modelo fixo, documento modelo do SUAP, campos e a
  // próxima etapa (vai até o SIAGES, que a devolve no link da clonagem).
  function sanitizeDespachoAcao(acao) {
    if (!acao || typeof acao !== 'object') return null;
    // Grupo ("modelo do processo"): sem finalidade fixa, com o documento modelo de cada finalidade.
    if (acao.grupo === true && acao.finalidade === undefined) {
      const documentos = acao.documentos && typeof acao.documentos === 'object' && !Array.isArray(acao.documentos)
        ? Object.fromEntries(Object.entries(acao.documentos).filter(([id, doc]) => /^[a-z-]{2,30}$/.test(id) && doc && typeof doc === 'object').slice(0, 10).map(([id, doc]) => [id, {
          ...(typeof doc.templateId === 'string' && /^\d{1,20}$/.test(doc.templateId) ? { templateId: doc.templateId } : {}),
          ...(Array.isArray(doc.campos) && doc.campos.length ? { campos: doc.campos.slice(0, 12) } : {}),
        }]))
        : {};
      return {
        grupo: true,
        ...(Object.keys(documentos).length ? { documentos } : {}),
        ...(acao.flowToken && typeof acao.flowToken === 'object' ? { flowToken: acao.flowToken } : {}),
      };
    }
    if (typeof acao.finalidade !== 'string' || !/^[a-z-]{2,30}$/.test(acao.finalidade)) return null;
    return {
      finalidade: acao.finalidade,
      ...(typeof acao.templateId === 'string' && /^\d{1,20}$/.test(acao.templateId) ? { templateId: acao.templateId } : {}),
      ...(Array.isArray(acao.campos) && acao.campos.length ? { campos: acao.campos.slice(0, 12) } : {}),
      ...(acao.flowToken && typeof acao.flowToken === 'object' ? { flowToken: acao.flowToken } : {}),
    };
  }
  const DESPACHO_HASH_PARAM = 'siagesDespacho';
  function consumeDespachoHash() {
    const params = new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''));
    const raw = params.get(DESPACHO_HASH_PARAM);
    if (!raw) return null;
    params.delete(DESPACHO_HASH_PARAM);
    const rest = params.toString();
    try { window.history.replaceState(null, document.title, `${window.location.pathname}${window.location.search}${rest ? `#${rest}` : ''}`); } catch (_) {}
    try { return sanitizeDespachoAcao(JSON.parse(raw)); } catch (_) { return null; }
  }
  function openModal(acaoArg) {
    if (document.getElementById(MODAL_ID)) return;
    const initialContext = buildContext(state.authSession?.accessToken ? state.authSession : undefined);
    if (!initialContext) return;
    const acao = sanitizeDespachoAcao(acaoArg);
    const applyModalContext = (ctx) => {
      if (!ctx?.payload) return ctx;
      if (acao) ctx.payload.despachoAcao = acao;
      ctx.payload.suapTheme = getDispatchThemePayload();
      return ctx;
    };
    let latestContext = applyModalContext(initialContext);
    let closed = false;
    const sessionPromise = Promise.all([
      globalThis.SiagesExtensionAuth?.getSession
        ? Promise.resolve(globalThis.SiagesExtensionAuth.getSession()).catch(() => null)
        : Promise.resolve(null),
      loadCustomDespachoModels().catch(() => customDespachoModels),
    ])
      .then(([session]) => {
        if (closed) return null;
        if (session?.accessToken) state.authSession = session;
        const refreshed = buildContext(state.authSession?.accessToken ? state.authSession : undefined);
        if (refreshed) latestContext = applyModalContext(refreshed);
        return latestContext;
      })
      .catch(() => latestContext);
    const postContext = () => {
      void sessionPromise.then((ctx) => {
        if (!closed && ctx) frame.contentWindow?.postMessage(ctx, SIAGES_ORIGIN);
      });
    };
    const initialTheme = latestContext.payload.suapTheme || getDispatchThemePayload();
    const detectedTokens = state.detectedSuapTheme?.detected ? state.detectedSuapTheme.tokens : null;
    const overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      background: detectedTokens?.backdrop || (initialTheme.mode === 'light' ? 'rgba(15,23,42,.55)' : 'rgba(0,0,0,.72)'),
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '20px',
    });
    const modalPanel = document.createElement('div');
    modalPanel.dataset.theme = initialTheme.mode;
    const applyModalSize = (size, requestedHeight) => {
      const full = size === 'full';
      modalPanel.dataset.modalSize = full ? 'full' : 'compact';
      modalPanel.style.width = full ? '1240px' : '700px';
      modalPanel.style.maxWidth = full ? '96vw' : '94vw';
      const parsedHeight = Number(requestedHeight);
      const compactHeight = Number.isFinite(parsedHeight) && parsedHeight > 0
        ? Math.min(Math.max(Math.ceil(parsedHeight) + 2, 320), 560)
        : 400;
      modalPanel.style.height = full ? '920px' : `${compactHeight}px`;
      modalPanel.style.maxHeight = full ? '94vh' : '88vh';
    };
    Object.assign(modalPanel.style, {
      position: 'relative',
      overflow: 'hidden',
      borderRadius: '12px',
      background: initialTheme.surface || getModalSurfaceBackground(),
      border: `1px solid ${initialTheme.border || (initialTheme.mode === 'light' ? '#d9e2dd' : '#3f3f46')}`,
      boxShadow: detectedTokens?.shadow || (initialTheme.mode === 'light'
        ? '0 20px 45px -10px rgba(15,23,42,.25)'
        : '0 25px 50px -12px rgba(0,0,0,.55)'),
      transition: 'width .18s ease, height .18s ease',
    });
    applyModalSize(acao ? 'full' : 'compact');
    const frame = document.createElement('iframe');
    frame.id = IFRAME_ID;
    frame.src = `${SIAGES_ORIGIN}/suap-extensao/despacho?theme=${encodeURIComponent(initialTheme.mode)}`;
    frame.title = 'Gerador de documentos do SIAGES';
    frame.allow = 'clipboard-read; clipboard-write';
    Object.assign(frame.style, { width: '100%', height: '100%', border: '0', background: 'transparent' });
    const receive = (event) => {
      if (isSiagesFrameMessage(event, frame, 'siages:suap-dispatch-ready')) postContext();
      if (isSiagesFrameMessage(event, frame, 'siages:suap-dispatch-resize')) {
        applyModalSize(event.data?.payload?.size === 'full' ? 'full' : 'compact', event.data?.payload?.height);
      }
      if (isSiagesFrameMessage(event, frame, 'siages:suap-dispatch-close')) cleanup();
      void replyDispatchModelSave(event, frame);
      void replyChecklistRequest(event, frame);
    };
    const cleanup = () => { closed = true; window.removeEventListener('message', receive); closeModal(); };
    frame.addEventListener('load', postContext);
    window.addEventListener('message', receive);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) cleanup(); });
    modalPanel.append(frame);
    overlay.appendChild(modalPanel);
    document.body.appendChild(overlay);
  }

  async function downloadProcessPdfFromSuap(suapId, onProgress = () => undefined) {
    const fetchText = async (path) => { const response = await fetch(path, { credentials: 'include' }); if (!response.ok) throw new Error(`O SUAP respondeu ${response.status}.`); return response.text(); };
    onProgress('Localizando o visualizador do processo...'); const detailHtml = await fetchText(`/processo_eletronico/processo/${suapId}/`);
    const viewerPath = detailHtml.match(new RegExp(`/processo_eletronico/visualizar_processo/${suapId}/`))?.[0]; if (!viewerPath) throw new Error('Visualizador do processo não encontrado.');
    const viewerHtml = await fetchText(viewerPath); const triggerPath = viewerHtml.match(/href="([^"]*\/processo_eletronico\/imprimir_processo_celery\/[^"]*)"/)?.[1]; if (!triggerPath) throw new Error('Comando de geração do PDF não encontrado.');
    onProgress('Solicitando a geração do PDF...'); const triggerHtml = await fetchText(triggerPath); const uuid = triggerHtml.match(/process_progress\/[01]\/([a-f0-9-]+)\//)?.[1]; if (!uuid) throw new Error('Identificador da geração do PDF não encontrado.');
    let attempts = 120; while (attempts > 0) { await new Promise((resolve) => window.setTimeout(resolve, 5000)); const text = await fetchText(`/djtools/process_progress/0/${uuid}/`); const parts = text.split('::'); onProgress(`Gerando PDF: ${parts[0] || '?'}%`); if ((parts[1] || '').toLowerCase().includes('sucesso')) break; if ((parts[4] || '').trim()) throw new Error(parts[4]); attempts -= 1; }
    if (!attempts) throw new Error('Tempo esgotado na geração do PDF.'); const response = await fetch(`/djtools/process_progress/1/${uuid}/`, { credentials: 'include' }); if (!response.ok) throw new Error('Não foi possível baixar o PDF gerado.');
    const bytes = await response.arrayBuffer(); const signature = new TextDecoder().decode(bytes.slice(0, 4)); if (signature !== '%PDF') throw new Error('O SUAP não devolveu um PDF válido.'); return bytes;
  }

  // --- Lista de credores (processos de bolsa) ------------------------------------------------------
  // O iframe do SIAGES pede os documentos; aqui eles sao lidos com a sessao do SUAP: o texto dos
  // documentos eletronicos (onde fica o oficio com os alunos) e o PDF original dos anexados.

  /** Texto com quebras de linha por bloco, sem depender de layout (innerText nao existe fora da pagina). */
  function htmlToBlockText(html) {
    const parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');
    parsed.querySelectorAll('script, style, noscript, template').forEach((node) => node.remove());
    const BLOCK = /^(P|DIV|TR|LI|UL|OL|TABLE|TBODY|THEAD|SECTION|ARTICLE|HEADER|FOOTER|H[1-6]|BLOCKQUOTE|PRE|DL|DT|DD)$/;
    let out = '';
    const walk = (node) => {
      if (node.nodeType === 3) { out += node.nodeValue.replace(/\s+/g, ' '); return; }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      if (tag === 'BR') { out += '\n'; return; }
      const block = BLOCK.test(tag);
      if (block) out += '\n';
      node.childNodes.forEach(walk);
      if (tag === 'TD' || tag === 'TH') out += '\t';
      if (block) out += '\n';
    };
    if (parsed.body) walk(parsed.body);
    return out.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function collectDocumentSources() {
    const seen = new Set();
    const sources = [];
    document.querySelectorAll('a[href]').forEach((link) => {
      const source = getDocumentSource(link);
      if (!source || seen.has(source.documentId)) return;
      const url = new URL(link.getAttribute('href') || '', location.origin);
      if (url.searchParams.has('original')) return;
      seen.add(source.documentId);
      const type = cleanText(link.querySelector('strong')?.textContent).replace(/:\s*$/, '');
      const fullText = cleanText(link.textContent);
      const title = (type && fullText.startsWith(`${type}:`) ? cleanText(fullText.slice(type.length + 1)) : fullText) || type || `Documento ${source.documentId}`;
      const scanned = /visualizar_documento_digitalizado/.test(url.pathname);
      sources.push({ ...source, title: title.slice(0, 500), type: type.slice(0, 200), kind: scanned ? 'pdf' : 'text' });
    });
    return sources;
  }
  function collectLcDocumentSources() {
    const sources = collectDocumentSources();
    const priority = (item) => (LC_DOCUMENT_PRIORITY.test(normalizeDocumentReviewText(`${item.type} ${item.title}`)) ? 0 : 1);
    return sources.sort((a, b) => priority(a) - priority(b)).slice(0, LC_MAX_DOCUMENTS);
  }
  async function readLcDocument(source) {
    const base = { id: source.documentId, title: source.title, type: source.type, kind: source.kind };
    try {
      if (source.kind === 'text') {
        const response = await fetch(`/documento_eletronico/conteudo_documento/${source.documentId}/`, { credentials: 'include' });
        if (!response.ok) throw new Error(`O SUAP respondeu ${response.status}.`);
        return { ...base, text: htmlToBlockText(await response.text()).slice(0, LC_MAX_TEXT_CHARS) };
      }
      const response = await fetch(source.originalPath, { credentials: 'include' });
      if (!response.ok) throw new Error(`O SUAP respondeu ${response.status}.`);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > DOCUMENT_REVIEW_MAX_BYTES) throw new Error('O PDF excede o limite de 20 MB.');
      if (new TextDecoder().decode(bytes.slice(0, 4)) !== '%PDF') throw new Error('O SUAP não devolveu um PDF válido.');
      return { ...base, bytes };
    } catch (error) {
      return { ...base, error: error instanceof Error ? error.message : 'Falha ao ler o documento.' };
    }
  }
  // Lista de verificacao (Gerar documento): a janela do SIAGES pede a relacao de documentos do processo e
  // depois um documento por vez. So entrega o que esta na pagina deste processo.
  async function replyChecklistRequest(event, frame) {
    const reply = (type, payload, transfer = []) => frame.contentWindow?.postMessage({ source: 'siages-suap-extension', type, version: 1, payload: { suapId: getProcessId(), ...payload } }, SIAGES_ORIGIN, transfer);
    const isList = isSiagesFrameMessage(event, frame, 'siages:suap-checklist-list-request');
    if (!isList && !isSiagesFrameMessage(event, frame, 'siages:suap-checklist-document-request')) return;
    if (event.data.payload?.suapId !== getProcessId()) return;
    const sources = collectDocumentSources();
    if (isList) {
      reply('siages:suap-checklist-list-result', {
        total: sources.length,
        documents: sources.slice(0, CHECKLIST_MAX_DOCUMENTS).map((item) => ({ id: item.documentId, title: item.title, type: item.type, kind: item.kind })),
      });
      return;
    }
    const source = sources.find((item) => item.documentId === event.data.payload?.documentId);
    if (!source) return;
    const result = await readLcDocument(source);
    reply('siages:suap-checklist-document-result', { document: result }, result.bytes ? [result.bytes] : []);
  }
  async function collectLcDocuments() {
    const documents = [];
    for (const source of collectLcDocumentSources()) documents.push(await readLcDocument(source));
    return documents;
  }

  // --- Aluno pela matricula ------------------------------------------------------------------------
  // Em alguns processos de bolsa o servidor informa a matricula do aluno no lugar do CPF. O CPF e o
  // nome oficial vem do cadastro do aluno no SUAP (/edu/aluno/<matricula>/), lido com a sessao do usuario.
  const ALUNO_MATRICULA_PATTERN = /^\d{10,15}$/;
  const ALUNO_MAX_MATRICULAS = 50;
  const alunoByMatriculaCache = new Map();
  function isValidCpfDigits(digits) {
    if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
    const calc = (length) => {
      let sum = 0;
      for (let i = 0; i < length; i += 1) sum += Number(digits[i]) * (length + 1 - i);
      const rest = (sum * 10) % 11;
      return rest === 10 ? 0 : rest;
    };
    return calc(9) === Number(digits[9]) && calc(10) === Number(digits[10]);
  }
  const formatCpfDigits = (digits) => `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
  /** Valor ao lado do rotulo exato (dt/dd, th/td, td/td): "CPF do responsável" nao casa com "CPF". */
  function readAlunoLabel(parsed, wanted) {
    const elements = parsed.querySelectorAll('dt, th, td, label, strong, span, div.label, .list-item > *');
    for (const element of elements) {
      if (element.children.length > 1 || normalizeDocumentReviewText(element.textContent) !== wanted) continue;
      const value = cleanText(element.nextElementSibling?.textContent);
      if (value) return value;
    }
    return '';
  }
  function parseAlunoPage(html, matricula) {
    const parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');
    parsed.querySelectorAll('script, style, noscript, template').forEach((node) => node.remove());
    let cpf = readAlunoLabel(parsed, 'cpf').replace(/\D/g, '');
    if (!isValidCpfDigits(cpf)) {
      // Reserva: o primeiro "CPF: 000.000.000-00" do texto (dados do proprio aluno vem antes dos do responsavel).
      const match = htmlToBlockText(html).match(/\bCPF\b[\s:]*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\d)/i);
      cpf = (match?.[1] || '').replace(/\D/g, '');
    }
    const heading = Array.from(parsed.querySelectorAll('h1, h2, title'))
      .map((element) => cleanText(element.textContent))
      // So o rotulo com dois-pontos: em "Aluno Ficticio (matricula)" o "Aluno" e parte do nome.
      .map((text) => text.match(new RegExp(`^(?:Alun[oa]\\s*:\\s*)?(.+?)\\s*\\(\\s*${matricula}\\s*\\)`, 'i'))?.[1] || '')
      .find(Boolean);
    const nome = cleanText(readAlunoLabel(parsed, 'nome') || heading || '').slice(0, 200);
    return { cpf: isValidCpfDigits(cpf) ? formatCpfDigits(cpf) : '', nome };
  }
  async function fetchAlunoByMatricula(matricula) {
    if (!ALUNO_MATRICULA_PATTERN.test(matricula)) return { matricula, error: 'Matrícula inválida.' };
    if (alunoByMatriculaCache.has(matricula)) return alunoByMatriculaCache.get(matricula);
    let result;
    try {
      const response = await fetch(`/edu/aluno/${matricula}/`, { credentials: 'include' });
      if (!response.ok) throw new Error(`O SUAP respondeu ${response.status}.`);
      if (response.url && !new URL(response.url, location.origin).pathname.startsWith('/edu/aluno/')) throw new Error('O SUAP não abriu a página do aluno (sessão ou permissão).');
      const { cpf, nome } = parseAlunoPage(await response.text(), matricula);
      result = cpf ? { matricula, cpf, ...(nome ? { nome } : {}) } : { matricula, error: 'CPF não encontrado na página do aluno.' };
    } catch (error) {
      result = { matricula, error: error instanceof Error ? error.message : 'Falha ao consultar o aluno.' };
    }
    // Falha de rede nao fica em cache: uma nova tentativa pode funcionar.
    if (result.cpf) alunoByMatriculaCache.set(matricula, result);
    return result;
  }
  async function fetchAlunosByMatricula(matriculas) {
    const unique = Array.from(new Set((Array.isArray(matriculas) ? matriculas : []).map((value) => String(value || '').replace(/\D/g, '')).filter((value) => ALUNO_MATRICULA_PATTERN.test(value)))).slice(0, ALUNO_MAX_MATRICULAS);
    const alunos = [];
    for (const matricula of unique) alunos.push(await fetchAlunoByMatricula(matricula));
    return alunos;
  }
  function requestLcRebuild() {
    const frame = document.getElementById(BRIDGE_FRAME_ID); const suapId = getProcessId();
    if (!frame?.contentWindow || !suapId) return;
    if (state.lcStatus?.listId && !window.confirm('Remontar a lista substitui as linhas salvas (inclusive contas escolhidas na grade). Continuar?')) return;
    state.lcStatus = { suapId, stage: 'collecting', message: 'Remontando a lista de credores...' };
    renderSummary();
    frame.contentWindow.postMessage({ source: 'siages-suap-extension', type: 'siages:suap-lc-rebuild', version: 1, payload: { suapId } }, SIAGES_ORIGIN);
  }
  function closeLcModal() {
    document.getElementById(LC_MODAL_ID)?.remove();
  }
  async function openLcModal({ mode, listId, nome }) {
    if (document.getElementById(LC_MODAL_ID)) return;
    const suapId = getProcessId();
    if (!suapId) return;
    const session = state.authSession || (globalThis.SiagesExtensionAuth?.getSession ? await globalThis.SiagesExtensionAuth.getSession().catch(() => null) : null);
    if (document.getElementById(LC_MODAL_ID)) return;
    const payload = {
      suapId,
      processNumber: getProcessNumber() || '',
      mode,
      theme: state.theme === 'light' ? 'light' : 'dark',
      ...(listId ? { listId } : {}),
      ...(nome ? { nome } : {}),
      extensionSession: session?.accessToken ? { accessToken: session.accessToken } : null,
    };
    const initMessage = {
      source: 'siages-suap-extension',
      type: 'siages:suap-lc-modal-init',
      version: 1,
      payload,
    };
    const overlay = document.createElement('div');
    overlay.id = LC_MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '2147483647', background: 'rgba(15,23,42,.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' });
    const modalPanel = document.createElement('div');
    Object.assign(modalPanel.style, { position: 'relative', width: 'min(960px,96vw)', height: 'min(860px,94vh)', overflow: 'hidden', borderRadius: '12px', background: getModalSurfaceBackground(), boxShadow: '0 25px 50px -12px rgba(0,0,0,.55)' });
    const frame = document.createElement('iframe');
    frame.id = LC_IFRAME_ID;
    frame.src = `${SIAGES_ORIGIN}/suap-extensao/lc`;
    frame.title = 'Lista de Credores do SIAGES';
    frame.allow = 'clipboard-read; clipboard-write';
    Object.assign(frame.style, { width: '100%', height: '100%', border: '0' });
    const cleanup = () => {
      window.removeEventListener('message', receive);
      window.removeEventListener('keydown', onKeyDown);
      closeLcModal();
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') cleanup();
    };
    const receive = (event) => {
      if (isSiagesFrameMessage(event, frame, 'siages:suap-lc-modal-ready')) {
        frame.contentWindow?.postMessage(initMessage, SIAGES_ORIGIN);
      } else if (isSiagesFrameMessage(event, frame, 'siages:suap-lc-modal-saved')) {
        const saved = event.data?.payload || {};
        if (saved.listId && state.lcStatus?.listId === saved.listId) {
          state.lcStatus = {
            ...state.lcStatus,
            found: saved.found ?? state.lcStatus.found,
            pendencias: saved.pendencias ?? state.lcStatus.pendencias,
          };
          renderSummary();
        }
      } else if (isSiagesFrameMessage(event, frame, 'siages:suap-lc-modal-close')) {
        cleanup();
      }
    };
    frame.addEventListener('load', () => frame.contentWindow?.postMessage(initMessage, SIAGES_ORIGIN));
    window.addEventListener('message', receive);
    window.addEventListener('keydown', onKeyDown);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) cleanup(); });
    modalPanel.append(frame);
    overlay.appendChild(modalPanel);
    document.body.appendChild(overlay);
  }
  function renderLcCard(container) {
    const status = state.lcStatus;
    if (!status || status.suapId !== getProcessId()) return;
    // Lista de credores serve apenas para 2 ou mais estudantes: com 1 aluno nao exibe o card.
    if (status.stage === 'single') return;
    if (['ready', 'existing'].includes(status.stage) && status.found === 1 && !(status.expected && status.expected > 1)) return;
    const section = createElement('section', 'suape-section suape-lc-card');
    section.dataset.stage = status.stage;
    section.setAttribute('aria-live', 'polite');
    section.appendChild(createElement('h3', 'suape-section-title', 'Lista de credores'));
    const body = createElement('div', 'suape-lc-body');
    body.appendChild(createElement('p', 'suape-lc-message', status.message));
    if (status.listId) {
      const facts = [`${status.found ?? 0} aluno(s)`];
      if (status.expected) facts.push(`${status.expected} declarado(s)`);
      facts.push(`${status.pendencias ?? 0} pendência(s)`);
      if (status.method === 'ia') facts.push('via IA · conferir');
      body.appendChild(createElement('p', 'suape-lc-facts', facts.join(' · ')));
    }
    (status.warnings || []).slice(0, 3).forEach((warning) => body.appendChild(createElement('p', 'suape-lc-warning', warning)));
    const actions = createElement('div', 'suape-lc-actions');
    if (status.listId) {
      const open = createElement('button', 'suape-button', 'Abrir no SIAGES');
      open.type = 'button';
      open.addEventListener('click', () => { void openLcModal({ mode: 'open', listId: status.listId }); });
      actions.appendChild(open);
    }
    const busy = ['collecting', 'reading', 'ai', 'saving'].includes(status.stage);
    if (!busy) {
      const rebuild = createElement('button', 'suape-button suape-button-secondary', status.listId ? 'Remontar' : 'Tentar novamente');
      rebuild.type = 'button'; rebuild.addEventListener('click', requestLcRebuild);
      actions.appendChild(rebuild);

      const manual = createElement('button', 'suape-button suape-button-secondary', 'Montar manualmente');
      manual.type = 'button';
      const processNumber = getProcessNumber();
      const manualName = processNumber ? `Lista manual — ${processNumber}` : 'Lista manual';
      manual.addEventListener('click', () => { void openLcModal({ mode: 'manual', nome: manualName }); });
      actions.appendChild(manual);
    }
    if (actions.childNodes.length) body.appendChild(actions);
    section.appendChild(body);
    container.appendChild(section);
  }

  // --- RPs / NPs do beneficiario (preview curto no card + modal completo) ------------------------
  const BENEFICIARY_DOCS_PREVIEW_LIMIT = 2;
  let beneficiaryDocsModalState = { query: '', filter: 'all', loadingMore: false, refresh: null };

  function isBeneficiaryDocPending(item) {
    const status = String(item?.estado || '').trim().toLowerCase();
    return Boolean(status) && !/^(pago|paga|realizad[oa]|cancelad[oa]|estornad[oa])/.test(status);
  }
  function formatBeneficiaryDocCode(id) {
    const raw = String(id || '').trim();
    const match = raw.match(/(\d{4}(?:NP|RP)\d+)$/i);
    return match ? match[1].toUpperCase() : raw;
  }
  function formatBeneficiaryDocCopyValue(id) {
    const code = formatBeneficiaryDocCode(id);
    const match = code.match(/(\d{6})$/);
    if (match) return match[1];
    const digits = code.replace(/\D/g, '');
    return digits.length >= 6 ? digits.slice(-6) : code;
  }
  function createBeneficiaryDocRow(item, { rowClass = 'suape-bdocs-row', includeDetails = false } = {}) {
    const row = createElement('div', rowClass);
    const main = createElement('div', 'suape-bdocs-main');
    const code = formatBeneficiaryDocCode(item.id);
    const copyValue = formatBeneficiaryDocCopyValue(item.id);
    const top = createElement('div', 'suape-bdocs-top');
    top.appendChild(createElement('span', 'suape-bdocs-code', code));
    const badge = createElement('span', 'suape-bdocs-badge', item.estado || 'Pendente');
    badge.dataset.pending = String(isBeneficiaryDocPending(item));
    top.appendChild(badge);
    const meta = createElement('div', 'suape-bdocs-meta');
    const parts = [formatDate(item.dataEmissao), formatCurrency(item.valorOriginal)];
    if (includeDetails && item.processo) parts.push(`Proc. ${item.processo}`);
    if (includeDetails && item.empenhoNumero) parts.push(`NE ${item.empenhoNumero}`);
    meta.textContent = parts.filter(Boolean).join(' · ');
    main.append(top, meta);
    const copy = createElement('button', 'suape-copy', '⧉');
    copy.type = 'button';
    copy.title = `Copiar ${copyValue}`;
    copy.setAttribute('aria-label', `Copiar ${copyValue}`);
    copy.addEventListener('click', () => void copyText(copyValue, copy));
    row.append(main, copy);
    return row;
  }
  function selectBeneficiaryDocsPreview(items) {
    if (!Array.isArray(items) || !items.length) return [];
    const pending = items.filter(isBeneficiaryDocPending);
    const others = items.filter((item) => !isBeneficiaryDocPending(item));
    return [...pending, ...others].slice(0, BENEFICIARY_DOCS_PREVIEW_LIMIT);
  }
  function closeBeneficiaryDocsModal() {
    document.getElementById(BENEFICIARY_DOCS_MODAL_ID)?.remove();
    beneficiaryDocsModalState.refresh = null;
    beneficiaryDocsModalState.loadingMore = false;
  }
  function requestMoreBeneficiaryDocs() {
    const docs = state.beneficiaryDocs;
    const frame = document.getElementById(BRIDGE_FRAME_ID);
    const suapId = getProcessId();
    if (!docs || !frame?.contentWindow || !suapId || beneficiaryDocsModalState.loadingMore) return;
    beneficiaryDocsModalState.loadingMore = true;
    beneficiaryDocsModalState.refresh?.();
    frame.contentWindow.postMessage({
      source: 'siages-suap-extension',
      type: 'siages:suap-process-beneficiary-docs-more',
      version: 1,
      payload: { suapId, cpfCnpj: docs.cpfCnpj, page: (docs.page || 1) + 1 },
    }, SIAGES_ORIGIN);
  }
  function openBeneficiaryDocsModal() {
    if (document.getElementById(BENEFICIARY_DOCS_MODAL_ID)) return;
    const docs = state.beneficiaryDocs;
    if (!docs) return;
    beneficiaryDocsModalState = { query: '', filter: 'all', loadingMore: false, refresh: null };

    const overlay = createElement('div', 'suape-bdocs-modal-overlay');
    overlay.id = BENEFICIARY_DOCS_MODAL_ID;
    applyToolkitTheme([overlay]);
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'RPs e NPs do beneficiário');

    const modal = createElement('div', 'suape-bdocs-modal');
    const header = createElement('div', 'suape-bdocs-modal-header');
    const titleBox = document.createElement('div');
    const { lcAluno } = getLcBeneficiaryState();
    const beneficiaryName = lcAluno?.nome || state.snapshot?.process?.beneficiario || docs.cpfCnpj || 'Beneficiário';
    titleBox.append(
      createElement('h3', 'suape-bdocs-modal-title', 'RPs e NPs do beneficiário'),
      createElement('p', 'suape-bdocs-modal-sub', `${beneficiaryName} · ${docs.total || docs.items.length} documento(s)`),
    );
    const closeBtn = createElement('button', 'suape-bdocs-modal-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar modal de RPs e NPs');
    const onKeyDown = (event) => { if (event.key === 'Escape') cleanup(); };
    const cleanup = () => {
      document.removeEventListener('keydown', onKeyDown);
      closeBeneficiaryDocsModal();
    };
    closeBtn.addEventListener('click', cleanup);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) cleanup(); });
    document.addEventListener('keydown', onKeyDown);
    header.append(titleBox, closeBtn);

    const toolbar = createElement('div', 'suape-bdocs-modal-toolbar');
    const search = createElement('input', 'suape-input');
    search.type = 'search';
    search.placeholder = 'Buscar por número, processo, empenho ou situação...';
    const chips = createElement('div', 'suape-bdocs-chips');
    const chipDefs = [
      { id: 'all', label: 'Todas' },
      { id: 'pending', label: 'Pendentes' },
      { id: 'done', label: 'Pagas/Realizadas' },
    ];
    const chipButtons = chipDefs.map(({ id, label }) => {
      const btn = createElement('button', 'suape-bdocs-chip', label);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(id === 'all'));
      btn.addEventListener('click', () => {
        beneficiaryDocsModalState.filter = id;
        chipButtons.forEach((other, index) => other.setAttribute('aria-pressed', String(chipDefs[index].id === id)));
        renderList();
      });
      chips.appendChild(btn);
      return btn;
    });
    toolbar.append(search, chips);

    const body = createElement('div', 'suape-bdocs-modal-body');
    const footer = createElement('div', 'suape-bdocs-modal-footer');
    const countLabel = document.createElement('span');
    const loadMoreBtn = createElement('button', 'suape-button suape-button-secondary', 'Carregar mais');
    loadMoreBtn.type = 'button';
    loadMoreBtn.addEventListener('click', requestMoreBeneficiaryDocs);
    footer.append(countLabel, loadMoreBtn);

    const renderList = () => {
      const currentDocs = state.beneficiaryDocs || docs;
      const items = Array.isArray(currentDocs.items) ? currentDocs.items : [];
      const query = normalizeDocumentReviewText(beneficiaryDocsModalState.query);
      const filtered = items.filter((item) => {
        const pending = isBeneficiaryDocPending(item);
        if (beneficiaryDocsModalState.filter === 'pending' && !pending) return false;
        if (beneficiaryDocsModalState.filter === 'done' && pending) return false;
        if (!query) return true;
        const haystack = normalizeDocumentReviewText([
          item.id,
          formatBeneficiaryDocCode(item.id),
          item.processo,
          item.empenhoNumero,
          item.estado,
        ].filter(Boolean).join(' '));
        return haystack.includes(query);
      });
      body.innerHTML = '';
      if (!filtered.length) {
        body.appendChild(createElement('div', 'suape-empty', 'Nenhuma RP/NP corresponde ao filtro informado.'));
      } else {
        filtered.forEach((item) => body.appendChild(createBeneficiaryDocRow(item, { rowClass: 'suape-bdocs-modal-row', includeDetails: true })));
      }
      const total = Math.max(currentDocs.total || 0, items.length);
      countLabel.textContent = `Exibindo ${filtered.length} de ${total} documento(s)`;
      const hasMore = items.length < total;
      loadMoreBtn.hidden = !hasMore;
      loadMoreBtn.disabled = beneficiaryDocsModalState.loadingMore;
      loadMoreBtn.textContent = beneficiaryDocsModalState.loadingMore ? 'Carregando...' : 'Carregar mais';
    };

    search.addEventListener('input', () => {
      beneficiaryDocsModalState.query = search.value;
      renderList();
    });
    beneficiaryDocsModalState.refresh = renderList;
    renderList();

    modal.append(header, toolbar, body, footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
  }
  function renderBeneficiaryDocsCard(container, cpfCnpj) {
    const docs = state.beneficiaryDocs;
    const digits = String(cpfCnpj || docs?.cpfCnpj || '').replace(/\D/g, '');
    if (digits.length !== 11 && digits.length !== 14) return;
    if (!docs || (docs.suapId && docs.suapId !== getProcessId())) return;

    const total = Math.max(docs.total || 0, (docs.items || []).length);
    const title = total > 0 ? `RPs / NPs (${total})` : 'RPs / NPs';
    appendSection(container, title, (section) => {
      if (docs.error) {
        section.appendChild(createElement('div', 'suape-empty', docs.error));
        return;
      }
      const items = Array.isArray(docs.items) ? docs.items : [];
      if (!items.length) {
        section.appendChild(createElement('div', 'suape-empty', 'Nenhuma RP/NP encontrada para este beneficiário.'));
        return;
      }
      const preview = selectBeneficiaryDocsPreview(items);
      const list = createElement('div', 'suape-bdocs-list');
      preview.forEach((item) => list.appendChild(createBeneficiaryDocRow(item)));
      section.appendChild(list);

      if (total > preview.length) {
        const footer = createElement('div', 'suape-bdocs-footer');
        const openAll = createElement('button', 'suape-button suape-button-secondary suape-full', `Ver todas (${total})`);
        openAll.type = 'button';
        openAll.addEventListener('click', openBeneficiaryDocsModal);
        footer.appendChild(openAll);
        section.appendChild(footer);
      }
    });
  }

  function retrySync() { const frame = document.getElementById(BRIDGE_FRAME_ID); const suapId = getProcessId(); if (frame?.contentWindow && suapId) frame.contentWindow.postMessage({ source: 'siages-suap-extension', type: 'siages:suap-process-retry', version: 1, payload: { suapId } }, SIAGES_ORIGIN); }
  function restartBridge() { document.getElementById(BRIDGE_FRAME_ID)?.remove(); void startProcessSync(); }

  // --- Só processos de liquidação e pagamento são lidos sozinhos (process-classifier.js) ---
  function getProcessDecisionKey(suapId = getProcessId()) { return suapId ? `${PROCESS_DECISION_KEY_PREFIX}${suapId}` : ''; }
  /**
   * Texto de cada documento do processo. Em ofícios e despachos o link só traz o número; o assunto fica ao
   * lado, no mesmo cartão, então sobe até o maior bloco curto que ainda fala de um único documento.
   */
  function collectDocumentTexts() {
    const texts = new Map();
    document.querySelectorAll('a[href*="/documento_eletronico/visualizar_documento"]').forEach((link) => {
      const source = getDocumentSource(link);
      if (!source || texts.has(source.documentId) || link.closest(`#${ROOT_ID}`)) return;
      let block = link;
      for (let level = 0; level < 4 && block.parentElement && block.parentElement !== document.body; level += 1) {
        const parent = block.parentElement;
        const others = Array.from(parent.querySelectorAll('a[href*="/documento_eletronico/visualizar_documento"]'))
          .some((other) => { const item = getDocumentSource(other); return item && item.documentId !== source.documentId; });
        if (others || parent.querySelector(`#${ROOT_ID}, dt`) || cleanText(parent.textContent).length > 400) break;
        block = parent;
      }
      texts.set(source.documentId, cleanText(block.textContent));
    });
    return Array.from(texts.values());
  }
  async function decideProcessRun() {
    const classifier = globalThis.SiagesProcessClassifier;
    const key = getProcessDecisionKey();
    const stored = await storageGet('local', key, null);
    if (stored?.manual || state.reextractRequested || !classifier) return true;
    const page = extractProcessDataFromPage();
    // Fora da página do processo não há Tipo nem a lista de documentos: vale o que foi decidido lá.
    if (!page.tipoProcesso && !MAIN_PROCESS_VIEW_PATH.test(location.pathname)) return !stored?.skipped;
    const result = classifier.classify({ tipo: page.tipoProcesso, assunto: page.assunto, documentos: collectDocumentTexts() });
    if (result.kind === 'desconhecido') return !stored?.skipped;
    if (result.run) {
      if (stored) await storageRemove('local', key);
      return true;
    }
    await storageSet('local', { [key]: { skipped: true, kind: result.kind, at: Date.now() } });
    return false;
  }
  function applySkippedProcess() {
    state.processSkipped = true;
    state.flow = null; state.mappings = [];
    state.syncStatus = { stage: 'ready', message: '' };
    persistProcessState();
    renderSummary();
    // A sincronização das caixas espera este aviso para fechar a aba e seguir a fila.
    try {
      chrome.runtime.sendMessage({
        source: 'siages-extension-process-box-sync', type: 'process-status',
        payload: { ...state.syncStatus, suapId: getProcessId(), status: 'ready' },
      }, () => void chrome.runtime.lastError);
    } catch { /* A extensão pode ter sido atualizada enquanto a aba estava aberta. */ }
  }
  async function startProcessSync() {
    if (!getProcessId() || document.getElementById(BRIDGE_FRAME_ID)) return;
    const run = await decideProcessRun().catch(() => true);
    if (!run && !state.reextractRequested) { applySkippedProcess(); return; }
    state.processSkipped = false;
    openProcessBridge();
  }
  let lastSkippedDocuments = '';
  /** Processo de empenho reaproveitado: passa a ser lido quando a nota ou o recebimento aparece na página. */
  function recheckSkippedProcess() {
    if (!state.processSkipped) return;
    const documents = collectDocumentTexts().join('\n');
    if (documents === lastSkippedDocuments) return;
    lastSkippedDocuments = documents;
    void decideProcessRun().then((run) => {
      if (!run || !state.processSkipped) return;
      state.syncStatus = { stage: 'checking', message: 'Preparando a consulta do processo...' };
      state.processSkipped = false;
      openProcessBridge();
    }).catch(() => undefined);
  }
  /** Refaz tudo (PDF, IA, financeiro e caminho), inclusive em processo que a extensão não leria sozinha. */
  async function requestReextraction() {
    const key = getProcessDecisionKey();
    if (!key || state.reextractRequested || isSyncRunning()) return;
    state.reextractRequested = true;
    state.processSkipped = false;
    state.syncStatus = { stage: 'checking', message: 'Refazendo a extração do processo...' };
    renderSummary();
    await storageSet('local', { [key]: { manual: true, at: Date.now() } });
    document.getElementById(BRIDGE_FRAME_ID)?.remove();
    openProcessBridge();
  }
  function openProcessBridge() {
    if (!getProcessId() || document.getElementById(BRIDGE_FRAME_ID)) return;
    if (!state.hasFinanceSummary) renderFinanceLoading();
    void getExtensionSession().then((session) => {
      if (document.getElementById(BRIDGE_FRAME_ID)) return; const context = buildContext(session); const frame = document.createElement('iframe'); frame.id = BRIDGE_FRAME_ID; frame.src = `${SIAGES_ORIGIN}/suap-extensao/processo-info`; frame.title = 'Sincronização do processo com o SIAGES'; Object.assign(frame.style, { position: 'absolute', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none', border: '0' });
      const postContext = () => frame.contentWindow?.postMessage(context, SIAGES_ORIGIN);
      const receive = async (event) => {
        if (isSiagesFrameMessage(event, frame, 'siages:suap-process-info-ready')) { postContext(); return; }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-process-snapshot')) { state.snapshot = event.data.payload; persistProcessState(); renderSummary(); return; }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-process-sync-status')) {
          state.syncStatus = event.data.payload;
          // O pedido já foi atendido (ou falhou e o iframe o repete em "Tentar novamente").
          if (['queued', 'processing', 'ready', 'error'].includes(state.syncStatus.stage)) state.reextractRequested = false;
          persistProcessState();
          renderSummary();
          if (state.syncStatus.stage === 'error' && !state.hasFinanceSummary) renderFinanceEmpty(state.syncStatus.message);
          try {
            chrome.runtime.sendMessage({
              source: 'siages-extension-process-box-sync',
              type: 'process-status',
              payload: { ...state.syncStatus, suapId: getProcessId(), status: state.syncStatus.stage },
            }, () => void chrome.runtime.lastError);
          } catch { /* A extensão pode ter sido atualizada enquanto a aba estava aberta. */ }
          return;
        }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-process-flow')) {
          state.flow = event.data.payload;
          state.mappings = event.data.payload?.mappings || [];
          if (state.manualStepNodeId && state.flow?.summary) {
            applyStepOverrideToSummary(state.flow.summary, state.manualStepNodeId);
          }
          persistProcessState();
          renderSummary();
          return;
        }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-process-finance-summary')) { renderFinanceSummary(event.data.payload); return; }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-process-beneficiary-docs')) {
          const payload = event.data.payload;
          if (!payload || payload.suapId !== getProcessId()) return;
          const { lcAluno } = getLcBeneficiaryState();
          const lcAlunoDigits = String(lcAluno?.cpf || '').replace(/\D/g, '');
          const payloadDigits = String(payload.cpfCnpj || '').replace(/\D/g, '');
          if (lcAlunoDigits && payloadDigits && payloadDigits !== lcAlunoDigits) return;
          if (payload.append && state.beneficiaryDocs?.cpfCnpj === payload.cpfCnpj) {
            const seen = new Set((state.beneficiaryDocs.items || []).map((item) => item.id));
            const merged = [...(state.beneficiaryDocs.items || [])];
            (payload.items || []).forEach((item) => { if (!seen.has(item.id)) { seen.add(item.id); merged.push(item); } });
            state.beneficiaryDocs = { ...payload, items: merged };
          } else {
            state.beneficiaryDocs = payload;
          }
          beneficiaryDocsModalState.loadingMore = false;
          persistProcessState();
          renderSummary();
          beneficiaryDocsModalState.refresh?.();
          return;
        }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-lc-status')) {
          if (event.data.payload?.suapId !== getProcessId()) return;
          state.lcStatus = event.data.payload; persistProcessState(); renderSummary(); return;
        }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-lc-documents-request')) {
          const suapId = event.data.payload?.suapId; if (suapId !== getProcessId()) return;
          let documents = []; let error;
          try { documents = await collectLcDocuments(); } catch (caught) { error = caught instanceof Error ? caught.message : 'Falha ao ler os documentos do processo.'; }
          const transfer = documents.map((item) => item.bytes).filter(Boolean);
          frame.contentWindow?.postMessage({ source: 'siages-suap-extension', type: 'siages:suap-lc-documents-result', version: 1, payload: { suapId, documents, ...(error ? { error } : {}) } }, SIAGES_ORIGIN, transfer);
          return;
        }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-aluno-request')) {
          const suapId = event.data.payload?.suapId; if (suapId !== getProcessId()) return;
          const alunos = await fetchAlunosByMatricula(event.data.payload?.matriculas);
          frame.contentWindow?.postMessage({ source: 'siages-suap-extension', type: 'siages:suap-aluno-result', version: 1, payload: { suapId, alunos } }, SIAGES_ORIGIN);
          return;
        }
        if (isSiagesFrameMessage(event, frame, 'siages:suap-process-pdf-request')) {
          const suapId = event.data.payload?.suapId; if (suapId !== getProcessId()) return;
          try { const bytes = await downloadProcessPdfFromSuap(suapId, (message) => { state.syncStatus = { stage: 'requesting-pdf', message }; renderSummary(); }); frame.contentWindow?.postMessage({ source: 'siages-suap-extension', type: 'siages:suap-process-pdf-result', version: 1, payload: { suapId, bytes } }, SIAGES_ORIGIN, [bytes]); }
          catch (error) { frame.contentWindow?.postMessage({ source: 'siages-suap-extension', type: 'siages:suap-process-pdf-result', version: 1, payload: { suapId, error: error instanceof Error ? error.message : 'Falha ao gerar o PDF.' } }, SIAGES_ORIGIN); }
        }
      };
      frame.addEventListener('load', postContext); window.addEventListener('message', receive); document.body.appendChild(frame);
    }).catch((error) => { state.reextractRequested = false; state.syncStatus = { stage: 'error', message: error instanceof Error ? error.message : 'Não foi possível autenticar.', retryable: false }; renderSummary(); renderFinanceEmpty(state.syncStatus.message); });
  }

  function fitToolkitToHost(host, root) {
    if (!host || !root || root.dataset.scanned !== 'true') return;
    let target = host;
    let style = window.getComputedStyle(target);
    let pt = parseFloat(style.paddingTop) || 0;
    let pr = parseFloat(style.paddingRight) || 0;
    let pl = parseFloat(style.paddingLeft) || 0;

    if ((pt === 0 && pr === 0 && pl === 0) && target.parentElement) {
      const parentStyle = window.getComputedStyle(target.parentElement);
      const parentPt = parseFloat(parentStyle.paddingTop) || 0;
      const parentPr = parseFloat(parentStyle.paddingRight) || 0;
      const parentPl = parseFloat(parentStyle.paddingLeft) || 0;
      if (parentPt > 0 || parentPr > 0 || parentPl > 0) {
        target = target.parentElement;
        style = parentStyle;
        pt = parentPt; pr = parentPr; pl = parentPl;
      }
    }

    if (pt > 0 || pr > 0 || pl > 0) {
      root.style.setProperty('margin-top', `-${pt}px`, 'important');
      root.style.setProperty('margin-right', `-${pr}px`, 'important');
      root.style.setProperty('margin-left', `-${pl}px`, 'important');
      root.style.setProperty('width', `calc(100% + ${pl + pr}px)`, 'important');
      root.style.setProperty('max-width', `calc(100% + ${pl + pr}px)`, 'important');
    }

    const borderRadius = style.borderRadius;
    if (borderRadius && borderRadius !== '0px') {
      const shell = root.querySelector('.suape-shell');
      if (shell) {
        shell.style.borderTopLeftRadius = borderRadius;
        shell.style.borderTopRightRadius = borderRadius;
      }
    }
  }

  async function installToolkit() {
    if (!getProcessId() || document.getElementById(ROOT_ID)) return;
    const processMappingKey = getProcessMappingKey();
    const [collapsed, storedSnippets, selectedMappingId, storedCollapsedSections, storedPreferences, storedPolicy, initialSession] = await Promise.all([
      storageGet('local', COLLAPSED_KEY, false),
      storageGet('sync', SNIPPETS_KEY, null),
      storageGet('local', processMappingKey, ''),
      storageGet('local', SECTIONS_COLLAPSED_KEY, []),
      userPreferencesApi ? storageGet('sync', userPreferencesApi.STORAGE_KEY, null) : null,
      storageGet('local', SUMMARY_BLOCKS_POLICY_KEY, null),
      globalThis.SiagesExtensionAuth?.getSession ? globalThis.SiagesExtensionAuth.getSession().catch(() => null) : null,
      loadCustomDespachoModels().catch(() => []),
    ]);
    // Antes do primeiro desenho, para os blocos ocultos e o card de login não piscarem.
    state.authSession = initialSession?.accessToken ? initialSession : null;
    updateSuperAdminState(initialSession);
    applyUserPreferences(storedPreferences);
    applySummaryBlocksPolicy(storedPolicy);
    refreshSummaryBlocksPolicy();
    const hasPersistedProcessState = await restorePersistedProcessState();
    const host = findToolkitHost();
    const compactCollapsible = isCompactCollapsiblePage(host);
    state.detectedSuapTheme = detectCurrentSuapTheme(host);
    state.theme = state.detectedSuapTheme?.detected ? state.detectedSuapTheme.mode : 'dark';
    state.collapsed = compactCollapsible ? true : Boolean(collapsed);
    state.selectedMappingId = typeof selectedMappingId === 'string' ? selectedMappingId : '';
    state.snippets = storedSnippets && Object.keys(storedSnippets).length ? storedSnippets : { ...DEFAULT_SNIPPETS };
    if (Array.isArray(storedCollapsedSections) && storedCollapsedSections.length && !state.collapsedSections?.size) {
      state.collapsedSections = new Set(storedCollapsedSections);
    }
    const stepKey = getProcessCurrentStepKey(state.selectedMappingId);
    const storedManualStep = await storageGet('local', stepKey, '');
    if (storedManualStep && typeof storedManualStep === 'string') {
      state.manualStepNodeId = storedManualStep;
    }
    if (state.manualStepNodeId && state.flow?.summary) {
      applyStepOverrideToSummary(state.flow.summary, state.manualStepNodeId);
    }
    if (!storedSnippets) await storageSet('sync', { [SNIPPETS_KEY]: state.snippets });
    const root = buildShell(compactCollapsible); isolateTabTitles(root); host.prepend(root); fitToolkitToHost(host, root);
    applyToolkitTheme([root], host);
    suapThemeWatcherDispose?.();
    suapThemeWatcherDispose = getSuapThemeApi()?.watchSuapTheme?.((nextTheme) => {
      state.detectedSuapTheme = nextTheme;
      applyToolkitTheme([], host);
      renderSettings();
    }, { hostEl: host }) || null;
    renderSummary(hasPersistedProcessState ? state.snapshot : { process: null, fallback: { suapId: getProcessId(), processNumber: getProcessNumber(), processUrl: getProcessUrl() } });
    renderShortcuts(); renderAiPanel(); renderSettings();
    if (state.hasFinanceSummary) renderFinanceSummary(state.financeSummary);
    selectTab(state.activeTab || 'summary'); installDocumentAnalysis(); syncProcessToRegistry();
    installPageCopyButtons();
    await startProcessSync();
  }
  window.addEventListener('pagehide', persistProcessState);
  globalThis.chrome?.storage?.onChanged?.addListener((changes, area) => { if (area === 'sync' && changes[SNIPPETS_KEY]) { state.snippets = changes[SNIPPETS_KEY].newValue || { ...DEFAULT_SNIPPETS }; renderShortcuts(); } });
  if (userPreferencesApi) void storageGet('sync', userPreferencesApi.STORAGE_KEY, null).then(applyUserPreferences);
  globalThis.chrome?.storage?.onChanged?.addListener((changes, area) => {
    if ((area === 'local' || area === 'sync') && changes?.[LEARNED_DEDUCTION_PATTERNS_KEY]) {
      learnedDeductionStoreCache = changes[LEARNED_DEDUCTION_PATTERNS_KEY].newValue || null;
      if (state.snapshot && document.getElementById(ROOT_ID)) renderSummary();
    }
    if ((area === 'sync' || area === 'local') && changes?.[CUSTOM_DESPACHO_MODELS_KEY]) {
      void loadCustomDespachoModels();
    }
    if (area === 'local' && changes?.['siages-user-campus-uasg']) {
      state.campusUasg = String(changes['siages-user-campus-uasg'].newValue || '').trim();
      if (state.snapshot && document.getElementById(ROOT_ID)) renderSummary();
    }
    if (area === 'local' && changes?.[SUMMARY_BLOCKS_POLICY_KEY]) {
      applySummaryBlocksPolicy(changes[SUMMARY_BLOCKS_POLICY_KEY].newValue);
    }
    if (area === 'local' && changes?.['siages-extension-session']) {
      const applySessionChange = (session) => {
        const nextSession = session?.accessToken ? session : null;
        const authChanged = Boolean(nextSession) !== Boolean(state.authSession?.accessToken);
        const campusChanged = String(nextSession?.campusUasg || '') !== String(state.authSession?.campusUasg || '');
        state.authSession = nextSession;
        updateSuperAdminState(nextSession);
        if ((authChanged || campusChanged) && document.getElementById(ROOT_ID)) {
          renderSummary();
          if (authChanged && nextSession) restartBridge();
        }
      };
      if (globalThis.SiagesExtensionAuth?.getSession) {
        void globalThis.SiagesExtensionAuth.getSession().then(applySessionChange).catch(() => applySessionChange(null));
      } else {
        applySessionChange(changes['siages-extension-session'].newValue);
      }
    }
    const change = userPreferencesApi && area === 'sync' ? changes?.[userPreferencesApi.STORAGE_KEY] : null;
    if (change) applyUserPreferences(change.newValue);
  });
  globalThis.chrome?.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
    if (message?.source === 'suape-process-registry' && message?.type === 'get-process-data') {
      sendResponse({
        processData: {
          suapId: getProcessId(),
          processNumber: getProcessNumber(),
          process: state.snapshot?.process || null,
          fields: extractProcessDataFromPage().fields || [],
          openedAt: PAGE_OPENED_AT,
          title: document.title,
          url: location.href,
        },
      });
      return true;
    }
    return undefined;
  });
  window.__siagesSuapProcessDocument = { isScannedDocumentPage, getProcessId, getProcessNumber, buildContext, parseProcessRoute, installToolkit, installButton: installToolkit, installFinancePanel: openProcessBridge, openFinanceBridge: openProcessBridge, renderFinanceSummary, renderAiPanel, openModal, closeModal, consumeDespachoHash, openBeneficiaryDocsModal, closeBeneficiaryDocsModal, openDocumentAnalysisModal, closeDocumentAnalysisModal, scanDocumentCards, installDocumentAnalysis, disposeDocumentAnalysis, classifyDocumentForAnalysis, downloadProcessPdfFromSuap, htmlToBlockText, collectLcDocumentSources, collectLcDocuments, parseAlunoPage, fetchAlunosByMatricula, readDefinitionField, renderLcCard, requestLcRebuild, normalizeSnippetKey, selectTab, retrySync, requestReextraction, collectDocumentTexts, applyToolkitTheme, toggleMaximized, toggleCollapsed, syncProcessToRegistry, normalizeContratosInvoiceNumber, buildContratosFaturaUrl, buildContratosEditUrl };
  if (!window.__SIAGES_SUAP_PROCESS_TEST__) {
    void Promise.resolve(installToolkit()).then(() => {
      const acao = consumeDespachoHash();
      if (acao && getProcessId()) openModal(acao);
    }).catch(() => undefined);
  }
})();
