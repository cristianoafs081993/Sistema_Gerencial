(function () {
  if (window.__suapeCommandPaletteLoaded) return;
  window.__suapeCommandPaletteLoaded = true;

  const COMMAND_PALETTE_SOURCE = 'siages-command-palette';
  let commandPaletteDisposed = false;
  let overlayEl = null;
  let detailOverlayEl = null;

  let isTopFrame = true;
  try {
    isTopFrame = window === window.top;
  } catch (_) {
    isTopFrame = false;
  }

  function isPaletteVisible() {
    return Boolean(
      overlayEl?.classList?.contains('suape-cp-visible')
      || detailOverlayEl?.classList?.contains('suape-cp-visible'),
    );
  }

  function isEmbeddedPdfElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const id = String(el.id || '');
    if (/^(?:siages-|suape-)/i.test(id)) return false;

    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'EMBED' || tag === 'OBJECT') {
      const type = String(el.getAttribute?.('type') || el.type || '').toLowerCase();
      const src = String(el.getAttribute?.('src') || el.getAttribute?.('data') || el.src || el.data || '').toLowerCase();
      if (type.includes('pdf')) return true;
      if (/(?:\.pdf\b|original=sim|visualizar_documento_digitalizado|blob:|about:blank)/i.test(src)) return true;
      if (!type && !src) return true;
      return false;
    }

    if (tag === 'IFRAME') {
      const src = String(el.getAttribute?.('src') || el.src || '').toLowerCase();
      let contentType = '';
      let hasFrameForwarder = false;
      let hasUnprotectedPdfPlugin = false;
      try {
        const cw = el.contentWindow;
        const cd = el.contentDocument;
        contentType = String(cd?.contentType || '').toLowerCase();
        hasFrameForwarder = Boolean(cw?.__suapeCommandPaletteFrameForwarderLoaded || cw?.__suapeCommandPaletteLoaded);
        if (cd && hasFrameForwarder) {
          const plugins = cd.querySelectorAll?.('embed, object') || [];
          hasUnprotectedPdfPlugin = Array.from(plugins).some(
            (plugin) => isEmbeddedPdfElement(plugin) && (!cw.__suapePdfGuardActive || cd.activeElement === plugin),
          );
        }
      } catch (_) {
        // Iframe cross-origin
      }
      if (hasFrameForwarder && !hasUnprotectedPdfPlugin && !contentType.includes('pdf')) {
        return false;
      }
      if (contentType.includes('pdf')) return true;
      if (/(?:\.pdf\b|original=sim|visualizar_documento_digitalizado)/i.test(src)) return true;
      if (/\/visualizar_documento_digitalizado\//i.test(window.location?.pathname || '')) return true;
      return false;
    }

    return false;
  }

  function focusHostBodyWithoutScroll() {
    const host = document.body || document.documentElement;
    if (!host) return false;
    if (!host.hasAttribute('tabindex')) {
      host.setAttribute('tabindex', '-1');
      if (host.style && !host.style.outline) {
        host.style.outline = 'none';
      }
    }
    try {
      host.focus({ preventScroll: true });
    } catch (_) {
      try { host.focus(); } catch (_) {}
    }
    try { window.focus?.(); } catch (_) {}
    return true;
  }

  function reclaimFocusFromEmbeddedPdf() {
    if (commandPaletteDisposed || isPaletteVisible()) return false;
    const active = document.activeElement;
    if (!isEmbeddedPdfElement(active)) return false;
    try { active.blur?.(); } catch (_) {}
    return focusHostBodyWithoutScroll();
  }

  function installEmbeddedPdfFocusGuard() {
    let disposed = false;
    const timers = new Set();
    let observer = null;

    const scheduleTimer = (delayMs) => {
      const id = setTimeout(() => {
        timers.delete(id);
        if (!disposed) reclaimFocusFromEmbeddedPdf();
      }, delayMs);
      timers.add(id);
    };

    const scheduleReclaim = () => {
      if (disposed || commandPaletteDisposed) return;
      scheduleTimer(80);
      scheduleTimer(220);
    };

    const onFocusIn = (event) => {
      if (disposed || commandPaletteDisposed) return;
      if (isEmbeddedPdfElement(event?.target) || isEmbeddedPdfElement(document.activeElement)) {
        scheduleReclaim();
      }
    };

    const onWindowBlur = () => {
      if (disposed || commandPaletteDisposed) return;
      if (document.visibilityState === 'hidden') return;
      scheduleReclaim();
    };

    const onCaptureLoad = (event) => {
      if (disposed || commandPaletteDisposed) return;
      if (isEmbeddedPdfElement(event?.target)) {
        reclaimFocusFromEmbeddedPdf();
        scheduleReclaim();
      }
    };

    document.addEventListener('focusin', onFocusIn, true);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('load', onCaptureLoad, true);

    const startObserver = () => {
      const target = document.body || document.documentElement;
      if (!target || typeof MutationObserver === 'undefined' || observer) return;
      observer = new MutationObserver(() => {
        if (disposed || commandPaletteDisposed) return;
        if (isEmbeddedPdfElement(document.activeElement)) {
          reclaimFocusFromEmbeddedPdf();
          scheduleReclaim();
        }
      });
      observer.observe(target, { childList: true, subtree: true });
    };

    const onDomReady = () => {
      if (disposed || commandPaletteDisposed) return;
      startObserver();
      reclaimFocusFromEmbeddedPdf();
    };

    startObserver();
    reclaimFocusFromEmbeddedPdf();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onDomReady);
    }

    try { window.__suapePdfGuardActive = true; } catch (_) {}

    return () => {
      disposed = true;
      for (const id of timers) clearTimeout(id);
      timers.clear();
      document.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('load', onCaptureLoad, true);
      document.removeEventListener('DOMContentLoaded', onDomReady);
      observer?.disconnect();
      observer = null;
      try { delete window.__suapePdfGuardActive; } catch (_) {}
    };
  }

  if (!isTopFrame) {
    window.__suapeCommandPaletteFrameForwarderLoaded = true;
    const cleanupChildPdfGuard = installEmbeddedPdfFocusGuard();
    let lastForwardedKeydownEvent = null;

    const frameKeydownHandler = (e) => {
      if (commandPaletteDisposed) return;
      if (e === lastForwardedKeydownEvent) return;
      lastForwardedKeydownEvent = e;

      const isCtrlOrMetaK = (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK');
      if (isCtrlOrMetaK) {
        e.preventDefault();
        e.stopPropagation();
        try {
          window.top?.postMessage({ source: COMMAND_PALETTE_SOURCE, action: 'toggle-command-palette' }, '*');
        } catch (_) {}
        try {
          if (globalThis.chrome?.runtime?.sendMessage) {
            chrome.runtime.sendMessage({ source: COMMAND_PALETTE_SOURCE, type: 'toggle-in-top-frame' }, () => {
              void chrome.runtime?.lastError;
            });
          }
        } catch (_) {}
      } else if (e.key === 'Escape') {
        try {
          window.top?.postMessage({ source: COMMAND_PALETTE_SOURCE, action: 'close-command-palette' }, '*');
        } catch (_) {}
        try {
          if (globalThis.chrome?.runtime?.sendMessage) {
            chrome.runtime.sendMessage({ source: COMMAND_PALETTE_SOURCE, type: 'close-in-top-frame' }, () => {
              void chrome.runtime?.lastError;
            });
          }
        } catch (_) {}
      }
    };

    window.addEventListener('keydown', frameKeydownHandler, true);
    document.addEventListener('keydown', frameKeydownHandler, true);

    window.__suapeSolrecfin = {
      destroy: () => {
        commandPaletteDisposed = true;
        cleanupChildPdfGuard();
        window.removeEventListener('keydown', frameKeydownHandler, true);
        document.removeEventListener('keydown', frameKeydownHandler, true);
        delete window.__suapeCommandPaletteFrameForwarderLoaded;
      },
    };
    return;
  }

  const VOID_HTML_TAGS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr',
  ]);
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function decodeHtmlEntities(str) {
    return String(str).replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|#0?39|apos|nbsp);/gi, (match, entity) => {
      const lower = entity.toLowerCase();
      if (lower === 'amp') return '&';
      if (lower === 'lt') return '<';
      if (lower === 'gt') return '>';
      if (lower === 'quot') return '"';
      if (lower === 'apos' || lower === '#39' || lower === '#039') return "'";
      if (lower === 'nbsp') return '\u00a0';
      if (lower.startsWith('#x')) {
        const code = Number.parseInt(lower.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      if (lower.startsWith('#')) {
        const code = Number.parseInt(lower.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      return match;
    });
  }

  function parseSafeHtmlFragment(html) {
    const raw = String(html ?? '');
    const fragment = document.createDocumentFragment();
    const stack = [{ node: fragment, inSvg: false, tag: '' }];
    let pos = 0;

    while (pos < raw.length) {
      if (raw[pos] !== '<') {
        const nextLt = raw.indexOf('<', pos);
        const textEnd = nextLt === -1 ? raw.length : nextLt;
        const text = decodeHtmlEntities(raw.slice(pos, textEnd));
        if (text) stack[stack.length - 1].node.appendChild(document.createTextNode(text));
        pos = textEnd;
        continue;
      }

      if (raw.startsWith('<!--', pos)) {
        const commentEnd = raw.indexOf('-->', pos + 4);
        pos = commentEnd === -1 ? raw.length : commentEnd + 3;
        continue;
      }

      if (raw.startsWith('</', pos)) {
        const closeEnd = raw.indexOf('>', pos + 2);
        if (closeEnd === -1) break;
        const closeTag = raw.slice(pos + 2, closeEnd).trim().toLowerCase();
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].tag === closeTag) {
            stack.length = i;
            break;
          }
        }
        pos = closeEnd + 1;
        continue;
      }

      let cursor = pos + 1;
      const tagMatch = raw.slice(cursor).match(/^[a-zA-Z0-9:-]+/);
      if (!tagMatch) {
        stack[stack.length - 1].node.appendChild(document.createTextNode('<'));
        pos += 1;
        continue;
      }
      const rawTagName = tagMatch[0];
      const tagLower = rawTagName.toLowerCase();
      cursor += rawTagName.length;

      const attrs = [];
      let selfClosing = false;
      while (cursor < raw.length) {
        while (cursor < raw.length && /\s/.test(raw[cursor])) cursor += 1;
        if (cursor >= raw.length) break;
        if (raw[cursor] === '>') {
          cursor += 1;
          break;
        }
        if (raw[cursor] === '/' && raw[cursor + 1] === '>') {
          selfClosing = true;
          cursor += 2;
          break;
        }
        const nameMatch = raw.slice(cursor).match(/^[^\s=/>]+/);
        if (!nameMatch) {
          cursor += 1;
          continue;
        }
        const attrName = nameMatch[0];
        cursor += attrName.length;
        while (cursor < raw.length && /\s/.test(raw[cursor])) cursor += 1;
        let attrValue = '';
        if (raw[cursor] === '=') {
          cursor += 1;
          while (cursor < raw.length && /\s/.test(raw[cursor])) cursor += 1;
          const quote = raw[cursor];
          if (quote === '"' || quote === "'") {
            cursor += 1;
            const valueStart = cursor;
            const valueEnd = raw.indexOf(quote, cursor);
            if (valueEnd === -1) {
              attrValue = raw.slice(valueStart);
              cursor = raw.length;
            } else {
              attrValue = raw.slice(valueStart, valueEnd);
              cursor = valueEnd + 1;
            }
          } else {
            const unquotedMatch = raw.slice(cursor).match(/^[^\s>]+/);
            if (unquotedMatch) {
              attrValue = unquotedMatch[0];
              cursor += attrValue.length;
            }
          }
        }
        attrs.push([attrName, decodeHtmlEntities(attrValue)]);
      }

      const parentCtx = stack[stack.length - 1];
      const isSvg = tagLower === 'svg' || (parentCtx.inSvg && tagLower !== 'foreignobject');
      const el = isSvg
        ? document.createElementNS(SVG_NS, rawTagName)
        : document.createElement(tagLower);

      for (const [attrName, attrValue] of attrs) {
        if (isSvg && attrName === 'xmlns') continue;
        el.setAttribute(attrName, attrValue);
      }

      parentCtx.node.appendChild(el);
      if (!selfClosing && !VOID_HTML_TAGS.has(tagLower)) {
        stack.push({ node: el, inSvg: isSvg, tag: tagLower });
      }
      pos = cursor;
    }

    return fragment;
  }

  function replaceElementChildren(element, content) {
    if (!element) return;
    if (typeof element.replaceChildren === 'function') {
      if (content) element.replaceChildren(content);
      else element.replaceChildren();
      return;
    }
    while (element.firstChild) element.removeChild(element.firstChild);
    if (content) element.appendChild(content);
  }

  let cachedTrustedHtmlPolicy;
  let bypassInnerHtmlSink = false;

  function getTrustedHtmlPolicy() {
    if (cachedTrustedHtmlPolicy !== undefined) return cachedTrustedHtmlPolicy;
    cachedTrustedHtmlPolicy = null;
    try {
      const tt = globalThis.trustedTypes;
      if (tt?.defaultPolicy?.createHTML) {
        cachedTrustedHtmlPolicy = tt.defaultPolicy;
        return cachedTrustedHtmlPolicy;
      }
      if (typeof tt?.createPolicy === 'function') {
        for (const name of ['siages-command-palette', 'default']) {
          try {
            cachedTrustedHtmlPolicy = tt.createPolicy(name, { createHTML: (value) => String(value) });
            return cachedTrustedHtmlPolicy;
          } catch (_) {}
        }
      }
    } catch (_) {}
    return cachedTrustedHtmlPolicy;
  }

  function setElementHtml(element, html) {
    if (!element) return;
    const raw = String(html ?? '');
    if (!raw) {
      replaceElementChildren(element, null);
      return;
    }

    if (!bypassInnerHtmlSink) {
      try {
        const policy = getTrustedHtmlPolicy();
        element.innerHTML = policy ? policy.createHTML(raw) : raw;
        return;
      } catch (_) {
        bypassInnerHtmlSink = true;
      }
    }

    try {
      const parserDoc = document.implementation?.createHTMLDocument?.('');
      if (parserDoc) {
        const template = parserDoc.createElement('template');
        template.innerHTML = raw;
        const fragment = document.importNode(template.content, true);
        replaceElementChildren(element, fragment);
        return;
      }
    } catch (_) {}

    replaceElementChildren(element, parseSafeHtmlFragment(raw));
  }

  const SUPABASE_URL = 'https://mnqhwyrzhgykjlyyqodd.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1ucWh3eXJ6aGd5a2pseXlxb2RkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAyNzk4NjIsImV4cCI6MjA4NTg1NTg2Mn0.g9h5nF0l8yKG-yjQRI8i_mq084IzKTrH64F2FpreVIg';
  const SIAGES_APP_URL = 'https://www.siages.com.br';
  const SUAP_APP_URL = 'https://suap.ifrn.edu.br';
  const IS_SUAP_PAGE = window.location.hostname === 'suap.ifrn.edu.br';
  const IS_SIAFI_PAGE = window.location.protocol === 'https:' && window.location.hostname === 'siafi.tesouro.gov.br';
  const IS_SIAGES_PAGE = window.location.hostname === 'www.siages.com.br';
  const DEFAULT_CAMPUS_UASG = '158366';
  const USER_CAMPUS_STORAGE_KEY = 'siages-user-campus-uasg';
  const IFRN_CAMPUS_NAMES = {
    '152711': 'Natal - Cidade Alta',
    '152756': 'Parnamirim',
    '152757': 'Nova Cruz',
    '154582': 'São Gonçalo do Amarante',
    '154838': 'Ceará-Mirim',
    '154839': 'Canguaretama',
    '154840': 'São Paulo do Potengi',
    '158155': 'Reitoria',
    '158365': 'Mossoró',
    '158366': 'Currais Novos',
    '158367': 'Ipanguaçu',
    '158368': 'Natal - Zona Norte',
    '158369': 'Natal - Central',
    '158370': 'Caicó',
    '158371': 'Apodi',
    '158372': 'Santa Cruz',
    '158373': 'João Câmara',
    '158374': 'Pau dos Ferros',
    '158375': 'Macau',
    '158882': 'Parelhas',
    '158887': 'Lajes',
    '158896': 'Touros',
    '158897': 'São Miguel',
    '158898': 'Umarizal',
  };

  let empenhosCache = null;
  let contratosCache = null;
  let cachedCampusUasg = DEFAULT_CAMPUS_UASG;
  let loadedCampusUasg = null;
  let isFetching = false;
  let activeScope = 'all'; // 'all' | 'empenhos' | 'contratos' | 'screens' | 'actions'
  let currentResults = [];
  let selectedIndex = 0;
  let condhSearchState = { key: '', status: 'idle', data: [], total: 0, page: 1, error: '' };
  let condhRequestSequence = 0;
  let condhPermissionToken = '';
  let condhPermissionPromise = null;
  let comprarState = { key: '', status: 'idle', proprias: [], ifrn: [], error: '' };
  // Pregões do próprio campus sem registro de preços (sem ata): consulta à parte, para não atrasar as atas.
  let comprarPregoes = { key: '', status: 'idle', itens: [], error: '' };
  let comprarPregoesSequence = 0;
  let comprarCarona = { key: '', status: 'idle', itens: [], codigos: [], error: '' };
  let comprarCaronaOpen = false;
  const COMPRAR_CARONA_TIMEOUT_MS = 60000;
  // Blocos do comprar abertos com "Ver mais"; valem só para a busca atual (key).
  let comprarExpanded = { key: '', groups: new Set() };
  let comprarRequestSequence = 0;
  let comprarDebounceTimer = null;
  const SOLRECFIN_STORAGE_KEY = 'siages_solrecfin_entries';
  let solrecfinEntries = [];
  let solrecfinReady;
  let solrecfinQueue = Promise.resolve();
  let solrecfinDayTimer = null;
  let solrecfinSelectedDay = null;
  let solrecfinNativeTimer = null;

  // DOM Elements
  let dialogEl = null;
  let inputEl = null;
  let listEl = null;
  let detailDialogEl = null;
  // Modo ampliado: lista à esquerda e painel de detalhes do item selecionado à direita.
  let previewPaneEl = null;
  let previewBodyEl = null;
  let previewTitleEl = null;
  let previewTimer = null;
  let previewResultKey = '';
  let paletteReturnFocus = null;
  let processBadgesCleanup = () => {};
  let pdfFocusGuardCleanup = () => {};

  function normalizeSolrecfinText(value) {
    return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function solrecfinDay(value = new Date()) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    const read = type => parts.find(part => part.type === type)?.value;
    return `${read('year')}-${read('month')}-${read('day')}`;
  }

  function solrecfinDays(now = new Date()) {
    const today = solrecfinDay(now);
    const reference = new Date(`${today}T12:00:00-03:00`);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(reference);
      date.setUTCDate(date.getUTCDate() - index);
      return solrecfinDay(date);
    });
  }

  // O relatório mensal guarda o mês atual e os 12 anteriores; o resumo diário continua com 7 dias.
  const SOLRECFIN_REPORT_MONTHS = 13;

  function solrecfinMonths(now = new Date()) {
    const [year, month] = solrecfinDay(now).split('-').map(Number);
    return Array.from({ length: SOLRECFIN_REPORT_MONTHS }, (_, index) => {
      const date = new Date(Date.UTC(year, month - 1 - index, 1));
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    });
  }

  function retainSolrecfinHistory(entries, now = new Date()) {
    const months = new Set(solrecfinMonths(now));
    return (Array.isArray(entries) ? entries : []).filter(entry => entry?.captureId && entry.ug !== SOLRECFIN_REITORIA_UG)
      .map(entry => ({ ...entry, day: solrecfinDay(entry.capturedAt) }))
      .filter(entry => entry.day && months.has(entry.day.slice(0, 7)));
  }

  async function refreshSolrecfinHistory() {
    solrecfinEntries = retainSolrecfinHistory(await readSolrecfinStorage());
  }

  function queueSolrecfinChange(change) {
    const operation = solrecfinQueue.then(async () => {
      await solrecfinReady;
      await refreshSolrecfinHistory();
      return change();
    });
    solrecfinQueue = operation.catch(() => {});
    return operation;
  }

  function solrecfinFields(record) {
    return (record?.sections || []).flatMap(section => (section?.fields || []).map(field => ({
      ...field,
      sectionKey: section.key,
      sectionTitle: section.title,
    })));
  }

  function solrecfinMoneyToCents(value) {
    if (value === null || value === undefined || typeof value === 'boolean') return null;
    let raw = String(value).trim().replace(/R\$|\s/gi, '').replace(/[^\d,.-]/g, '');
    if (!raw || !/[\d]/.test(raw)) return null;
    const negative = raw.startsWith('-');
    raw = raw.replace(/-/g, '');
    const comma = raw.lastIndexOf(','), dot = raw.lastIndexOf('.');
    let integer = raw, decimal = '';
    if (comma >= 0 && dot >= 0) {
      const separator = comma > dot ? comma : dot;
      integer = raw.slice(0, separator).replace(/[.,]/g, '');
      decimal = raw.slice(separator + 1).replace(/\D/g, '');
    } else if (comma >= 0) {
      const tail = raw.slice(comma + 1).replace(/\D/g, '');
      if (tail.length <= 2) { integer = raw.slice(0, comma).replace(/\./g, ''); decimal = tail; }
      else integer = raw.replace(/,/g, '');
    } else if (dot >= 0) {
      const tail = raw.slice(dot + 1).replace(/\D/g, '');
      if (tail.length <= 2) { integer = raw.slice(0, dot).replace(/,/g, ''); decimal = tail; }
      else integer = raw.replace(/\./g, '');
    }
    const cents = Number.parseInt(integer.replace(/\D/g, '') || '0', 10) * 100 + Number.parseInt((decimal + '00').slice(0, 2), 10);
    return (negative ? -1 : 1) * cents;
  }

  function solrecfinFindValue(fields, matcher) {
    const field = fields.find(candidate => matcher.test(normalizeSolrecfinText(candidate.label)) && solrecfinMoneyToCents(candidate.value) !== null);
    return field ? { field, cents: solrecfinMoneyToCents(field.value) } : null;
  }

  // NPs emitidas pela UG da Reitoria não exigem solicitação de recursos: não entram no solrecfin.
  const SOLRECFIN_REITORIA_UG = '158155';

  function solrecfinUg(record, basicFields = solrecfinFields(record).filter(field => field.sectionKey === 'dados-basicos')) {
    const field = basicFields.find(candidate => /ugEmitente/i.test(String(candidate.id || '')))
      || basicFields.find(candidate => /^ug\s+emitente|^unidade\s+gestora\s+emitente/.test(normalizeSolrecfinText(candidate.label)));
    return String(record?.document?.ug || field?.value || '').match(/\d{6}/)?.[0] || '';
  }

  function isSolrecfinReitoria(entryOrRecord) {
    const ug = typeof entryOrRecord?.ug === 'string' ? entryOrRecord.ug : solrecfinUg(entryOrRecord);
    return ug === SOLRECFIN_REITORIA_UG;
  }

  function buildSolrecfinEntry(record) {
    const fields = solrecfinFields(record);
    const basicFields = fields.filter(field => field.sectionKey === 'dados-basicos');
    const allText = [
      record?.document?.type,
      record?.document?.year,
      ...fields.flatMap(field => [field.label, field.value]),
      ...(record?.sections || []).flatMap(section => [section.text, ...(section.tables || []).flatMap(table => [table.headers, ...(table.rows || []).flatMap(row => row.map(cell => cell.text))])]),
    ].flat().filter(value => value !== null && value !== undefined).join(' ');
    const normalizedText = normalizeSolrecfinText(allText);
    const valueMatch = solrecfinFindValue(basicFields, /valor\s+(?:do\s+)?documento|valor\s+da\s+liquidacao|valor\s+liquidado/)
      || solrecfinFindValue(fields, /valor\s+(?:do\s+)?documento|valor\s+da\s+liquidacao|valor\s+liquidado/)
      || solrecfinFindValue(fields, /^valor$/);
    const documentYear = String(record?.document?.year || '').match(/\d{4}/)?.[0] || '';
    const empenhoMatch = normalizedText.match(/(?:\b(\d{4})\s*)?ne\s*\d{3,}/i);
    const empenho = empenhoMatch?.[0]?.replace(/\s+/g, '').toUpperCase() || '';
    const empenhoYear = empenhoMatch?.[1] || empenho.match(/^(\d{4})NE/)?.[1] || '';
    const isRap = empenhoYear ? (documentYear ? empenhoYear !== documentYear : true) : /restos?\s+a\s+pagar|\brap\b/.test(normalizedText);
    const code = (empenho || isRap) ? (isRap ? 'RAP001' : 'EXE001') : null;
    const ptres = fields.find(field => /ptres/.test(normalizeSolrecfinText(field.label)))?.value
      || normalizedText.match(/\bptres\s*[:\-]?\s*(\d{6})/)?.[1] || '';
    const source = String(ptres).replace(/\D/g, '') === '230446' ? '1333000000' : '1000000000';
    // Processo e credor só servem ao relatório mensal; vêm dos Dados Básicos do DH.
    const basicText = (idPattern, labelPattern) => {
      const field = basicFields.find(candidate => idPattern.test(String(candidate.id || '')))
        || basicFields.find(candidate => labelPattern.test(normalizeSolrecfinText(candidate.label)));
      return String(field?.value ?? '').replace(/\s+/g, ' ').trim();
    };
    const processDigits = [basicText(/:processo$/, /^processo/), basicText(/:observacao$/, /^observacao/).match(/\d{5}\.\d{6}[./]\d{4}-\d{2}/)?.[0] || '']
      .map(value => value.replace(/\D/g, '')).find(value => value.length === 17);
    const process = processDigits
      ? `${processDigits.slice(0, 5)}.${processDigits.slice(5, 11)}.${processDigits.slice(11, 15)}-${processDigits.slice(15)}`
      : basicText(/:processo$/, /^processo/).slice(0, 60);
    return {
      captureId: String(record?.captureId || `${Date.now()}-${Math.random()}`),
      capturedAt: record?.finishedAt || record?.startedAt || new Date().toISOString(),
      document: [record?.document?.year, record?.document?.type, record?.document?.number].filter(Boolean).join(' '),
      ug: solrecfinUg(record, basicFields),
      process,
      creditor: basicText(/:nomeCredorDevedor/, /^nome do credor/).slice(0, 120),
      creditorCode: basicText(/:credorDevedor$/, /^codigo do credor/).replace(/\D/g, '').slice(0, 14),
      empenho,
      ptres: String(ptres).replace(/\D/g, ''),
      code,
      source,
      valueCents: valueMatch?.cents ?? null,
      warning: valueMatch ? (code ? '' : 'Empenho não identificado') : 'Valor do documento não identificado',
    };
  }

  function aggregateSolrecfinEntries(entries) {
    const groups = new Map();
    for (const entry of entries || []) {
      if (!entry?.code || entry.valueCents === null || entry.valueCents === undefined) continue;
      const key = `${entry.code}|${entry.source}`;
      const current = groups.get(key) || { code: entry.code, source: entry.source, valueCents: 0, captures: 0 };
      if (!entry.ignored) {
        current.valueCents += Number(entry.valueCents) || 0;
        current.captures += 1;
      }
      groups.set(key, current);
    }
    return Array.from(groups.values()).sort((left, right) => left.code.localeCompare(right.code) || left.source.localeCompare(right.source));
  }

  function readSolrecfinStorage() {
    return new Promise(resolve => {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
          chrome.storage.local.get([SOLRECFIN_STORAGE_KEY], result => resolve(Array.isArray(result?.[SOLRECFIN_STORAGE_KEY]) ? result[SOLRECFIN_STORAGE_KEY] : []));
          return;
        }
        resolve(JSON.parse(localStorage.getItem(SOLRECFIN_STORAGE_KEY) || '[]'));
      } catch (_) { resolve([]); }
    });
  }

  function writeSolrecfinStorage() {
    return new Promise((resolve, reject) => {
      try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
        chrome.storage.local.set({ [SOLRECFIN_STORAGE_KEY]: solrecfinEntries }, () => {
          const error = chrome.runtime?.lastError;
          if (error) reject(new Error(error.message)); else resolve();
        });
      } else { localStorage.setItem(SOLRECFIN_STORAGE_KEY, JSON.stringify(solrecfinEntries)); resolve(); }
      } catch (error) { reject(error); }
    });
  }

  async function rememberSolrecfinCapture(record) {
    return queueSolrecfinChange(async () => {
      const entry = buildSolrecfinEntry(record);
      if (isSolrecfinReitoria(entry)) return { skipped: 'reitoria' };
      entry.day = solrecfinDay(entry.capturedAt);
      if (solrecfinDays().includes(entry.day) && !solrecfinEntries.some(item => item.captureId === entry.captureId)) {
        solrecfinEntries = [...solrecfinEntries, entry];
      }
      await writeSolrecfinStorage();
    });
  }

  async function copyTextToClipboard(text) {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
      document.body.removeChild(textarea);
      return Boolean(copied);
    } catch (_) {
      return false;
    }
  }

  function solrecfinFormatCents(cents) { return formatCurrency(Number(cents || 0) / 100); }

  function solrecfinFormatCopyValue(cents) {
    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(cents || 0) / 100);
  }

  function solrecfinCaptureCountLabel(active, total) {
    const noun = total === 1 ? 'captura' : 'capturas';
    return active === total ? `${total} ${noun}` : `${active} de ${total} ${noun}`;
  }

  function renderSolrecfinGroup(group, index, dailyEntries, expandedKeys = new Set()) {
    // Use the same inclusion rule as the aggregate, preserving each capture.
    const entries = dailyEntries.filter(entry => entry?.code === group.code && entry.source === group.source && entry.valueCents !== null && entry.valueCents !== undefined);
    const panelId = `suape-solrecfin-group-${index}`;
    const groupKey = `${group.code}|${group.source}`;
    const isExpanded = expandedKeys.has(groupKey);
    const label = escapeHtml(`${group.code}, fonte ${group.source}`);
    const copyValue = solrecfinFormatCopyValue(group.valueCents);
    const countLabel = solrecfinCaptureCountLabel(group.captures, entries.length);
    return `<tr class="suape-cp-solrecfin-row" data-solrecfin-row>
      <td><button type="button" class="suape-cp-solrecfin-toggle" data-solrecfin-toggle data-solrecfin-group-key="${escapeHtml(groupKey)}" aria-expanded="${String(isExpanded)}" aria-controls="${panelId}" aria-label="${isExpanded ? 'Recolher' : 'Expandir'} NPs/RPs de ${label}"><span class="suape-cp-solrecfin-chevron" aria-hidden="true">›</span><span class="font-mono">${escapeHtml(group.code)}</span><span class="suape-cp-solrecfin-count">${countLabel}</span></button></td>
      <td class="font-mono">${escapeHtml(group.source)}</td>
      <td><span class="suape-cp-solrecfin-value-cell"><span>${solrecfinFormatCents(group.valueCents)}</span><button type="button" class="suape-cp-solrecfin-copy" data-solrecfin-copy="${escapeHtml(copyValue)}" data-solrecfin-copy-label="${label}" aria-label="Copiar subtotal ${escapeHtml(copyValue)} de ${label}" title="Copiar ${escapeHtml(copyValue)}">${ICONS.copy}</button></span></td></tr>
      <tr id="${panelId}" class="suape-cp-solrecfin-panel" ${isExpanded ? '' : 'hidden'}><td colspan="3">
        <div class="suape-cp-solrecfin-scroll" role="region" aria-label="NPs/RPs de ${label}" tabindex="0">
          <table class="suape-cp-detail-table suape-cp-solrecfin-documents">
            <caption>Capturas que compõem ${label}</caption>
            <thead><tr><th scope="col" class="suape-cp-solrecfin-check-col">Somar</th><th scope="col">NP/RP</th><th scope="col">Empenho</th><th scope="col">PTRES</th><th scope="col">Hora (Brasília)</th><th scope="col">Valor</th></tr></thead>
            <tbody>${entries.map(entry => {
              const date = new Date(entry.capturedAt);
              const time = Number.isFinite(date.getTime()) ? date.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Não informada';
              const docText = entry.document || 'NP/RP não identificada';
              const safeDoc = escapeHtml(docText);
              const safeId = escapeHtml(entry.captureId);
              const ignored = Boolean(entry.ignored);
              return `<tr class="${ignored ? 'suape-cp-solrecfin-entry-ignored' : ''}" data-solrecfin-entry="${safeId}"><td class="suape-cp-solrecfin-check-col"><input type="checkbox" class="suape-cp-solrecfin-check" data-solrecfin-ignore="${safeId}" data-solrecfin-doc="${safeDoc}" ${ignored ? '' : 'checked'} aria-label="${ignored ? `Considerar ${safeDoc} no subtotal` : `Desconsiderar ${safeDoc} do subtotal`}" title="${ignored ? 'Considerar no subtotal' : 'Desconsiderar do subtotal'}"></td><td>${safeDoc}</td><td class="font-mono">${escapeHtml(entry.empenho || 'Não informado')}</td><td class="font-mono">${escapeHtml(entry.ptres || 'Não informado')}</td><td>${time}</td><td class="suape-cp-solrecfin-entry-value">${solrecfinFormatCents(entry.valueCents)}</td></tr>`;
            }).join('')}</tbody>
            <tfoot><tr><th scope="row" colspan="5">Subtotal (${countLabel})</th><td><span class="suape-cp-solrecfin-value-cell"><span>${solrecfinFormatCents(group.valueCents)}</span><button type="button" class="suape-cp-solrecfin-copy" data-solrecfin-copy="${escapeHtml(copyValue)}" data-solrecfin-copy-label="${label}" aria-label="Copiar subtotal ${escapeHtml(copyValue)} de ${label}" title="Copiar ${escapeHtml(copyValue)}">${ICONS.copy}</button></span></td></tr></tfoot>
          </table>
        </div>
        <p class="suape-cp-empty-desc">Desmarque uma captura para desconsiderar o valor no cálculo. Capturas repetidas do mesmo documento aparecem separadamente.</p>
      </td></tr>`;
  }

  function openSolrecfinDetail(day = solrecfinDay(), options = {}) {
    const { expandedKeys = new Set(), statusText = '', focusSelector = '' } = options || {};
    const days = solrecfinDays();
    solrecfinSelectedDay = days.includes(day) ? day : days[0];
    solrecfinEntries = retainSolrecfinHistory(solrecfinEntries);
    // "Limpar acumulado de hoje" só esconde do resumo diário; o relatório mensal continua vendo a captura.
    const dailyEntries = solrecfinEntries.filter(entry => entry.day === solrecfinSelectedDay && !entry.cleared);
    const body = detailDialogEl.querySelector('.suape-cp-detail-body');
    const groups = aggregateSolrecfinEntries(dailyEntries);
    const pending = dailyEntries.filter(entry => entry.warning);
    const ignoredDailyCount = dailyEntries.filter(entry => entry?.code && entry.valueCents !== null && entry.valueCents !== undefined && entry.ignored).length;
    detailDialogEl.querySelector('.suape-cp-detail-title').textContent = 'Solicitação financeira (solrecfin)';
    setElementHtml(body, `<div class="suape-cp-info-card">
      <label class="suape-cp-info-row"><span class="suape-cp-info-key">Dia:</span><select data-solrecfin-day aria-label="Dia da solicitação financeira">${days.map(item => `<option value="${item}" ${item === solrecfinSelectedDay ? 'selected' : ''}>${item.split('-').reverse().join('/')}${item === days[0] ? ' (hoje)' : ''}</option>`).join('')}</select></label>
      <div class="suape-cp-info-row"><span class="suape-cp-info-key">Capturas do dia:</span><span class="suape-cp-info-val"><span data-solrecfin-count>${dailyEntries.length}</span>${ignoredDailyCount ? `<span class="suape-cp-solrecfin-ignored-note" data-solrecfin-ignored-count>(${ignoredDailyCount} ${ignoredDailyCount === 1 ? 'desconsiderada' : 'desconsideradas'})</span>` : ''}</span></div>
      ${groups.length ? `<div class="suape-cp-solrecfin-scroll"><table class="suape-cp-detail-table"><thead><tr><th scope="col">Código</th><th scope="col">Fonte</th><th scope="col">Valor</th></tr></thead><tbody>${groups.map((group, index) => renderSolrecfinGroup(group, index, dailyEntries, expandedKeys)).join('')}</tbody></table></div>` : '<p class="suape-cp-empty-desc">Nenhuma captura válida acumulada.</p>'}
      ${pending.length ? `<p class="suape-cp-empty-desc">Pendências não somadas: ${pending.map(entry => escapeHtml(entry.warning)).join('; ')}.</p>` : ''}
      <div class="suape-cp-solrecfin-actions"><button type="button" data-solrecfin-report class="suape-cp-solrecfin-restore">Relatório mensal</button>${ignoredDailyCount > 0 ? '<button type="button" data-solrecfin-restore-all class="suape-cp-solrecfin-restore">Considerar todas</button>' : ''}${solrecfinSelectedDay === days[0] ? '<button type="button" data-solrecfin-clear class="suape-cp-detail-close-action">Limpar acumulado de hoje</button>' : ''}</div>
      <p data-solrecfin-status role="status">${escapeHtml(statusText)}</p>
    </div>`);
    const getExpandedKeys = () => new Set(
      Array.from(body.querySelectorAll('[data-solrecfin-toggle][aria-expanded="true"]'))
        .map(btn => btn.getAttribute('data-solrecfin-group-key'))
        .filter(Boolean),
    );
    body.querySelector('[data-solrecfin-day]').addEventListener('change', event => openSolrecfinDetail(event.target.value));
    body.querySelector('[data-solrecfin-report]').addEventListener('click', () => openSolrecfinReport(solrecfinSelectedDay.slice(0, 7)));
    body.querySelectorAll('[data-solrecfin-toggle]').forEach(button => button.addEventListener('click', () => {
      const expanded = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(expanded));
      button.setAttribute('aria-label', button.getAttribute('aria-label').replace(expanded ? 'Expandir' : 'Recolher', expanded ? 'Recolher' : 'Expandir'));
      body.querySelector(`#${button.getAttribute('aria-controls')}`).hidden = !expanded;
    }));
    body.querySelectorAll('[data-solrecfin-row]').forEach(row => row.addEventListener('click', event => {
      // Native button handles keyboard activation; the whole summary row is clickable.
      if (!event.target.closest('button')) row.querySelector('[data-solrecfin-toggle]').click();
    }));
    body.querySelectorAll('[data-solrecfin-copy]').forEach(button => button.addEventListener('click', async event => {
      event.stopPropagation();
      const value = button.getAttribute('data-solrecfin-copy') || '';
      const copyLabel = button.getAttribute('data-solrecfin-copy-label') || '';
      const copied = await copyTextToClipboard(value);
      const statusEl = body.querySelector('[data-solrecfin-status]');
      if (copied) {
        clearTimeout(Number(button.dataset.copyTimer || 0));
        setElementHtml(button, ICONS.check);
        button.classList.add('is-copied');
        if (statusEl) statusEl.textContent = `Subtotal ${value} copiado (${copyLabel}).`;
        button.dataset.copyTimer = String(setTimeout(() => {
          if (button.isConnected) {
            setElementHtml(button, ICONS.copy);
            button.classList.remove('is-copied');
          }
        }, 1600));
      } else if (statusEl) {
        statusEl.textContent = 'Não foi possível copiar o valor.';
      }
    }));
    body.querySelectorAll('[data-solrecfin-ignore]').forEach(checkbox => checkbox.addEventListener('change', async () => {
      const captureId = checkbox.getAttribute('data-solrecfin-ignore');
      const docName = checkbox.getAttribute('data-solrecfin-doc') || 'captura';
      const ignored = !checkbox.checked;
      const targetDay = solrecfinSelectedDay;
      const currentExpanded = getExpandedKeys();
      checkbox.disabled = true;
      try {
        await queueSolrecfinChange(async () => {
          solrecfinEntries = solrecfinEntries.map(entry => {
            if (entry.captureId !== captureId) return entry;
            if (ignored) return { ...entry, ignored: true };
            const { ignored: _removed, ...rest } = entry;
            return rest;
          });
          await writeSolrecfinStorage();
        });
        const escapedId = globalThis.CSS?.escape ? globalThis.CSS.escape(captureId) : captureId.replace(/["\\]/g, '\\$&');
        openSolrecfinDetail(targetDay, {
          expandedKeys: currentExpanded,
          statusText: ignored ? `Valor de ${docName} desconsiderado do cálculo.` : `Valor de ${docName} incluído novamente no cálculo.`,
          focusSelector: `[data-solrecfin-ignore="${escapedId}"]`,
        });
      } catch (_) {
        checkbox.checked = !ignored;
        checkbox.disabled = false;
        const statusEl = body.querySelector('[data-solrecfin-status]');
        if (statusEl) statusEl.textContent = 'Não foi possível salvar. Tente novamente.';
      }
    }));
    body.querySelector('[data-solrecfin-restore-all]')?.addEventListener('click', async event => {
      const targetDay = solrecfinSelectedDay;
      const currentExpanded = getExpandedKeys();
      const targetButton = event.currentTarget;
      targetButton.disabled = true;
      try {
        await queueSolrecfinChange(async () => {
          solrecfinEntries = solrecfinEntries.map(entry => {
            if (entry.day !== targetDay || !entry.ignored) return entry;
            const { ignored: _removed, ...rest } = entry;
            return rest;
          });
          await writeSolrecfinStorage();
        });
        openSolrecfinDetail(targetDay, {
          expandedKeys: currentExpanded,
          statusText: 'Todas as capturas do dia voltaram a ser consideradas.',
        });
      } catch (_) {
        const statusEl = body.querySelector('[data-solrecfin-status]');
        if (statusEl) statusEl.textContent = 'Não foi possível salvar. Tente novamente.';
        targetButton.disabled = false;
      }
    });
    body.querySelector('[data-solrecfin-clear]')?.addEventListener('click', async event => {
      event.target.disabled = true;
      try {
        await queueSolrecfinChange(async () => {
          const today = solrecfinDay();
          solrecfinEntries = solrecfinEntries.map(entry => (entry.day === today && !entry.cleared ? { ...entry, cleared: true } : entry));
          await writeSolrecfinStorage();
        });
        openSolrecfinDetail();
      } catch (_) {
        body.querySelector('[data-solrecfin-status]').textContent = 'Não foi possível salvar. Tente novamente.';
        event.target.disabled = false;
      }
    });
    if (focusSelector) {
      try { body.querySelector(focusSelector)?.focus(); } catch (_) {}
    }
    detailOverlayEl.classList.add('suape-cp-visible');
    clearInterval(solrecfinDayTimer);
    const displayedToday = days[0];
    solrecfinDayTimer = setInterval(() => {
      if (!detailOverlayEl?.classList.contains('suape-cp-visible')) { clearInterval(solrecfinDayTimer); return; }
      if (solrecfinDay() !== displayedToday) {
        openSolrecfinDetail(solrecfinSelectedDay === displayedToday ? solrecfinDay() : solrecfinSelectedDay);
      }
    }, 1000);
  }

  function solrecfinMonthLabel(month) {
    const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function solrecfinDateTime(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return { date: 'Não informada', time: '' };
    return {
      date: date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }),
      time: date.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }),
    };
  }

  // Uma linha por NP/RP no mês: capturas repetidas do mesmo documento contam uma vez (vale a mais recente).
  function solrecfinReportRows(entries, month) {
    const latest = new Map();
    for (const entry of entries || []) {
      const day = entry?.day || solrecfinDay(entry?.capturedAt);
      if (!entry?.captureId || !day || day.slice(0, 7) !== month) continue;
      const doc = String(entry.document || '').trim();
      const key = /\d$/.test(doc) ? `doc:${doc.toUpperCase()}` : `capture:${entry.captureId}`;
      const current = latest.get(key);
      const repeats = (current?.repeats || 0) + 1;
      const newer = !current || String(entry.capturedAt || '') >= String(current.capturedAt || '');
      latest.set(key, { ...(newer ? entry : current), day: newer ? day : current.day, repeats });
    }
    return Array.from(latest.values()).sort((left, right) => String(left.capturedAt || '').localeCompare(String(right.capturedAt || '')));
  }

  function solrecfinReportSummary(rows) {
    const active = rows.filter(row => !row.ignored);
    const valued = active.filter(row => row.valueCents !== null && row.valueCents !== undefined);
    return {
      count: active.length,
      ignored: rows.length - active.length,
      totalCents: valued.reduce((sum, row) => sum + (Number(row.valueCents) || 0), 0),
      pending: active.filter(row => row.warning).length,
      groups: aggregateSolrecfinEntries(rows),
    };
  }

  function solrecfinReportCsv(rows) {
    const cell = value => {
      let text = String(value ?? '');
      // Evita que planilhas interpretem nomes como fórmula.
      if (/^[=+\-@]/.test(text)) text = `'${text}`;
      return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const header = ['Data', 'Hora', 'NP/RP', 'Processo', 'Credor', 'CPF/CNPJ do credor', 'Empenho', 'PTRES', 'Código', 'Fonte', 'Valor', 'Situação'];
    const lines = rows.map(row => {
      const when = solrecfinDateTime(row.capturedAt);
      const status = row.ignored ? 'Desconsiderada' : (row.warning || '');
      const value = row.valueCents === null || row.valueCents === undefined ? '' : solrecfinFormatCopyValue(row.valueCents);
      return [when.date, when.time, row.document, row.process, row.creditor, row.creditorCode, row.empenho, row.ptres, row.code, row.source, value, status].map(cell).join(';');
    });
    return `\uFEFF${[header.join(';'), ...lines].join('\r\n')}\r\n`;
  }

  function openSolrecfinReport(month, options = {}) {
    const { statusText = '' } = options || {};
    clearInterval(solrecfinDayTimer);
    solrecfinEntries = retainSolrecfinHistory(solrecfinEntries);
    const months = solrecfinMonths();
    const selectedMonth = months.includes(month) ? month : months[0];
    const rows = solrecfinReportRows(solrecfinEntries, selectedMonth);
    const summary = solrecfinReportSummary(rows);
    const body = detailDialogEl.querySelector('.suape-cp-detail-body');
    detailDialogEl.querySelector('.suape-cp-detail-title').textContent = 'Liquidações por mês (solrecfin)';
    const groupsTable = summary.groups.length ? `<div class="suape-cp-solrecfin-scroll"><table class="suape-cp-detail-table" data-solrecfin-report-groups><thead><tr><th scope="col">Código</th><th scope="col">Fonte</th><th scope="col">Liquidações</th><th scope="col">Valor</th></tr></thead><tbody>${summary.groups.map(group => `<tr><td class="font-mono">${escapeHtml(group.code)}</td><td class="font-mono">${escapeHtml(group.source)}</td><td>${group.captures}</td><td>${solrecfinFormatCents(group.valueCents)}</td></tr>`).join('')}</tbody></table></div>` : '';
    const detailTable = rows.length ? `<div class="suape-cp-solrecfin-scroll" role="region" aria-label="Liquidações de ${escapeHtml(solrecfinMonthLabel(selectedMonth))}" tabindex="0">
        <table class="suape-cp-detail-table suape-cp-solrecfin-report-table" data-solrecfin-report-table>
          <thead><tr><th scope="col">Data</th><th scope="col">NP/RP</th><th scope="col">Processo</th><th scope="col">Credor</th><th scope="col">Empenho</th><th scope="col">Código e fonte</th><th scope="col">Valor</th></tr></thead>
          <tbody>${rows.map(row => {
            const when = solrecfinDateTime(row.capturedAt);
            const ignored = Boolean(row.ignored);
            const note = ignored ? 'desconsiderada no solrecfin' : (row.warning || '');
            const repeats = row.repeats > 1 ? `<span class="suape-cp-solrecfin-count">capturada ${row.repeats} vezes</span>` : '';
            return `<tr class="${ignored ? 'suape-cp-solrecfin-entry-ignored' : ''}" data-solrecfin-report-row="${escapeHtml(row.captureId)}">
              <td>${escapeHtml(when.date)}<span class="suape-cp-solrecfin-count">${escapeHtml(when.time)}</span></td>
              <td>${escapeHtml(row.document || 'NP/RP não identificada')}${repeats}</td>
              <td class="font-mono">${escapeHtml(row.process || 'Não informado')}</td>
              <td>${escapeHtml(row.creditor || 'Não informado')}${row.creditorCode ? `<span class="suape-cp-solrecfin-count font-mono">${escapeHtml(row.creditorCode)}</span>` : ''}</td>
              <td class="font-mono">${escapeHtml(row.empenho || 'Não informado')}</td>
              <td class="font-mono">${row.code ? `${escapeHtml(row.code)} ${escapeHtml(row.source)}` : '—'}</td>
              <td class="suape-cp-solrecfin-entry-value">${row.valueCents === null || row.valueCents === undefined ? '—' : solrecfinFormatCents(row.valueCents)}${note ? `<span class="suape-cp-solrecfin-count">${escapeHtml(note)}</span>` : ''}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>` : '<p class="suape-cp-empty-desc">Nenhuma liquidação capturada neste mês.</p>';
    setElementHtml(body, `<div class="suape-cp-info-card suape-cp-solrecfin-report">
      <div class="suape-cp-solrecfin-report-nav"><button type="button" data-solrecfin-back class="suape-cp-detail-close-action">‹ Voltar ao resumo do dia</button></div>
      <label class="suape-cp-info-row"><span class="suape-cp-info-key">Mês:</span><select data-solrecfin-month aria-label="Mês do relatório de liquidações">${months.map(item => `<option value="${item}" ${item === selectedMonth ? 'selected' : ''}>${escapeHtml(solrecfinMonthLabel(item))}</option>`).join('')}</select></label>
      <div class="suape-cp-info-row"><span class="suape-cp-info-key">Liquidações:</span><span class="suape-cp-info-val"><span data-solrecfin-report-count>${summary.count}</span>${summary.ignored ? `<span class="suape-cp-solrecfin-ignored-note">(${summary.ignored} ${summary.ignored === 1 ? 'desconsiderada' : 'desconsideradas'})</span>` : ''}</span></div>
      <div class="suape-cp-info-row"><span class="suape-cp-info-key">Valor total:</span><span class="suape-cp-info-val" data-solrecfin-report-total>${solrecfinFormatCents(summary.totalCents)}</span></div>
      ${groupsTable}
      ${detailTable}
      ${summary.pending ? `<p class="suape-cp-empty-desc">${summary.pending} ${summary.pending === 1 ? 'liquidação sem valor ou empenho identificado não entrou' : 'liquidações sem valor ou empenho identificado não entraram'} nos totais por código e fonte.</p>` : ''}
      <p class="suape-cp-empty-desc">Cada NP/RP conta uma vez no mês, pela captura mais recente. O histórico fica neste navegador por 13 meses, inclusive o que foi limpo do resumo do dia.</p>
      <div class="suape-cp-solrecfin-actions">${rows.length ? '<button type="button" data-solrecfin-csv class="suape-cp-solrecfin-restore">Baixar planilha (CSV)</button>' : ''}</div>
      <p data-solrecfin-status role="status">${escapeHtml(statusText)}</p>
    </div>`);
    body.querySelector('[data-solrecfin-back]').addEventListener('click', () => openSolrecfinDetail(solrecfinSelectedDay || solrecfinDay()));
    body.querySelector('[data-solrecfin-month]').addEventListener('change', event => openSolrecfinReport(event.target.value));
    body.querySelector('[data-solrecfin-csv]')?.addEventListener('click', () => {
      const statusEl = body.querySelector('[data-solrecfin-status]');
      try {
        const blob = new Blob([solrecfinReportCsv(rows)], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `liquidacoes-${selectedMonth}.csv`;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (statusEl) statusEl.textContent = `Planilha de ${solrecfinMonthLabel(selectedMonth)} baixada.`;
      } catch (_) {
        if (statusEl) statusEl.textContent = 'Não foi possível gerar a planilha.';
      }
    });
    detailOverlayEl.classList.add('suape-cp-visible');
    try { body.querySelector('[data-solrecfin-month]')?.focus(); } catch (_) {}
  }

  // Lucide SVG Icons Map
  const ICONS = {
    bookmark: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    bookmarkFilled: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    history: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>',
    maximize: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>',
    minimize: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/></svg>',
    search: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    receipt: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/></svg>',
    fileStack: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7h-3a2 2 0 0 1-2-2V2"/><path d="M21 6v11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7l5 5Z"/><path d="M3 8v12a2 2 0 0 0 2 2h12"/></svg>',
    layoutDashboard: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>',
    sparkles: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>',
    landmark: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>',
    banknote: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>',
    scrollText: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/></svg>',
    zap: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    fileText: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    arrowDownRight: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 7 10 10"/><path d="M17 7v10H7"/></svg>',
    coins: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg>',
    clipboardList: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/></svg>',
    shieldAlert: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    userCog: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="15" r="3"/><circle cx="9" cy="7" r="4"/><path d="M10 15H6a4 4 0 0 0-4 4v2"/><path d="m21.7 16.4-.9-.3"/><path d="m15.2 13.9-.9-.3"/><path d="m16.6 18.7.3-.9"/><path d="m19.1 12.2.3-.9"/><path d="m19.6 18.7-.4-.8"/><path d="m16.1 12.1-.4-.8"/><path d="m15.3 16.3.8-.4"/><path d="m21.8 13.8.8-.4"/></svg>',
    searchCheck: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 11 2 2 4-4"/><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    warehouse: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12"/><path d="M6 14h12"/><rect width="12" height="12" x="6" y="10"/></svg>',
    settings2: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/></svg>',
    clock3: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16.5 12"/></svg>',
    folderSync: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v.5"/><path d="M12 10v4h4"/><path d="m12 14 1.535-1.605a5 5 0 0 1 8 1.5"/><path d="M22 22v-4h-4"/><path d="m22 18-1.535 1.605a5 5 0 0 1-8-1.5"/></svg>',
    upload: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    send: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
    fastForward: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>',
    folder: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>',
    gitFork: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9"/><path d="M12 12v3"/></svg>',
    filePlus: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 12v6"/></svg>',
    bell: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
    graduationCap: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/></svg>',
    user: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    sun: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
    moon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
    copy: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
    check: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  };

  // Screen groups definition (Exact 1:1 match with SIAGES appScreenGroups)
  const appScreenGroups = [
    { id: 'orcamentario', name: 'Orçamentário', icon: 'landmark', sortOrder: 10 },
    { id: 'financeiro', name: 'Financeiro', icon: 'banknote', sortOrder: 20 },
    { id: 'contratos', name: 'Contratos', icon: 'fileStack', sortOrder: 30 },
    { id: 'licitacoes', name: 'Licitações', icon: 'scrollText', sortOrder: 35 },
    { id: 'energia', name: 'Energia', icon: 'zap', sortOrder: 37 },
    { id: 'operacoes', name: 'Operações', icon: 'warehouse', sortOrder: 38 },
    { id: 'documentos', name: 'Documentos', icon: 'fileText', sortOrder: 40 },
    { id: 'automacoes', name: 'Automações', icon: 'clock3', sortOrder: 50 },
    { id: 'administracao', name: 'Administração', icon: 'settings2', sortOrder: 90 },
  ];

  // Screen items definition (Exact 1:1 match with SIAGES appScreens)
  const appScreens = [
    { id: 'dashboard', groupId: 'orcamentario', name: 'Dashboard', path: '/', icon: 'layoutDashboard', sortOrder: 10 },
    { id: 'planejamento', groupId: 'orcamentario', name: 'Planejamento', path: '/planejamento', icon: 'fileText', sortOrder: 20 },
    { id: 'descentralizacoes', groupId: 'orcamentario', name: 'Descentralizações', path: '/descentralizacoes', icon: 'arrowDownRight', sortOrder: 30 },
    { id: 'credito-disponivel', groupId: 'orcamentario', name: 'Crédito disponível', path: '/credito-disponivel', icon: 'coins', sortOrder: 35 },
    { id: 'empenhos', groupId: 'orcamentario', name: 'Empenhos', path: '/empenhos', icon: 'receipt', sortOrder: 40 },

    { id: 'liquidacoes-pagamentos', groupId: 'financeiro', name: 'Liquidações', path: '/liquidacoes-pagamentos', icon: 'banknote', sortOrder: 10 },
    { id: 'financeiro', groupId: 'financeiro', name: 'Financeiro', path: '/financeiro', icon: 'clipboardList', sortOrder: 20 },
    { id: 'lc', groupId: 'financeiro', name: 'Lista de Credores', path: '/lc', icon: 'clipboardList', sortOrder: 30 },
    { id: 'retencoes-efd-reinf', groupId: 'financeiro', name: 'Retenções EFD-Reinf', path: '/retencoes-efd-reinf', icon: 'shieldAlert', sortOrder: 40 },
    { id: 'rastreabilidade-pfs', groupId: 'financeiro', name: 'Rastreabilidade de PFs', path: '/rastreabilidade-pfs', icon: 'clipboardList', sortOrder: 50 },

    { id: 'contratos', groupId: 'contratos', name: 'Contratos', path: '/contratos', icon: 'fileStack', sortOrder: 10 },
    { id: 'requisicao-compra', groupId: 'contratos', name: 'Requisição de Compra', path: '/requisicao-compra', icon: 'clipboardList', sortOrder: 20 },
    { id: 'cadastro-terceirizados', groupId: 'contratos', name: 'Cadastro de Terceirizados', path: '/cadastro-terceirizados', icon: 'userCog', sortOrder: 25 },

    { id: 'pesquisa-precos', groupId: 'licitacoes', name: 'Pesquisa de Preços', path: '/pesquisa-precos', icon: 'searchCheck', sortOrder: 5 },
    { id: 'licitacoes-pregoes', groupId: 'licitacoes', name: 'Pregões por UASG', path: '/licitacoes-pregoes', icon: 'scrollText', sortOrder: 10 },
    { id: 'atas-registro-precos', groupId: 'licitacoes', name: 'Atas e ARP', path: '/atas-registro-precos', icon: 'clipboardList', sortOrder: 20 },

    { id: 'energia-visao-geral', groupId: 'energia', name: 'Visão Geral', path: '/energia', icon: 'zap', sortOrder: 10 },
    { id: 'energia-contratos', groupId: 'energia', name: 'Contratos de Energia', path: '/energia/contratos', icon: 'zap', sortOrder: 50 },

    { id: 'almoxarifado', groupId: 'operacoes', name: 'Almoxarifado', path: '/almoxarifado', icon: 'warehouse', sortOrder: 10 },

    { id: 'gerador-documentos', groupId: 'documentos', name: 'Gerador de Documentos', path: '/gerador-documentos', icon: 'sparkles', sortOrder: 10 },
    { id: 'editor-documentos', groupId: 'documentos', name: 'Editor de Documentos', path: '/editor-documentos', icon: 'fileText', sortOrder: 20 },

    { id: 'economia-tempo', groupId: 'automacoes', name: 'Economia de Tempo', path: '/economia-tempo', icon: 'clock3', sortOrder: 10 },

    { id: 'importacao-dados', groupId: 'administracao', name: 'Importação de Dados', path: '/importacao-dados', icon: 'folderSync', sortOrder: 5 },
    { id: 'controle-usuarios', groupId: 'administracao', name: 'Controle de Usuários', path: '/controle-usuarios', icon: 'userCog', sortOrder: 10 },
  ];

  // Quick actions
  const systemActions = [
    {
      id: 'action-siafi-codigos-historicos',
      title: 'Consultar códigos históricos de dedução',
      subtitle: 'Buscar situações, DARF e natureza por CNPJ',
      keywords: 'dedcod codded siafi deducao códigos historicos fornecedor cnpj darf natureza ddf050 ddf055 dob001 dob035 dgr001',
      icon: 'search', color: '#1976d2',
    },
    {
      id: 'action-siafi-ddf055',
      title: 'Preencher dedução DDF055',
      subtitle: 'Códigos DARF, natureza, vencimento e valor',
      keywords: 'DDF055 055 ddf 6190 6147 retenção imposto darf natureza vencimento',
      icon: 'fileText', color: '#1976d2', siafiOnly: true,
    },
    {
      id: 'action-siafi-deducao',
      title: 'Preencher dedução DOB035',
      subtitle: 'Informar dados conferidos para o item aberto',
      keywords: 'deducao dedução dob035 conta vinculada preenchimento',
      icon: 'fileText', color: '#1976d2', siafiOnly: true,
    },
    {
      id: 'action-siafi-print',
      title: 'Capturar liquidação (PDF e JSON)',
      subtitle: 'Capturar abas e pré-docs preenchidos no SIAFI',
      keywords: 'print captura comprovante liquidacao pdf json siafi pre-doc',
      icon: 'fileText',
      color: '#1976d2',
      siafiOnly: true,
    },
    {
      id: 'action-siafi-printup',
      title: 'Capturar e anexar no SUAP (printup)',
      subtitle: 'Gerar o PDF e abrir o upload do processo no SUAP com o documento anexado',
      keywords: 'printup print up upload anexar suap captura liquidacao pdf processo',
      icon: 'upload',
      color: '#0A7F70',
      siafiOnly: true,
    },
    {
      id: 'action-siafi-prints',
      title: 'Capturar liquidações em lote (prints)',
      subtitle: 'Informe o primeiro e o último DH: prints 2026RP000261 2026RP000268',
      keywords: 'prints lote varios print captura liquidacao pdf faixa rp np',
      icon: 'fileText',
      color: '#1976d2',
      siafiPageOnly: true,
      acceptsArgs: true,
    },
    {
      id: 'action-solrecfin',
      title: 'Solicitar financeiro (solrecfin)',
      subtitle: 'Somar capturas SIAFI por código e fonte',
      keywords: 'solrecfin solicita financeiro financeiro liquidacoes soma valor exe001 rap001 fonte',
      icon: 'banknote',
      color: '#0f766e',
      localOnly: true,
    },
    {
      id: 'action-suap-sync-now',
      title: 'Sincronizar processos agora',
      subtitle: 'Ler as caixas configuradas e atualizar o SIAGES',
      keywords: 'suap processos caixa sincronizar sincronizacao agora imediato atualizar',
      path: '/',
      icon: 'folderSync',
      color: '#059669',
      suapOnly: true,
    },
    {
      id: 'action-requisicao',
      title: 'Nova Requisição de Compra',
      subtitle: 'Criar solicitação de despesa por NE',
      keywords: 'compras pedido nova requisicao despesa',
      path: '/requisicao-compra',
      icon: 'clipboardList',
      color: '#2563eb',
    },
    {
      id: 'action-cotacao',
      title: 'Pesquisa de Preços',
      subtitle: 'Cotação oficial e cálculo estimativo',
      keywords: 'pesquisa precos cotacao orcamento estimativa',
      path: '/pesquisa-precos',
      icon: 'searchCheck',
      color: '#059669',
    },
    {
      id: 'action-importacao',
      title: 'Central de Importação de Arquivos',
      subtitle: 'Importar CSV, XLSX e dados orçamentários/financeiros',
      keywords: 'importar upload csv xlsx central dados arquivos',
      path: '/importacao-dados',
      icon: 'folderSync',
      color: '#0A7F70',
    },
  ];

  // Process Actions & Shortcuts
  function getCurrentProcessId() {
    if (!IS_SUAP_PAGE) return null;

    // 1. Direct match on pathname
    const directMatch = window.location.pathname.match(
      /\/(?:processo_eletronico\/(?:processo|visualizar_processo|documento_upload|adicionar_despacho|adicionar_documento_texto|solicitar_ciencia|processo\/(?:encaminhar|encaminhar_sem_despacho))|documento_eletronico\/(?:documento|visualizar_documento))\/(\d+)\/?/
    );
    if (directMatch && directMatch[1]) return directMatch[1];

    // 2. Query param
    const params = new URLSearchParams(window.location.search);
    const paramId = params.get('processo') || params.get('processo_id') || params.get('suapId') || params.get('id');
    if (paramId && /^\d+$/.test(paramId)) return paramId;

    // 3. Document links in DOM if on a related process page
    const processLink = document.querySelector('a[href*="/processo_eletronico/processo/"], a[href*="/processo_eletronico/visualizar_processo/"]');
    if (processLink) {
      const linkMatch = processLink.getAttribute('href')?.match(/\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)\/?/);
      if (linkMatch && linkMatch[1]) return linkMatch[1];
    }

    // 4. Referrer if available
    if (document.referrer) {
      const refMatch = document.referrer.match(/\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)\/?/);
      if (refMatch && refMatch[1]) return refMatch[1];
    }

    return null;
  }

  // Preferências do servidor (user-preferences.js): atalhos de encaminhamento, de upload e de documento.
  // Sem o módulo, o upload segue os padrões do upload-document.js e não há atalhos configurados.
  const userPreferencesApi = globalThis.SiagesUserPreferences || null;
  let userPreferences = userPreferencesApi ? userPreferencesApi.normalize(null) : null;

  // Falha de leitura (ex.: extensão recarregada com a aba aberta) mantém os atalhos já carregados.
  async function loadUserPreferences() {
    const syncStorage = globalThis.chrome?.storage?.sync;
    if (!userPreferencesApi || !syncStorage?.get) return false;
    try {
      const stored = await syncStorage.get(userPreferencesApi.STORAGE_KEY);
      userPreferences = userPreferencesApi.normalize(stored?.[userPreferencesApi.STORAGE_KEY]);
      return true;
    } catch (_) {
      return false;
    }
  }
  const userPreferencesReady = loadUserPreferences();

  // Fluxos (user-preferences.js, SiagesFlows): sequências de ações guardadas à parte. A primeira leitura
  // converte os encadeamentos antigos dos atalhos em fluxos.
  const flowsApi = globalThis.SiagesFlows || null;
  let flowsState = null;
  async function loadFlows() {
    const syncStorage = globalThis.chrome?.storage?.sync;
    if (!flowsApi || !syncStorage?.get) return false;
    try {
      // Sem as preferências lidas, a migração apagaria encadeamentos: não carrega.
      if (!(await userPreferencesReady)) return false;
      flowsState = await flowsApi.load(syncStorage, userPreferences);
      return true;
    } catch (_) {
      return false;
    }
  }
  const flowsReady = loadFlows();
  const PRINTUP_FLOW_STORAGE_KEY = 'siagesPrintupFlowV1';

  function describeStepRef(ref) {
    return flowsApi?.describeStep?.(ref, userPreferences) || userPreferencesApi?.describeActionRef?.(ref, userPreferences) || null;
  }

  function flowCursorOf(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = String(raw.id || '');
    const pos = Number(raw.pos);
    if (!id || !Number.isInteger(pos) || pos < 0) return null;
    const ramo = Number(raw.ramo);
    return raw.ramo !== undefined && raw.ramo !== null && Number.isInteger(ramo) && ramo >= 0 ? { id, pos, ramo } : { id, pos };
  }

  const FLOW_HASH_PARAM = 'siagesFlow';
  const FLOW_STORAGE_KEY = 'siagesFlowChainV1';
  const FLOW_BANNER_ID = 'siages-flow-chain-banner';
  const FLOW_TTL_MS = 15 * 60 * 1000;
  const MAX_FLOW_CHAIN_STEPS = 5;

  let activeSuapFlow = null;
  let activeSuapFlowSubmitCleanup = null;
  let pendingSiafiChain = null;
  let siafiConfirmPollTimer = null;

  function normalizeSuapPathname(pathname) {
    return String(pathname || '/').replace(/\/+$/, '') || '/';
  }

  function parseFlowToken(raw) {
    if (!raw) return null;
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!parsed || parsed.v !== 1) return null;
      const next = userPreferencesApi?.normalizeNextAction?.(parsed.next)
        || (typeof parsed.next === 'string' && parsed.next.includes(':') ? parsed.next : '');
      if (!next) return null;
      const stage = parsed.stage === 'submitted'
        ? 'submitted'
        : (parsed.stage === 'launching' ? 'launching' : 'armed');
      return {
        v: 1,
        next,
        ...(parsed.processId ? { processId: String(parsed.processId) } : {}),
        ...(flowCursorOf(parsed.flow) ? { flow: flowCursorOf(parsed.flow) } : {}),
        steps: Math.max(0, Number(parsed.steps || 0)),
        ...(parsed.expectEditor ? { expectEditor: true } : {}),
        stage,
        ...(parsed.armedPath ? { armedPath: String(parsed.armedPath) } : {}),
        ...(parsed.targetPath ? { targetPath: String(parsed.targetPath) } : {}),
        ...(parsed.submittedPath ? { submittedPath: String(parsed.submittedPath) } : {}),
        ...(parsed.stepKey ? { stepKey: String(parsed.stepKey) } : {}),
        ...(parsed.submittedStepKey ? { submittedStepKey: String(parsed.submittedStepKey) } : {}),
        ts: Number(parsed.ts || Date.now()),
        createdAt: Number(parsed.createdAt || Date.now()),
      };
    } catch (_) {
      return null;
    }
  }

  function readFlowState() {
    try {
      const raw = sessionStorage.getItem(FLOW_STORAGE_KEY);
      if (!raw) return null;
      const parsed = parseFlowToken(raw);
      if (!parsed || Date.now() - Number(parsed.createdAt || parsed.ts || 0) > FLOW_TTL_MS) {
        sessionStorage.removeItem(FLOW_STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function writeFlowState(state) {
    try {
      sessionStorage.setItem(FLOW_STORAGE_KEY, JSON.stringify({ ...state, createdAt: state.createdAt || Date.now() }));
    } catch (_) {}
  }

  function clearFlowState() {
    try { sessionStorage.removeItem(FLOW_STORAGE_KEY); } catch (_) {}
  }

  function appendFlowToUrl(url, token) {
    if (!url || !token) return url;
    const serialized = encodeURIComponent(JSON.stringify(token));
    const [base, existingHash = ''] = String(url).split('#');
    const filtered = existingHash
      ? existingHash.split('&').filter((part) => part && !part.startsWith(`${FLOW_HASH_PARAM}=`))
      : [];
    filtered.push(`${FLOW_HASH_PARAM}=${serialized}`);
    return `${base}#${filtered.join('&')}`;
  }

  function consumeFlowHash() {
    try {
      const hash = String(window.location?.hash || '');
      if (!hash) return null;
      const params = new URLSearchParams(hash.replace(/^#/, ''));
      const raw = params.get(FLOW_HASH_PARAM);
      if (!raw) return null;
      params.delete(FLOW_HASH_PARAM);
      const nextHash = params.toString();
      const nextUrl = `${window.location.pathname || '/'}${window.location.search || ''}${nextHash ? `#${nextHash}` : ''}`;
      window.history?.replaceState?.(null, document.title || '', nextUrl);
      return parseFlowToken(raw);
    } catch (_) {
      return null;
    }
  }

  function hideFlowBanner() {
    document.getElementById(FLOW_BANNER_ID)?.remove();
  }

  function describeFlowName(flow) {
    const cursor = flowCursorOf(flow);
    const item = cursor && flowsApi ? flowsApi.findFlow(flowsState, cursor.id) : null;
    const total = item ? (flowsApi.pathOf ? flowsApi.pathOf(item, cursor.ramo ?? null).length : item.etapas.length) : 0;
    return item ? `Fluxo "${item.nome}" (etapa ${Math.min(cursor.pos + 1, total)} de ${total})` : 'Fluxo automático';
  }

  function describeFlowTarget(ref) {
    const info = describeStepRef(ref);
    return info?.label || info?.shortLabel || String(ref || '');
  }

  function cancelActiveFlow(notify = true) {
    const hadFlow = Boolean(activeSuapFlow || readFlowState() || pendingSiafiChain);
    activeSuapFlow = null;
    pendingSiafiChain = null;
    clearInterval(siafiConfirmPollTimer);
    siafiConfirmPollTimer = null;
    if (activeSuapFlowSubmitCleanup) {
      activeSuapFlowSubmitCleanup();
      activeSuapFlowSubmitCleanup = null;
    }
    clearFlowState();
    hideFlowBanner();
    try { delete document.documentElement?.dataset?.siagesPrintupSuapId; } catch (_) {}
    if (notify && hadFlow) {
      showProcessSyncNotice('SIAGES: próxima ação automática cancelada.');
    }
  }

  // Constrói o aviso com DOM nativo e textContent para funcionar também em páginas com Trusted Types.
  function showFlowBanner(messageText) {
    hideFlowBanner();
    if (!document.body) return null;
    const banner = document.createElement('div');
    banner.id = FLOW_BANNER_ID;
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    Object.assign(banner.style, {
      position: 'fixed',
      zIndex: '2147483646',
      left: '20px',
      bottom: '20px',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      maxWidth: 'min(480px, calc(100vw - 40px))',
      padding: '10px 14px',
      borderRadius: '10px',
      border: '1px solid #b9d4f1',
      background: '#eaf3fd',
      color: '#0b2945',
      boxShadow: '0 10px 24px rgba(15, 23, 42, .16)',
      font: '600 12.5px/1.4 system-ui, -apple-system, sans-serif',
    });
    const textEl = document.createElement('span');
    textEl.textContent = messageText;
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.dataset.flowCancel = 'true';
    cancelBtn.textContent = 'Cancelar próxima';
    Object.assign(cancelBtn.style, {
      padding: '4px 10px',
      border: '1px solid #93c5fd',
      borderRadius: '7px',
      background: '#ffffff',
      color: '#1e3a8a',
      font: '700 12px/1.3 system-ui, sans-serif',
      cursor: 'pointer',
      flexShrink: '0',
    });
    cancelBtn.addEventListener('click', () => cancelActiveFlow(true));
    banner.append(textEl, cancelBtn);
    document.body.appendChild(banner);
    return banner;
  }

  // Etapa de grupo com atalhos de documento: um botão por documento do grupo na faixa do fluxo.
  function chooseGroupMember(groupTitle, refs, onChoose) {
    const banner = showFlowBanner(`${groupTitle}: escolha o documento`);
    if (!banner) return false;
    banner.setAttribute('role', 'dialog');
    banner.style.flexWrap = 'wrap';
    const cancelBtn = banner.querySelector('[data-flow-cancel]');
    if (cancelBtn) cancelBtn.textContent = 'Parar o fluxo';
    refs.forEach((ref) => {
      const info = describeStepRef(ref);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.flowGroupMember = ref;
      btn.textContent = info?.title || ref;
      Object.assign(btn.style, {
        padding: '4px 10px',
        border: '1px solid #1d4ed8',
        borderRadius: '7px',
        background: '#1d4ed8',
        color: '#ffffff',
        font: '700 12px/1.3 system-ui, sans-serif',
        cursor: 'pointer',
        flexShrink: '0',
      });
      btn.addEventListener('click', () => {
        hideFlowBanner();
        onChoose(ref);
      });
      banner.insertBefore(btn, cancelBtn || null);
    });
    return true;
  }

  // Confirmação na faixa do fluxo antes de usar o último processo aberto (etapa sem processo na página).
  function confirmLastProcess(question, onConfirm) {
    const banner = showFlowBanner(question);
    if (!banner) return false;
    banner.setAttribute('role', 'dialog');
    banner.style.flexWrap = 'wrap';
    const cancelBtn = banner.querySelector('[data-flow-cancel]');
    if (cancelBtn) cancelBtn.textContent = 'Cancelar';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.flowConfirmProcess = 'true';
    btn.textContent = 'Gerar nesse processo';
    Object.assign(btn.style, {
      padding: '4px 10px',
      border: '1px solid #1d4ed8',
      borderRadius: '7px',
      background: '#1d4ed8',
      color: '#ffffff',
      font: '700 12px/1.3 system-ui, sans-serif',
      cursor: 'pointer',
      flexShrink: '0',
    });
    btn.addEventListener('click', () => {
      hideFlowBanner();
      onConfirm();
    });
    banner.insertBefore(btn, cancelBtn || null);
    return true;
  }

  // Etapa de decisão: a faixa mostra a pergunta e um botão por caminho; o escolhido segue o fluxo.
  function showFlowDecision(flow, { processId = '', steps = 0 } = {}) {
    const cursor = flowCursorOf(flow);
    const found = cursor && flowsApi?.decisionAt ? flowsApi.decisionAt(flowsState, userPreferences, cursor) : null;
    if (!found) {
      showProcessSyncNotice('SIAGES: a decisão deste fluxo mudou; fluxo encerrado.');
      return false;
    }
    const banner = showFlowBanner(`Fluxo "${found.flow.nome}": ${found.decisao.pergunta}`);
    if (!banner) return false;
    banner.setAttribute('role', 'dialog');
    banner.style.flexWrap = 'wrap';
    const cancelBtn = banner.querySelector('[data-flow-cancel]');
    if (cancelBtn) cancelBtn.textContent = 'Parar o fluxo';
    found.decisao.opcoes.forEach((option, ramo) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.flowOption = String(ramo);
      btn.textContent = option.rotulo;
      btn.title = option.etapas.length
        ? option.etapas.map((ref) => describeFlowTarget(ref)).join(' → ')
        : 'Encerra o fluxo aqui';
      Object.assign(btn.style, {
        padding: '4px 10px',
        border: '1px solid #1d4ed8',
        borderRadius: '7px',
        background: '#1d4ed8',
        color: '#ffffff',
        font: '700 12px/1.3 system-ui, sans-serif',
        cursor: 'pointer',
        flexShrink: '0',
      });
      btn.addEventListener('click', () => {
        hideFlowBanner();
        const chosen = flowsApi.chooseBranch(flowsState, userPreferences, cursor, ramo);
        if (!chosen) {
          showProcessSyncNotice('SIAGES: a decisão deste fluxo mudou; fluxo encerrado.');
          return;
        }
        if (!chosen.next) {
          showProcessSyncNotice(`SIAGES: fluxo "${found.flow.nome}" encerrado no caminho "${option.rotulo}".`);
          return;
        }
        void executeChainedAction(chosen.next, { processId, steps, flow: chosen.cursor });
      });
      banner.insertBefore(btn, cancelBtn || null);
    });
    return true;
  }

  function resolveSourceRefForResult(result) {
    if (!result) return '';
    if (result.type === 'process_action') {
      const id = String(result.data?.id || '');
      if (id === 'proc-encaminhar') return 'command:enc';
      if (id === 'proc-upload') return 'command:upload';
      if (id === 'proc-ciencia') return 'command:cie';
      if (id === 'proc-visualizar') return 'command:vis';
      if (id.startsWith('proc-encaminhar-atalho-')) return `forward:${id.slice('proc-encaminhar-atalho-'.length)}`;
      if (id.startsWith('proc-upload-atalho-')) return `upload:${id.slice('proc-upload-atalho-'.length)}`;
      return '';
    }
    if (result.type === 'action') {
      const id = String(result.data?.id || '');
      if (id.startsWith('action-documento-')) return `document:${id.slice('action-documento-'.length)}`;
      if (SYSTEM_ACTION_SHORTCUTS[id]) return `command:${SYSTEM_ACTION_SHORTCUTS[id]}`;
    }
    return '';
  }

  // Próxima etapa: só dentro de um fluxo (cursor com fluxo e posição), iniciado pelo atalho próprio dele.
  // O atalho de uma ação roda só a ação. Sem o módulo de fluxos, usa o encadeamento antigo do atalho.
  function resolveFlowNext(sourceRef, flow = null) {
    if (flowsApi) {
      const cursor = flowCursorOf(flow);
      if (!cursor || !flowsState) return null;
      const resolved = flowsApi.resolveNext(flowsState, userPreferences, sourceRef, cursor);
      return resolved ? { next: resolved.next, flow: resolved.cursor, flowName: resolved.flow?.nome || '', total: resolved.flow?.etapas?.length || 0 } : null;
    }
    let nextRef = userPreferencesApi.getNextAction(userPreferences, sourceRef);
    if (!nextRef && sourceRef === 'command:upload') {
      const defaultUploadShortcut = userPreferences?.uploadShortcuts?.[0]?.shortcut;
      if (defaultUploadShortcut) {
        const candidate = userPreferencesApi.getNextAction(userPreferences, { kind: 'upload', id: defaultUploadShortcut });
        if (candidate && candidate !== 'command:upload') nextRef = candidate;
      }
    }
    return nextRef ? { next: nextRef, flow: null } : null;
  }

  // runRef: ação que roda de fato quando sourceRef é um grupo (decide se o fluxo espera o editor do SUAP).
  function buildFlowToken(sourceRef, { processId = '', steps = 0, flow = null, runRef = '' } = {}) {
    if (!userPreferencesApi || !sourceRef) return null;
    const resolved = resolveFlowNext(sourceRef, flow);
    const nextRef = resolved?.next || '';
    if (!nextRef) return null;
    if (steps >= MAX_FLOW_CHAIN_STEPS) return null;
    const info = describeStepRef(nextRef);
    if (!info) return null;
    const parsedSource = userPreferencesApi.parseActionRef(runRef || sourceRef);
    let expectEditor = false;
    if (parsedSource?.kind === 'document') {
      const docItem = (userPreferences?.documentShortcuts || []).find((entry) => entry.shortcut === parsedSource.id);
      if (docItem?.texto) expectEditor = true;
    }
    if (parsedSource?.kind === 'despacho' || parsedSource?.kind === 'grupo') expectEditor = true;
    return {
      v: 1,
      next: nextRef,
      ...(processId ? { processId: String(processId) } : {}),
      ...(resolved.flow ? { flow: resolved.flow } : {}),
      steps: Number(steps || 0) + 1,
      ...(expectEditor ? { expectEditor: true } : {}),
      ts: Date.now(),
    };
  }

  function stageSuapFlowLaunch(url, token, openNewTab = false) {
    if (!IS_SUAP_PAGE || openNewTab || !token || !url) return;
    try {
      const parsed = new URL(url, SUAP_APP_URL);
      writeFlowState({
        ...token,
        stage: 'launching',
        targetPath: normalizeSuapPathname(parsed.pathname),
        ts: Date.now(),
      });
    } catch (_) {}
  }

  function isIgnoredSuapForm(form) {
    if (!form || String(form.tagName || '').toUpperCase() !== 'FORM') return true;
    if (form.closest('#suape-cp-overlay, #siages-flow-chain-banner, [id^="siages-"], header, nav, aside, [role="search"], #changelist-search, .sidebar, #menu')) {
      return true;
    }
    const rawAction = String(form.getAttribute?.('action') || form.action || '');
    const rawId = String(form.id || '');
    if (/\/(?:accounts\/logout|logout|sair|busca|search)\b/i.test(rawAction) || /(?:logout|search|busca)/i.test(rawId)) {
      return true;
    }
    const method = String(form.getAttribute?.('method') || form.method || 'get').toLowerCase();
    if (
      method === 'get'
      && !/\/(?:documento_upload|encaminhar|encaminhar_sem_despacho|solicitar_ciencia|clonar_documento|editar_documento|editar_texto)/.test(rawAction)
      && (Boolean(form.querySelector('input[type="search"], input[name="q"]')) || /(?:search|busca|filtro)/i.test(`${rawAction} ${rawId}`))
    ) {
      return true;
    }
    return false;
  }

  function isVisibleErrorElement(el) {
    if (!el) return false;
    if (el.closest('[hidden], #suape-cp-overlay, #suape-process-toolkit, [id^="siages-"], .modal:not(.show):not(.in)')) {
      return false;
    }
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const inlineDisplay = String(cur.style?.display || '').toLowerCase();
      const inlineVis = String(cur.style?.visibility || '').toLowerCase();
      if (inlineDisplay === 'none' || inlineVis === 'hidden' || cur.hasAttribute?.('hidden')) return false;
      cur = cur.parentElement;
    }
    try {
      const style = window.getComputedStyle?.(el);
      if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    } catch (_) {}
    return true;
  }

  function hasSuapFormError(isSamePath = false) {
    const selector = isSamePath
      ? '.errorlist, .errornote, .messagelist .error, p.msg.error, div.msg.error, .alert-error, .alert-danger'
      : '.errorlist, .errornote, .messagelist .error, p.msg.error, div.msg.error, .alert-error';
    return Array.from(document.querySelectorAll(selector)).some(isVisibleErrorElement);
  }

  function hasPendingCloneEditor() {
    try {
      const raw = sessionStorage.getItem('siagesClonePendingV1');
      return Boolean(raw && JSON.parse(raw)?.payload);
    } catch (_) {
      return false;
    }
  }

  function isDocEditorPath(pathname) {
    return /\/documento_eletronico\/(?:editar_documento|editar_texto[^/]*)\/\d+\/?/.test(String(pathname || ''));
  }

  function getSuapWizardStepKey() {
    const stepInput = document.querySelector('input[name$="-current_step"], input[name="current_step"]');
    const stepVal = String(stepInput?.value ?? '').trim();
    if (stepVal) return `wizard:${stepVal}`;

    const scopeText = String((document.querySelector('#content, main') || document.body)?.textContent || '');
    const stepMatch = scopeText.match(/\bpassos?\s+(\d+)\s+de\s+(\d+)\b/i);
    if (stepMatch) return `step:${stepMatch[1]}/${stepMatch[2]}`;

    if (/\/processo_eletronico\/documento_upload\/\d+\/?/.test(String(window.location?.pathname || ''))) {
      const hasPassword = Boolean(document.querySelector('input[type="password"]'));
      const hasFile = Boolean(document.querySelector('input[type="file"]'));
      if (hasPassword && !hasFile) return 'upload:sign';
      if (hasFile) return 'upload:file';
    }
    return '';
  }

  function isWizardStepTransition(stored, currentStepKey) {
    if (!currentStepKey) return false;
    if (stored?.submittedStepKey && stored.submittedStepKey !== currentStepKey) return true;
    return !stored?.submittedStepKey && (currentStepKey === 'upload:sign' || /^step:[2-9]\d*\/\d+$/.test(currentStepKey));
  }

  function armCurrentSuapForm(flowState) {
    if (!flowState?.next) return false;
    if (activeSuapFlowSubmitCleanup) {
      activeSuapFlowSubmitCleanup();
      activeSuapFlowSubmitCleanup = null;
    }
    const armedPath = String(window.location?.pathname || '/');
    const stepKey = String(getSuapWizardStepKey() || flowState.stepKey || '');
    const state = {
      ...flowState,
      stage: 'armed',
      armedPath,
      ...(stepKey ? { stepKey } : {}),
      ts: Date.now(),
    };
    activeSuapFlow = state;
    writeFlowState(state);
    showFlowBanner(`${describeFlowName(state.flow)}: após concluir esta etapa, abrirá ${describeFlowTarget(state.next)}.`);

    let pendingSubmitAt = 0;
    const markSubmitted = () => {
      if (!activeSuapFlow) return;
      pendingSubmitAt = Date.now();
      const submittedStepKey = String(getSuapWizardStepKey() || activeSuapFlow.stepKey || '');
      writeFlowState({
        ...activeSuapFlow,
        stage: 'submitted',
        submittedPath: String(window.location?.pathname || armedPath),
        ...(submittedStepKey ? { submittedStepKey } : {}),
        ts: Date.now(),
      });
    };

    const onDocSubmit = (event) => {
      if (event.defaultPrevented) return;
      const form = event.target?.closest?.('form') || event.target;
      if (isIgnoredSuapForm(form)) return;
      markSubmitted();
    };

    const onDocClick = (event) => {
      const el = event.target?.closest?.('a, button, input[type="submit"], input[type="button"], input[type="reset"]');
      if (!el || el.closest(`#${FLOW_BANNER_ID}, #suape-cp-overlay, [id^="siages-"]`)) return;
      const label = `${el.value || ''} ${el.textContent || ''} ${el.title || ''}`.trim().toLowerCase();
      if (/(cancelar|voltar|fechar|limpar|buscar|pesquisar|sair|logout)/.test(label)) {
        pendingSubmitAt = 0;
        return;
      }
      const isSubmitControl = el.matches('input[type="submit"], button[type="submit"], button:not([type]), a.btn.success, input.success, button.success');
      const form = el.form || el.closest('form');
      if (isSubmitControl && form && !isIgnoredSuapForm(form)) {
        if (typeof form.checkValidity === 'function' && !form.checkValidity()) {
          pendingSubmitAt = 0;
          return;
        }
        pendingSubmitAt = Date.now();
        return;
      }
      if (el.matches('a[href]') && !isSubmitControl) {
        pendingSubmitAt = 0;
      }
    };

    const onUnload = () => {
      if (!activeSuapFlow || !pendingSubmitAt || Date.now() - pendingSubmitAt > FLOW_TTL_MS) return;
      const current = readFlowState();
      if (current?.stage === 'submitted') return;
      markSubmitted();
    };

    document.addEventListener('submit', onDocSubmit, true);
    document.addEventListener('click', onDocClick, true);
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    activeSuapFlowSubmitCleanup = () => {
      document.removeEventListener('submit', onDocSubmit, true);
      document.removeEventListener('click', onDocClick, true);
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
    };
    return true;
  }

  function navigateFlowUrl(url, openNewTab = false) {
    if (openNewTab) {
      window.open(url, '_blank');
    } else {
      window.location.href = url;
    }
  }

  function getChainProcessId() {
    if (!IS_SUAP_PAGE) return '';
    const procMatch = String(window.location?.pathname || '').match(
      /\/processo_eletronico\/(?:processo|visualizar_processo|documento_upload|adicionar_despacho|adicionar_documento_texto|solicitar_ciencia|processo\/(?:encaminhar|encaminhar_sem_despacho))\/(\d+)\/?/,
    );
    if (procMatch?.[1]) return procMatch[1];
    const params = new URLSearchParams(String(window.location?.search || ''));
    const paramId = params.get('processo') || params.get('processo_id') || params.get('suapId');
    if (paramId && /^\d+$/.test(paramId)) return paramId;
    const processLink = document.querySelector('a[href*="/processo_eletronico/processo/"], a[href*="/processo_eletronico/visualizar_processo/"]');
    const linkMatch = processLink?.getAttribute('href')?.match(/\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)\/?/);
    if (linkMatch?.[1]) return linkMatch[1];
    const refMatch = String(document.referrer || '').match(/\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)\/?/);
    return refMatch?.[1] || '';
  }

  // Ação do gerador de despacho do SIAGES: modelo fixo (finalidade) ou grupo (finalidade '': o servidor escolhe
  // o modelo na tela de hoje), com o documento modelo do SUAP e os campos de cada finalidade.
  function buildDespachoAcao(finalidade, flowToken = null, { only = null } = {}) {
    const docPayload = (doc) => ({
      ...(doc?.templateId ? { templateId: doc.templateId } : {}),
      ...(doc?.campos?.length ? { campos: doc.campos.map((field) => ({ name: field.name, value: field.value, label: field.label })) } : {}),
    });
    // only: códigos dos despachos do grupo (ex.: servico, aquisicao); o documento modelo dos outros não vai.
    const allowed = Array.isArray(only)
      ? new Set((userPreferencesApi?.DESPACHO_MODELOS || []).filter((modelo) => only.includes(modelo.code)).map((modelo) => modelo.id))
      : null;
    const documentos = Object.fromEntries(Object.entries(userPreferences?.despachoDocumentos || {})
      .filter(([id]) => !allowed || allowed.has(id)));
    if (!finalidade) {
      return {
        grupo: true,
        ...(Object.keys(documentos).length
          ? { documentos: Object.fromEntries(Object.entries(documentos).map(([id, doc]) => [id, docPayload(doc)])) }
          : {}),
        ...(flowToken ? { flowToken } : {}),
      };
    }
    return { finalidade, ...docPayload(documentos[finalidade]), ...(flowToken ? { flowToken } : {}) };
  }

  /**
   * Botão "Gerar documento" do painel do processo: se um único fluxo ligado começa pela etapa de grupo
   * "despacho:liquidacao", o gerador abre já levando a próxima etapa desse fluxo (ex.: encaminhar à DG).
   */
  async function groupDespachoAcao(processId = '') {
    await userPreferencesReady;
    await loadUserPreferences();
    await loadFlows();
    if (!flowsApi || !flowsState || !userPreferencesApi?.groupMembers) return null;
    const despachoGroupOf = (ref) => {
      const parsed = userPreferencesApi.parseActionRef(ref);
      if (parsed?.kind !== 'grupo') return null;
      const members = userPreferencesApi.groupMembers(userPreferences, parsed.id);
      return members.length && members.every((item) => item.startsWith('despacho:')) ? members : null;
    };
    const flows = (flowsState.flows || []).filter((flow) => despachoGroupOf(flow.etapas[0]) && flowsApi.isRunnable(flow, userPreferences));
    if (flows.length !== 1) {
      if (flows.length > 1) showProcessSyncNotice('SIAGES: mais de um fluxo começa por um grupo de despachos; o documento será gerado sem seguir fluxo.');
      return null;
    }
    const ref = flows[0].etapas[0];
    const token = buildFlowToken(ref, { processId: String(processId || ''), steps: 0, flow: { id: flows[0].id, pos: 0 } });
    if (!token) return null;
    return buildDespachoAcao('', token, { only: despachoGroupOf(ref).map((item) => item.slice('despacho:'.length)) });
  }

  async function executeChainedAction(nextRef, { processId = '', steps = 0, flow = null, sourceRef = '' } = {}) {
    await userPreferencesReady;
    await loadUserPreferences();
    await loadFlows();
    if (!userPreferencesApi || !nextRef) return false;
    if (steps >= MAX_FLOW_CHAIN_STEPS) {
      showProcessSyncNotice(`SIAGES: limite de ${MAX_FLOW_CHAIN_STEPS} ações encadeadas atingido; fluxo encerrado com segurança.`);
      return false;
    }
    const parsed = userPreferencesApi.parseActionRef(nextRef);
    const info = describeStepRef(nextRef);
    if (!parsed || !info) {
      showProcessSyncNotice('SIAGES: próxima ação encadeada não encontrada.');
      return false;
    }

    if (parsed.kind === 'command' && parsed.id === 'decisao') {
      return showFlowDecision(flow, { processId, steps });
    }

    if (IS_SIAFI_PAGE) {
      const actionMap = {
        deducao: 'action-siafi-deducao',
        ddf055: 'action-siafi-ddf055',
        print: 'action-siafi-print',
        printup: 'action-siafi-printup',
        prints: 'action-siafi-prints',
        solrecfin: 'action-solrecfin',
      };
      const actionId = actionMap[parsed.id];
      const actionData = actionId ? systemActions.find((item) => item.id === actionId) : null;
      if (!actionData) {
        showProcessSyncNotice('SIAGES: próxima ação no SIAFI não encontrada.');
        return false;
      }
      await openResultDetail({ type: 'action', data: actionData }, null, { flowSteps: steps, flow });
      return true;
    }

    if (parsed.kind === 'command' && parsed.id === 'sincronizar') {
      const syncAction = systemActions.find((item) => item.id === 'action-suap-sync-now');
      if (syncAction) await openResultDetail({ type: 'action', data: syncAction }, null, { flowSteps: steps, flow });
      return Boolean(syncAction);
    }

    const pid = String(processId || getChainProcessId() || '');
    if (parsed.kind === 'document') {
      const docItem = getDocumentShortcuts().find((item) => item.shortcut === parsed.id);
      if (!docItem) {
        showProcessSyncNotice('SIAGES: modelo de documento encadeado não encontrado.');
        return false;
      }
      let url = await buildDocumentCloneUrlWithVariables(docItem, pid);
      // Documento escolhido num grupo: o fluxo segue a partir da etapa do grupo.
      const nextToken = buildFlowToken(sourceRef || info.ref, { processId: pid, steps, flow, runRef: info.ref });
      if (nextToken) {
        url = appendFlowToUrl(url, nextToken);
        stageSuapFlowLaunch(url, nextToken, false);
      }
      navigateFlowUrl(url, false);
      return true;
    }

    // Grupo de documentos: só despachos abrem o gerador do SIAGES como hoje (o servidor escolhe o modelo ali);
    // com atalhos de documento, a faixa do fluxo mostra um botão por documento e o escolhido segue o fluxo.
    const groupRefs = parsed.kind === 'grupo'
      ? userPreferencesApi.groupMembers(userPreferences, parsed.id).filter((ref) => describeStepRef(ref))
      : [];
    if (parsed.kind === 'grupo' && !groupRefs.length) {
      showProcessSyncNotice(`SIAGES: o grupo "${info.title}" está vazio; revise-o em Automações.`);
      return false;
    }
    const despachoGroup = parsed.kind === 'grupo' && groupRefs.every((ref) => ref.startsWith('despacho:'));
    if (parsed.kind === 'grupo' && !despachoGroup) {
      const groupSource = sourceRef || info.ref;
      return chooseGroupMember(info.title, groupRefs, (ref) => {
        void executeChainedAction(ref, { processId, steps, flow, sourceRef: groupSource });
      });
    }

    if (parsed.kind === 'despacho' || despachoGroup) {
      // Despacho de liquidação do SIAGES: abre o gerador no processo com o modelo escolhido; o SIAGES leva
      // a próxima etapa no link da clonagem, e o fluxo segue depois de salvar o documento.
      const modelo = despachoGroup
        ? { id: '', label: 'modelo à escolha' }
        : (userPreferencesApi.DESPACHO_MODELOS || []).find((entry) => entry.code === parsed.id);
      if (!modelo) return false;
      if (!pid) {
        // Fora de um processo: oferece o último processo aberto, com confirmação, para não gerar no processo errado.
        const found = await resolveProcessRecord('');
        if (!found) {
          showProcessSyncNotice(`SIAGES: abra o processo no SUAP para gerar o despacho (${info.title}).`);
          return false;
        }
        return confirmLastProcess(`Gerar o despacho (${modelo.label}) no processo ${processRecordLabel(found.record)}, o último aberto?`, () => {
          void executeChainedAction(nextRef, { processId: String(found.record.suapId), steps, flow, sourceRef });
        });
      }
      const acao = buildDespachoAcao(modelo.id, buildFlowToken(sourceRef || info.ref, { processId: pid, steps, flow }), {
        only: despachoGroup ? groupRefs.map((ref) => ref.slice('despacho:'.length)) : null,
      });
      const processApi = window.__siagesSuapProcessDocument;
      if (processApi?.openModal && String(processApi.getProcessId?.() || '') === pid) {
        processApi.openModal(acao);
        return true;
      }
      navigateFlowUrl(`${SUAP_APP_URL}/processo_eletronico/processo/${pid}/#siagesDespacho=${encodeURIComponent(JSON.stringify(acao))}`, !IS_SUAP_PAGE);
      return true;
    }

    if (parsed.kind === 'command' && parsed.id === 'anexarcaptura') {
      showProcessSyncNotice('SIAGES: "Anexar a captura no SUAP" roda logo depois da captura no SIAFI.');
      return false;
    }

    if (!pid) {
      showProcessSyncNotice(`SIAGES: informe o número ou ID do processo para executar ${info.shortLabel}.`);
      openPalette(`${info.shortcut} `);
      return false;
    }

    let url = '';
    if (parsed.kind === 'forward') {
      const item = getForwardShortcuts().find((entry) => entry.shortcut === parsed.id);
      if (!item) return false;
      url = buildForwardAutomationData(pid, item).url;
    } else if (parsed.kind === 'upload') {
      const item = getUploadShortcuts().find((entry) => entry.shortcut === parsed.id);
      if (!item) return false;
      const uploadData = buildUploadAutomationData(pid, item);
      persistUploadAutomation(uploadData.payload);
      url = uploadData.url;
    } else if (parsed.kind === 'command' && parsed.id === 'upload') {
      const uploadData = buildUploadAutomationData(pid);
      persistUploadAutomation(uploadData.payload);
      url = uploadData.url;
    } else if (parsed.kind === 'command' && parsed.id === 'enc') {
      url = `/processo_eletronico/processo/encaminhar/${pid}/`;
    } else if (parsed.kind === 'command' && parsed.id === 'cie') {
      url = `/processo_eletronico/solicitar_ciencia/${pid}/`;
    } else if (parsed.kind === 'command' && parsed.id === 'vis') {
      url = `/processo_eletronico/visualizar_processo/${pid}/`;
    }
    if (!url) return false;
    if (url.startsWith('/')) url = `${SUAP_APP_URL}${url}`;
    const nextToken = buildFlowToken(info.ref, { processId: pid, steps, flow });
    if (nextToken) {
      url = appendFlowToUrl(url, nextToken);
      stageSuapFlowLaunch(url, nextToken, false);
    }
    navigateFlowUrl(url, false);
    return true;
  }

  function detectPrintupSuapIdFromPage() {
    if (!IS_SUAP_PAGE) return '';
    if (!/\/processo_eletronico\/documento_upload\/(\d+)\/?/.test(String(window.location?.pathname || ''))) return '';
    try {
      const datasetSuapId = document.documentElement?.dataset?.siagesPrintupSuapId;
      if (datasetSuapId !== undefined) {
        delete document.documentElement.dataset.siagesPrintupSuapId;
        return String(datasetSuapId || getCurrentProcessId() || '');
      }
      const params = new URLSearchParams(String(window.location?.hash || '').replace(/^#/, ''));
      const rawUpload = params.get('siagesUpload');
      if (rawUpload) {
        const parsed = JSON.parse(rawUpload);
        if (parsed?.siafiUploadId) return String(parsed.suapId || getCurrentProcessId() || '');
      }
    } catch (_) {}
    return '';
  }

  // Upload aberto pela captura do SIAFI ("Anexar a captura no SUAP"): segue o fluxo que disparou a
  // captura (gravado no chrome.storage.local) ou, sem ele, o fluxo pronto do printup.
  async function readPrintupFlowCursor() {
    const area = globalThis.chrome?.storage?.local;
    if (!area?.get) return null;
    try {
      const stored = (await area.get(PRINTUP_FLOW_STORAGE_KEY))?.[PRINTUP_FLOW_STORAGE_KEY];
      await area.remove(PRINTUP_FLOW_STORAGE_KEY);
      if (!stored || Date.now() - Number(stored.ts || 0) > FLOW_TTL_MS) return null;
      const cursor = flowCursorOf(stored.cursor);
      return cursor ? { cursor, steps: Math.max(0, Number(stored.steps || 0)) } : null;
    } catch (_) {
      return null;
    }
  }

  function rememberPrintupFlowCursor(cursor, steps = 0) {
    const area = globalThis.chrome?.storage?.local;
    if (!area?.set) return;
    try {
      if (cursor) void area.set({ [PRINTUP_FLOW_STORAGE_KEY]: { cursor, steps, ts: Date.now() } });
      else void area.remove(PRINTUP_FLOW_STORAGE_KEY);
    } catch (_) {}
  }

  async function armPrintupUploadFlow(suapId = '') {
    if (!IS_SUAP_PAGE || !userPreferencesApi) return false;
    if (activeSuapFlow || readFlowState()) return false;
    const pid = String(suapId || getCurrentProcessId() || '');
    if (!flowsApi) {
      const nextRef = userPreferencesApi.getNextAction(userPreferences, 'command:printup');
      if (!nextRef) return false;
      const token = buildFlowToken('command:printup', { processId: pid, steps: 0 });
      return token ? armCurrentSuapForm(token) : false;
    }
    await flowsReady;
    const stored = await readPrintupFlowCursor();
    const cursor = stored?.cursor || flowsApi.printupCursor(flowsState, userPreferences);
    if (!cursor) return false;
    const token = buildFlowToken('command:anexarcaptura', { processId: pid, steps: stored?.steps || 1, flow: cursor });
    if (activeSuapFlow || readFlowState()) return false;
    return token ? armCurrentSuapForm(token) : false;
  }

  const IMR_ACTIVE_UPLOAD_KEY = 'siagesImrActiveUploadV1';
  const IMR_ACTIVE_UPLOAD_TTL_MS = 30 * 60 * 1000;

  function readActiveImrUpload() {
    try {
      const raw = sessionStorage.getItem(IMR_ACTIVE_UPLOAD_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.batchId || !parsed?.docId) {
        sessionStorage.removeItem(IMR_ACTIVE_UPLOAD_KEY);
        return null;
      }
      if (parsed.ts && Date.now() - Number(parsed.ts) > IMR_ACTIVE_UPLOAD_TTL_MS) {
        sessionStorage.removeItem(IMR_ACTIVE_UPLOAD_KEY);
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function clearActiveImrUpload() {
    try {
      sessionStorage.removeItem(IMR_ACTIVE_UPLOAD_KEY);
    } catch (_) {}
  }

  function sendImrUploadMessage(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ source: 'siages-upload', ...message }, (response) => {
          const runtimeError = chrome.runtime?.lastError;
          resolve(runtimeError ? { ok: false, error: runtimeError.message } : (response || { ok: false }));
        });
      } catch (error) {
        resolve({ ok: false, error: error?.message || 'A extensão não respondeu.' });
      }
    });
  }

  async function initSuapFlowChain() {
    if (!IS_SUAP_PAGE || commandPaletteDisposed) return;
    await userPreferencesReady;
    const pathname = normalizeSuapPathname(window.location?.pathname);

    // Isola a fila de anexação IMR do fluxo encadeado siagesFlow e avança ao próximo documento ao retornar ao processo.
    const activeImr = readActiveImrUpload();
    if (activeImr) {
      if (/^\/processo_eletronico\/documento_upload\/\d+\/?$/.test(pathname)) {
        return;
      }
      const procMatch = pathname.match(/^\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)\/?$/);
      if (
        procMatch &&
        (!activeImr.suapId || String(activeImr.suapId) === procMatch[1]) &&
        (activeImr.stage === 'submitted' || activeImr.stage === 'step1_submitted') &&
        !hasSuapFormError(false)
      ) {
        // Limpa antes de navegar para evitar loop no Voltar/F5.
        clearActiveImrUpload();
        const res = await sendImrUploadMessage({
          type: 'imr-complete-doc',
          queueKind: activeImr.queueKind === 'bolsa' ? 'bolsa' : 'imr',
          batchId: activeImr.batchId,
          docId: activeImr.docId,
          suapId: procMatch[1],
        });
        if (res?.ok && res.nextUrl) {
          showProcessSyncNotice(`SIAGES: documento ${activeImr.index || 1}/${activeImr.total || 1} ${activeImr.queueKind === 'bolsa' ? 'das bolsas' : 'do IMR'} anexado! Abrindo próximo documento...`);
          window.location.assign(res.nextUrl);
        } else if (res?.ok && res.completed) {
          showProcessSyncNotice(`SIAGES: todos os ${res.total || activeImr.total || 1} documento(s) ${activeImr.queueKind === 'bolsa' ? 'das bolsas' : 'do IMR'} foram anexados ao processo!`);
        } else if (res?.error) {
          showProcessSyncNotice(`SIAGES: não foi possível avançar a fila ${activeImr.queueKind === 'bolsa' ? 'das bolsas' : 'IMR'} (${res.error}).`);
        }
        return;
      }
    }

    const hashToken = consumeFlowHash();
    if (hashToken) {
      armCurrentSuapForm(hashToken);
      return;
    }

    const printupSuapId = detectPrintupSuapIdFromPage();
    if (printupSuapId) {
      void armPrintupUploadFlow(printupSuapId);
      return;
    }

    const stored = readFlowState();
    if (!stored) return;

    if (stored.stage === 'launching') {
      if (!stored.targetPath || normalizeSuapPathname(stored.targetPath) === pathname) {
        armCurrentSuapForm(stored);
      } else {
        clearFlowState();
        hideFlowBanner();
      }
      return;
    }

    if (stored.stage === 'armed') {
      if (stored.armedPath && normalizeSuapPathname(stored.armedPath) === pathname) {
        armCurrentSuapForm(stored);
      } else {
        clearFlowState();
        hideFlowBanner();
      }
      return;
    }

    const isSamePath = Boolean(stored.submittedPath && normalizeSuapPathname(stored.submittedPath) === pathname);
    if (hasSuapFormError(isSamePath)) {
      clearFlowState();
      hideFlowBanner();
      showProcessSyncNotice('SIAGES: próxima ação automática cancelada após erro ou permanência no formulário.');
      return;
    }
    if (isSamePath) {
      const currentStepKey = getSuapWizardStepKey();
      if (isWizardStepTransition(stored, currentStepKey)) {
        const { submittedPath: _sp, submittedStepKey: _ssk, ...restFlow } = stored;
        armCurrentSuapForm({ ...restFlow, stepKey: currentStepKey });
        return;
      }
      clearFlowState();
      hideFlowBanner();
      showProcessSyncNotice('SIAGES: próxima ação automática cancelada após erro ou permanência no formulário.');
      return;
    }

    if (stored.expectEditor) {
      if (isDocEditorPath(pathname)) {
        armCurrentSuapForm({ ...stored, expectEditor: false });
        return;
      }
      if (hasPendingCloneEditor()) {
        showFlowBanner(`Fluxo automático: aguardando editor de texto; após salvar abrirá ${describeFlowTarget(stored.next)}.`);
        return;
      }
    }

    // Limpa antes de navegar para evitar reexecução ao voltar no histórico (Voltar / F5).
    clearFlowState();
    hideFlowBanner();
    await executeChainedAction(stored.next, {
      processId: stored.processId || getChainProcessId() || '',
      steps: stored.steps,
      flow: stored.flow || null,
    });
  }

  function detectSiafiFeedbackState() {
    const nodes = Array.from(document.querySelectorAll('.rich-messages-label, .msgErro, .msgSucesso, [id*="msgErro"], [id*="msgSucesso"], .alert, [role="alert"]'))
      .filter((el) => !el.closest(`#${FLOW_BANNER_ID}, #suape-cp-overlay, [id^="siages-"]`));
    const texts = nodes.map((el) => String(el.textContent || '').trim()).filter(Boolean);
    const joined = texts.join(' | ').toLowerCase();
    if (/(erro|inválid|invalido|obrigat|não foi possível|nao foi possivel|falha)/.test(joined)) {
      return { status: 'error', message: texts[0] || '' };
    }
    if (/(sucesso|incluíd|incluid|alterad|registrad|confirmad)/.test(joined)) {
      return { status: 'success', message: texts[0] || '' };
    }
    return { status: 'pending', message: '' };
  }

  function watchSiafiConfirmOutcome() {
    clearInterval(siafiConfirmPollTimer);
    let ticks = 0;
    siafiConfirmPollTimer = setInterval(() => {
      if (commandPaletteDisposed || !pendingSiafiChain || pendingSiafiChain.mode !== 'awaiting-siafi-confirm') {
        clearInterval(siafiConfirmPollTimer);
        siafiConfirmPollTimer = null;
        return;
      }
      ticks += 1;
      const feedback = detectSiafiFeedbackState();
      if (feedback.status === 'error') {
        pendingSiafiChain = null;
        clearInterval(siafiConfirmPollTimer);
        siafiConfirmPollTimer = null;
        hideFlowBanner();
        showProcessSyncNotice('SIAGES: erro reportado pelo SIAFI; próxima ação automática cancelada.');
        return;
      }
      if (feedback.status === 'success') {
        const next = pendingSiafiChain;
        pendingSiafiChain = null;
        clearInterval(siafiConfirmPollTimer);
        siafiConfirmPollTimer = null;
        hideFlowBanner();
        void executeChainedAction(next.nextRef, { steps: next.steps, flow: next.flow || null });
        return;
      }
      if (ticks >= 75) {
        clearInterval(siafiConfirmPollTimer);
        siafiConfirmPollTimer = null;
      }
    }, 200);
  }

  // Atalhos dos comandos fixos personalizados no popup ("Comandos da paleta"): o atalho do servidor vira
  // o atalho padrão antes de a paleta ler o texto, inclusive em "<id> <atalho>". O padrão continua valendo.
  function applyCommandShortcuts(text) {
    const custom = userPreferences?.commandShortcuts;
    const commands = userPreferencesApi?.PALETTE_COMMANDS;
    if (!custom || !commands || !Object.keys(custom).length) return text;
    const defaults = new Map(Object.entries(custom).map(([id, shortcut]) => [
      shortcut,
      commands.find((command) => command.id === id)?.shortcut,
    ]));
    return text.replace(/^(#?\d{4,8}[:\s]+)?([a-zA-Z]+)(?=$|[:\s])/, (match, idPrefix = '', word) => {
      const target = defaults.get(word.toLowerCase());
      return target ? `${idPrefix}${target}` : match;
    });
  }

  // Atalho padrão das ações rápidas (o mesmo de PALETTE_COMMANDS em user-preferences.js).
  const SYSTEM_ACTION_SHORTCUTS = Object.freeze({
    'action-siafi-codigos-historicos': 'dedcod',
    'action-siafi-deducao': 'deducao',
    'action-siafi-ddf055': 'ddf055',
    'action-siafi-print': 'print',
    'action-siafi-printup': 'printup',
    'action-siafi-prints': 'prints',
    'action-solrecfin': 'solrecfin',
    'action-suap-sync-now': 'sincronizar',
  });

  // Códigos da situação também valem como atalho exato (a consulta de códigos históricos só cita as palavras).
  const SYSTEM_ACTION_ALIASES = Object.freeze({
    'action-siafi-deducao': ['dob035'],
    'action-siafi-ddf055': ['ddf'],
  });

  // Atalho que a paleta mostra para um comando fixo (o personalizado, se houver).
  function commandBadge(defaultShortcut) {
    const command = userPreferencesApi?.PALETTE_COMMANDS?.find((item) => item.shortcut === defaultShortcut);
    return (command && userPreferences?.commandShortcuts?.[command.id]) || defaultShortcut;
  }

  function getForwardShortcuts() {
    return userPreferences?.forwardShortcuts || [];
  }

  function forwardShortcutTitle(item) {
    return userPreferencesApi ? userPreferencesApi.forwardTitle(item) : item.title;
  }

  function getUploadShortcuts() {
    return userPreferences?.uploadShortcuts || [];
  }

  function uploadShortcutTitle(item) {
    return userPreferencesApi ? userPreferencesApi.uploadTitle(item) : item.title;
  }

  function getDocumentShortcuts() {
    return userPreferences?.documentShortcuts || [];
  }

  function documentShortcutTitle(item) {
    return userPreferencesApi ? userPreferencesApi.documentTitle(item) : item.title;
  }

  // Atalho de documento: abre a clonagem do documento modelo no SUAP; clone-document.js preenche
  // o assunto e, depois de salvar, o texto no editor (mesmo fluxo do Editor de Documentos do SIAGES).
  function buildDocumentCloneUrl(item, { dataNote = '' } = {}) {
    const contentHtml = userPreferencesApi ? userPreferencesApi.documentContentHtml(item.texto || '') : '';
    const payload = {
      source: 'siages',
      version: 1,
      documentType: 'despacho',
      subject: item.assunto,
      mode: 'review',
      ...(contentHtml ? { contentHtml, plainText: userPreferencesApi?.stripBold ? userPreferencesApi.stripBold(item.texto) : item.texto } : {}),
      // Campos do formulário de clonagem escolhidos no modelo (tipo, nível de acesso etc.).
      ...(Array.isArray(item.campos) && item.campos.length
        ? { fields: item.campos.map((field) => ({ name: field.name, value: field.value, label: field.label })) }
        : {}),
      ...(dataNote ? { dataNote } : {}),
    };
    return `${SUAP_APP_URL}/documento_eletronico/clonar_documento/${item.templateId}/#siagesClone=${encodeURIComponent(JSON.stringify(payload))}`;
  }

  // Registro de processos do background.js: suape_active_processes (por aba) e suape_recent_processes
  // (o mais recente primeiro). Fora de um processo, as variáveis e o despacho usam o último processo aberto.
  function readProcessRegistry() {
    return new Promise((resolve) => {
      try {
        if (typeof chrome === 'undefined' || !chrome?.storage?.local?.get) { resolve({ active: {}, recent: [] }); return; }
        chrome.storage.local.get(['suape_active_processes', 'suape_recent_processes'], (stored) => {
          resolve({
            active: stored?.suape_active_processes && typeof stored.suape_active_processes === 'object' ? stored.suape_active_processes : {},
            recent: Array.isArray(stored?.suape_recent_processes) ? stored.suape_recent_processes : [],
          });
        });
      } catch {
        resolve({ active: {}, recent: [] });
      }
    });
  }

  /** { record, source: 'current' | 'last' } do processo informado ou, sem ele, do último processo aberto. */
  async function resolveProcessRecord(processId = '') {
    const { active, recent } = await readProcessRegistry();
    const pid = String(processId || '');
    if (pid) {
      const all = [...Object.values(active), ...recent].filter((item) => String(item?.suapId || '') === pid);
      all.sort((a, b) => Number(b?.updatedAt || 0) - Number(a?.updatedAt || 0));
      return { record: all[0] || { suapId: pid, process: { suapId: pid } }, source: 'current' };
    }
    const last = recent.find((item) => item?.suapId)
      || Object.values(active).filter((item) => item?.suapId).sort((a, b) => Number(b?.activeAt || 0) - Number(a?.activeAt || 0))[0];
    return last ? { record: last, source: 'last' } : null;
  }

  function processRecordLabel(record) {
    const number = String(record?.process?.numProcesso || record?.processNumber || '').trim();
    return number && !/^Processo #/i.test(number) ? number : `#${record?.suapId || '?'}`;
  }

  // Atalho de documento com {variáveis}: preenche com o processo atual ou, fora de um processo, com o
  // último processo aberto, e avisa qual foi usado.
  function documentNeedsVariables(item) {
    const api = userPreferencesApi;
    return Boolean(api?.hasDocumentVariables && (api.hasDocumentVariables(item?.texto) || api.hasDocumentVariables(item?.assunto)));
  }

  async function buildDocumentCloneUrlWithVariables(item, processId = '') {
    if (!documentNeedsVariables(item)) return buildDocumentCloneUrl(item);
    const found = await resolveProcessRecord(processId || getChainProcessId() || '');
    const variables = userPreferencesApi.documentVariablesFromProcess(found?.record, {
      campus: IFRN_CAMPUS_NAMES[cachedCampusUasg] || '',
    });
    const rendered = {
      ...item,
      texto: userPreferencesApi.renderDocumentText(item.texto, variables),
      assunto: userPreferencesApi.stripBold(userPreferencesApi.renderDocumentText(item.assunto, variables)),
    };
    const dataNote = !found
      ? 'variáveis a completar (nenhum processo aberto recentemente)'
      : found.source === 'last'
        ? `dados do último processo aberto (${processRecordLabel(found.record)})`
        : `dados do processo ${processRecordLabel(found.record)}`;
    return buildDocumentCloneUrl(rendered, { dataNote });
  }

  function getDocumentActions() {
    return getDocumentShortcuts().map((item) => ({
      id: `action-documento-${item.shortcut}`,
      title: documentShortcutTitle(item),
      subtitle: `Criar documento no SUAP a partir do modelo #${item.templateId} · assunto "${item.assunto}"`,
      keywords: `${item.shortcut} documento modelo clonar ${item.assunto}`,
      shortcut: item.shortcut,
      externalUrl: buildDocumentCloneUrl(item),
      documentShortcut: item.shortcut,
      icon: 'filePlus',
      color: '#059669',
    }));
  }

  // Sem item, usa o upload padrão (o primeiro da lista de uploads).
  function buildUploadAutomationData(processId, item = null) {
    const upload = item || userPreferences?.upload || {};
    const payload = {
      source: 'siages',
      version: 1,
      action: 'suap_upload_document',
      suapId: String(processId),
      ...(upload.tipoConferencia ? { tipoConferencia: upload.tipoConferencia } : {}),
      ...(upload.tipoDocumento ? { tipoDocumento: upload.tipoDocumento } : {}),
      ...(upload.assunto ? { assunto: upload.assunto } : {}),
    };
    const hashPayload = encodeURIComponent(JSON.stringify(payload));
    return {
      payload,
      url: `/processo_eletronico/documento_upload/${processId}/#siagesUpload=${hashPayload}`,
    };
  }

  // Encaminhamento preenchido por um atalho configurado (ex.: encdg → DG/CN, encs → sem despacho).
  // Campus e setor levam os IDs do SUAP; a senha nunca é preenchida.
  function buildForwardAutomationData(processId, item) {
    const semDespacho = Boolean(item.semDespacho);
    const basePath = semDespacho
      ? `/processo_eletronico/processo/encaminhar_sem_despacho/${processId}/`
      : `/processo_eletronico/processo/encaminhar/${processId}/`;
    const hasAutofill = Boolean((!semDespacho && item.despacho) || item.campus || item.setor || item.papel);
    if (!hasAutofill) {
      return { payload: null, url: basePath };
    }
    const payload = {
      source: 'siages',
      version: 1,
      action: 'suap_forward_process',
      suapId: String(processId),
      ...(semDespacho ? { semDespacho: true } : {}),
      ...(!semDespacho && item.despacho ? { despacho: item.despacho } : {}),
      ...(item.campus ? { campus: item.campus } : {}),
      ...(item.setor ? { setor: item.setor } : {}),
      ...(item.papel ? { papel: item.papel } : {}),
    };
    const hashPayload = encodeURIComponent(JSON.stringify(payload));
    return {
      payload,
      url: `${basePath}#siagesEncaminhar=${hashPayload}`,
    };
  }

  function persistUploadAutomation(payload) {
    try {
      const record = JSON.stringify({
        payload,
        createdAt: Date.now(),
      });
      sessionStorage.setItem('siagesUploadPendingV1', record);
      localStorage.setItem('siagesUploadPendingV1', record);
      if (globalThis.chrome?.storage?.local) {
        globalThis.chrome.storage.local.set({ siagesUploadPendingV1: payload });
      }
    } catch (_) {}
  }

  // Fluxos na paleta: cada fluxo ligado aparece pelo atalho próprio (o printup segue pelo comando dele).
  function listPaletteFlows() {
    if (!flowsApi || !flowsState) return [];
    return flowsState.flows.filter((flow) => (
      flow.id !== flowsApi.PRINTUP_FLOW_ID && flow.gatilho && flowsApi.isRunnable(flow, userPreferences)
    )).map((flow) => {
      const rule = flowsApi.stepRule(flow.etapas[0]);
      const parsed = userPreferencesApi.parseActionRef(flow.etapas[0]);
      const trigger = flow.gatilho;
      return {
        flow,
        trigger,
        needsProcess: rule?.onde === 'suap' && parsed?.kind !== 'document',
        // Despacho sem processo: usa o último processo aberto, depois de confirmar (executeChainedAction).
        runsWithoutProcess: parsed?.kind === 'despacho' || parsed?.kind === 'grupo',
        subtitle: flow.etapas.map((ref) => describeStepRef(ref)?.shortLabel || ref).join(' → '),
      };
    });
  }

  function getFlowProcessActions(processId) {
    return listPaletteFlows().filter((item) => item.needsProcess).map((item) => ({
      id: `proc-fluxo-${item.flow.id}`,
      processId: String(processId),
      title: `Fluxo: ${item.flow.nome}`,
      subtitle: `${item.subtitle} · processo #${processId}`,
      shortcuts: [item.trigger, 'fluxo'].filter(Boolean),
      url: '',
      icon: 'gitFork',
      color: '#1976d2',
      badge: item.trigger,
      flowStart: { id: item.flow.id, first: item.flow.etapas[0] },
    }));
  }

  function getFlowActions() {
    return listPaletteFlows().filter((item) => !item.needsProcess || item.runsWithoutProcess).map((item) => ({
      id: `action-fluxo-${item.flow.id}`,
      title: `Fluxo: ${item.flow.nome}`,
      subtitle: item.subtitle,
      keywords: `${item.trigger} fluxo ${item.flow.nome}`,
      shortcut: item.trigger,
      icon: 'gitFork',
      color: '#1976d2',
      flowStart: { id: item.flow.id, first: item.flow.etapas[0] },
    }));
  }

  async function startFlowFromPalette(result) {
    const start = result.data.flowStart;
    closePalette();
    await flowsReady;
    const flow = flowsApi?.findFlow(flowsState, start.id);
    if (!flow || !flowsApi.isRunnable(flow, userPreferences)) {
      showProcessSyncNotice('SIAGES: este fluxo não está ativo. Revise-o em Fluxos, no painel da extensão.');
      return;
    }
    const pid = String(result.processId || result.data?.processId || getCurrentProcessId() || '');
    await executeChainedAction(flow.etapas[0], { processId: pid, steps: 0, flow: { id: flow.id, pos: 0 } });
  }

  function getProcessActions(processId) {
    if (!processId) return [];
    const uploadData = buildUploadAutomationData(processId);
    return [
      ...getFlowProcessActions(processId),
      ...getUploadShortcuts().map((item) => {
        const data = buildUploadAutomationData(processId, item);
        return {
          id: `proc-upload-atalho-${item.shortcut}`,
          processId: String(processId),
          title: uploadShortcutTitle(item),
          subtitle: `Anexar ao processo #${processId} como ${item.tipoDocumento}${item.assunto ? ` · assunto "${item.assunto}"` : ''}`,
          shortcuts: [item.shortcut],
          url: data.url,
          uploadPayload: data.payload,
          icon: 'upload',
          color: '#0A7F70',
          badge: item.shortcut,
        };
      }),
      {
        id: 'proc-upload',
        processId: String(processId),
        title: 'Fazer Upload de Documento',
        subtitle: `Anexar arquivo digitalizado ao processo #${processId}`,
        shortcuts: ['upload', 'doc', 'upld', 'anexar'],
        url: uploadData.url,
        icon: 'upload',
        color: '#0A7F70',
        badge: commandBadge('upload'),
      },
      {
        id: 'proc-encaminhar',
        title: 'Encaminhar Processo',
        subtitle: `Tramitar processo #${processId} com despacho`,
        shortcuts: ['enc', 'encaminhar', 'despacho', 'tramitar'],
        url: `/processo_eletronico/processo/encaminhar/${processId}/`,
        icon: 'send',
        color: '#2563eb',
        badge: commandBadge('enc'),
      },
      ...getForwardShortcuts().map((item) => {
        const semDespacho = Boolean(item.semDespacho);
        const destino = item.setor?.text;
        return {
          id: `proc-encaminhar-atalho-${item.shortcut}`,
          title: forwardShortcutTitle(item),
          subtitle: semDespacho
            ? (destino
              ? `Tramitar processo #${processId} sem despacho para ${destino} com o formulário preenchido`
              : `Tramitar processo #${processId} direto sem despacho`)
            : `Tramitar processo #${processId} para ${destino || 'o setor configurado'} com o formulário preenchido`,
          shortcuts: [item.shortcut],
          url: buildForwardAutomationData(processId, item).url,
          icon: semDespacho ? 'fastForward' : 'send',
          color: semDespacho ? '#d97706' : '#1d4ed8',
          badge: item.shortcut,
        };
      }),
      {
        id: 'proc-visualizar',
        title: 'Visualizar Árvore de Documentos',
        subtitle: `Ver todos os documentos e timeline do processo #${processId}`,
        shortcuts: ['vis', 'docs', 'arvore', 'timeline'],
        url: `/processo_eletronico/visualizar_processo/${processId}/`,
        icon: 'gitFork',
        color: '#7c3aed',
        badge: commandBadge('vis'),
      },
      {
        id: 'proc-ciencia',
        title: 'Solicitar Ciência',
        subtitle: `Notificar interessados sobre o processo #${processId}`,
        shortcuts: ['cie', 'ciencia', 'notificar'],
        url: `/processo_eletronico/solicitar_ciencia/${processId}/`,
        icon: 'bell',
        color: '#ea580c',
        badge: commandBadge('cie'),
      },
    ];
  }

  function scoreProcessAction(act, rawQuery) {
    if (!rawQuery) return 100;
    const q = rawQuery.trim().toLowerCase();

    for (const shortcut of act.shortcuts) {
      const s = shortcut.toLowerCase();
      if (s === q) return 100000;
      if (s.startsWith(q)) return 50000;
    }

    const title = act.title.toLowerCase();
    const subtitle = act.subtitle.toLowerCase();
    if (title.startsWith(q)) return 30000;
    if (title.includes(q)) return 20000;
    if (subtitle.includes(q)) return 10000;

    return 0;
  }

  // Formatting helpers
  function formatCurrency(value) {
    const num = Number(value) || 0;
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(num);
  }

  function formatNumber(value) {
    const num = Number(value) || 0;
    return new Intl.NumberFormat('pt-BR').format(num);
  }

  function formatDate(value) {
    if (!value) return '—';
    const raw = String(value).slice(0, 10);
    const parts = raw.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return raw;
  }

  function normalizeContratoNumero(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const match = raw.match(/(\d+)\s*\/\s*(\d{4})/);
    if (!match) return raw;
    return `${match[1].padStart(5, '0')}/${match[2]}`;
  }

  function calculateEmpenhoSaldo(emp) {
    if (emp.tipo === 'rap') {
      if (emp.saldo_rap_oficial != null && !Number.isNaN(Number(emp.saldo_rap_oficial))) {
        return Math.max(0, Number(emp.saldo_rap_oficial));
      }
      const rapInscrito = Number(emp.rap_inscrito || 0);
      const rapALiquidar = Number(emp.rap_a_liquidar || 0);
      const rapLiquidado = Number(emp.rap_liquidado || 0);
      const rapPago = Number(emp.rap_pago || 0);
      const base = rapInscrito > 0 ? rapInscrito : rapALiquidar;
      return Math.max(0, base - Math.max(rapLiquidado, rapPago));
    }
    const valor = Number(emp.valor || 0);
    const liquidadoAPagar = Number(emp.valor_liquidado_a_pagar || 0);
    const pagoOficial = Number(emp.valor_pago_oficial || 0);
    const liquidado = Number(emp.valor_liquidado_oficial || emp.valor_liquidado || 0);
    const executed = (liquidadoAPagar > 0 || pagoOficial > 0) ? (liquidadoAPagar + pagoOficial) : liquidado;
    return Math.max(0, valor - executed);
  }

  function escapeHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Busca por nome e CPF/CNPJ: sem acentos e com ou sem máscara (mesma regra de src/lib/paletteSearch.ts).
  const SEARCH_COMBINING_MARKS = /[\u0300-\u036f]/g;

  function searchDigits(value) {
    return String(value ?? '').replace(/\D/g, '');
  }

  function looksLikeDocumentQuery(query, minDigits = 4) {
    const raw = String(query || '').trim();
    return /^[\d.\-/\s*]+$/.test(raw) && searchDigits(raw).length >= minDigits;
  }

  function scoreNameMatch(name, query) {
    const text = normalizeSearchText(name).replace(/\s+/g, ' ').trim();
    const q = normalizeSearchText(query).replace(/\s+/g, ' ').trim();
    if (!text || !q) return 0;
    if (text.startsWith(q)) return 5000;
    const words = q.split(' ').filter(Boolean);
    if (words.length > 1 && words.every((word) => text.includes(word))) return 4000;
    if (text.includes(q)) return 3000;
    return 0;
  }

  function scoreDocumentMatch(documentValue, query, { minDigits, full, partial }) {
    const doc = searchDigits(documentValue);
    const digits = searchDigits(query);
    if (!doc || digits.length < minDigits) return 0;
    if ((digits.length === 11 || digits.length === 14) && doc === digits) return full;
    return doc.includes(digits) ? partial : 0;
  }

  function findHighlightRange(text, query) {
    const clean = String(query || '').trim();
    if (!text || !clean) return null;
    let normalized = '';
    const normalizedToOriginal = [];
    for (let index = 0; index < text.length; index += 1) {
      const piece = text[index].normalize('NFD').replace(SEARCH_COMBINING_MARKS, '').toLowerCase();
      for (const char of piece) {
        normalized += char;
        normalizedToOriginal.push(index);
      }
    }
    const normalizedQuery = clean.normalize('NFD').replace(SEARCH_COMBINING_MARKS, '').toLowerCase();
    const textIndex = normalizedQuery ? normalized.indexOf(normalizedQuery) : -1;
    if (textIndex !== -1) {
      return [normalizedToOriginal[textIndex], normalizedToOriginal[textIndex + normalizedQuery.length - 1] + 1];
    }
    const queryDigits = searchDigits(clean);
    if (queryDigits.length < 2) return null;
    let textDigits = '';
    const digitToOriginal = [];
    for (let index = 0; index < text.length; index += 1) {
      if (/\d/.test(text[index])) {
        textDigits += text[index];
        digitToOriginal.push(index);
      }
    }
    const digitIndex = textDigits.indexOf(queryDigits);
    if (digitIndex === -1) return null;
    const start = digitToOriginal[digitIndex];
    const end = digitToOriginal[digitIndex + queryDigits.length - 1] + 1;
    // Só atravessa separadores de máscara, nunca palavras entre números distantes.
    return /^[\d.\-/\s*]+$/.test(text.slice(start, end)) ? [start, end] : null;
  }

  function highlightMatch(text, query) {
    if (!text) return '';
    const value = String(text);
    const safeText = escapeHtml(value);
    if (!query || !String(query).trim()) return safeText;

    const range = findHighlightRange(value, query);
    if (!range) return safeText;
    const [start, end] = range;
    const before = escapeHtml(value.slice(0, start));
    const match = escapeHtml(value.slice(start, end));
    const after = escapeHtml(value.slice(end));
    return `${before}<span class="suape-cp-highlight">${match}</span>${after}`;
  }

  // Scoring for empenhos
  function scoreEmpenho(emp, rawQuery) {
    if (!rawQuery) return 0;
    const q = rawQuery.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const words = q.split(/\s+/).filter(Boolean);

    const num = (emp.numero || '').toLowerCase();
    const proc = (emp.processo || '').toLowerCase();
    const pi = (emp.plano_interno || '').toLowerCase();
    const desc = (emp.descricao || '').toLowerCase();

    let score = 0;

    // 1. NE Number (incluindo NE completa do SIAFI com prefixo de UG/Gestão ou sem zeros à esquerda)
    const canonicalQueryNe = (() => {
      const m = q.match(/(?:^|\D)(\d{4})\s*ne\s*0*(\d{1,6})$/i);
      if (!m) return '';
      return `${m[1]}ne${m[2].padStart(6, '0')}`.toLowerCase();
    })();
    if (num === q || (canonicalQueryNe && num === canonicalQueryNe)) score += 20000;
    else if (num.startsWith(q) || (canonicalQueryNe && num.startsWith(canonicalQueryNe))) score += 15000;
    else if (num.includes(q) || (num && q.includes(num))) score += 10000;

    // CPF/CNPJ com máscara (ex.: 133.884.434-24) não é número de NE: não pontua pelos dígitos da NE.
    const isMaskedDocument = /[./*-]/.test(q) && looksLikeDocumentQuery(q, 5);
    if (digits.length >= 1 && !isMaskedDocument) {
      const numDigits = num.replace(/\D/g, '');
      const sequentialPart = num.replace(/^.*?ne0*/i, '');
      const rawSequentialDigits = digits.replace(/^0+/, '') || '0';
      if (sequentialPart === digits || sequentialPart === rawSequentialDigits) score += 18000;
      else if (sequentialPart.startsWith(digits) || sequentialPart.startsWith(rawSequentialDigits)) score += 12000;
      else if (num.endsWith(digits)) score += 9000;
      else if (digits.length >= 3 && (numDigits.includes(digits) || (numDigits && digits.includes(numDigits)))) score += 5000;
    }

    // 2. PI
    if (pi) {
      if (pi === q) score += 8000;
      else if (pi.startsWith(q)) score += 6000;
      else if (pi.includes(q)) score += 3500;
    }

    // 3. Favorecido (sem acentos, palavras em qualquer ordem)
    score += scoreNameMatch(emp.favorecido_nome, rawQuery);

    // 4. Descrição
    if (desc) {
      if (desc.includes(q)) score += 2000;
      else if (words.length > 1 && words.every((w) => desc.includes(w))) score += 2500;
    }

    // 5. Processo
    if (proc && q.length >= 3 && proc.includes(q)) score += 1500;

    // 6. CPF/CNPJ com ou sem máscara (5+ dígitos; documento completo sobe para o topo)
    score += scoreDocumentMatch(emp.favorecido_documento, rawQuery, {
      minDigits: 5,
      full: 9000,
      partial: looksLikeDocumentQuery(rawQuery, 5) ? 3500 : 1000,
    });

    return score;
  }

  // Scoring for contratos
  function scoreContrato(cont, rawQuery) {
    if (!rawQuery) return 0;
    const q = rawQuery.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const words = q.split(/\s+/).filter(Boolean);

    const num = (cont.numero || '').toLowerCase();
    const obj = (cont.objeto || '').toLowerCase();
    const proc = (cont.processo || '').toLowerCase();

    let score = 0;

    // 1. Termo genérico de busca
    if (q === 'contrato' || q === 'contratos' || q === 'ct') {
      score += 1000;
    }

    // 2. Número do contrato
    if (num === q) score += 20000;
    else if (num.startsWith(q)) score += 15000;
    else if (num.includes(q)) score += 10000;

    if (digits.length >= 1) {
      const cleanContratoNum = num.replace(/\/.*$/, '').replace(/^0+/, '');
      if (cleanContratoNum === digits) score += 18000;
      else if (cleanContratoNum.startsWith(digits)) score += 12000;
      else if (num.replace(/\D/g, '').includes(digits)) score += 6000;
    }

    // 3. Fornecedor (sem acentos, palavras em qualquer ordem)
    score += scoreNameMatch(cont.fornecedorNome, rawQuery);

    // 3b. CPF/CNPJ do Fornecedor, com ou sem máscara
    score += scoreDocumentMatch(cont.fornecedorDocumento, rawQuery, { minDigits: 4, full: 9000, partial: 3500 });

    // 4. Objeto
    if (obj) {
      if (obj.includes(q)) score += 2000;
      else if (words.length > 1 && words.every((w) => obj.includes(w))) score += 2500;
    }

    // 5. Processo
    if (proc && q.length >= 3 && proc.includes(q)) score += 1500;

    return score;
  }

  function normalizeCampusUasg(value) {
    const clean = String(value || '').trim();
    return Object.prototype.hasOwnProperty.call(IFRN_CAMPUS_NAMES, clean) ? clean : DEFAULT_CAMPUS_UASG;
  }

  function readStoredCampusUasg() {
    return new Promise((resolve) => {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
          chrome.storage.local.get([USER_CAMPUS_STORAGE_KEY], (result) => {
            const raw = result?.[USER_CAMPUS_STORAGE_KEY];
            if (raw && Object.prototype.hasOwnProperty.call(IFRN_CAMPUS_NAMES, String(raw).trim())) {
              cachedCampusUasg = String(raw).trim();
            }
            resolve(cachedCampusUasg);
          });
          return;
        }
      } catch (_) {}
      resolve(cachedCampusUasg);
    });
  }

  // Supabase Fetch Helper
  async function fetchFromSupabase(table, queryParams = '', givenToken = '') {
    let token = givenToken || SUPABASE_ANON_KEY;
    if (!givenToken) {
      try {
        if (globalThis.SiagesExtensionAuth?.getSession) {
          const session = await globalThis.SiagesExtensionAuth.getSession();
          if (session?.accessToken) token = session.accessToken;
        }
      } catch (_) {}
    }

    const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${queryParams}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Erro ao consultar ${table}: ${response.statusText}`);
    }
    return response.json();
  }

  function encodeRestQuery(values) {
    const params = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => params.set(key, String(value)));
    return params.toString();
  }

  async function fetchAuthenticatedFromSupabase(table, queryParams, accessToken, extraHeaders = {}) {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${queryParams}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
    });

    if (!response.ok) throw new Error(`Não foi possível consultar os dados financeiros (${response.status}).`);
    return response;
  }

  function decodeAccessToken(accessToken) {
    try {
      const payload = accessToken.split('.')[1];
      if (!payload) return null;
      const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (_) {
      return null;
    }
  }

  async function fetchAuthenticatedRows(table, query, accessToken) {
    const response = await fetchAuthenticatedFromSupabase(table, encodeRestQuery(query), accessToken);
    return response.json();
  }

  function normalizeTerceirizadoMatricula(value) {
    return String(value || '').trim().replace(/[^0-9A-Za-z]/g, '').toLowerCase();
  }

  async function isAuthenticatedUserTerceirizado(user, accessToken, groups) {
    if (groups.some((group) => group.slug === 'terceirizado')) return true;

    const linkedRows = await fetchAuthenticatedRows('terceirizados', {
      select: 'tipo', user_id: `eq.${user.sub}`, limit: 1,
    }, accessToken);
    if (linkedRows.length > 0) return true;

    const metadata = user.user_metadata || user.raw_user_meta_data || {};
    const matricula = normalizeTerceirizadoMatricula(metadata.matricula || metadata.username || metadata.identificacao);
    if (matricula) {
      const exactRows = await fetchAuthenticatedRows('terceirizados', {
        select: 'tipo', matricula: `eq.${matricula}`, limit: 1,
      }, accessToken);
      if (exactRows.length > 0) return true;

      const candidates = await fetchAuthenticatedRows('terceirizados', {
        select: 'tipo,matricula', limit: 100,
      }, accessToken);
      if (candidates.some((candidate) => normalizeTerceirizadoMatricula(candidate.matricula) === matricula)) return true;
    }

    if (user.email) {
      const emailRows = await fetchAuthenticatedRows('terceirizados', {
        select: 'tipo', email: `eq.${user.email}`, limit: 1,
      }, accessToken);
      if (emailRows.length > 0) return true;
    }
    return false;
  }

  async function checkCondhScreenPermission(accessToken) {
    const user = decodeAccessToken(accessToken);
    if (!user?.sub) throw new Error('Não foi possível identificar a sessão da extensão. Entre novamente no SIAGES.');

    const isSuperAdmin = String(user.email || '').trim().toLowerCase() === 'cristiano.cnrn@gmail.com' ||
      user.app_metadata?.role === 'superadmin' || user.app_metadata?.is_superadmin === true;
    if (isSuperAdmin) return true;

    const memberships = await fetchAuthenticatedRows('user_group_memberships', {
      select: 'group_id,user_groups(slug)', user_id: `eq.${user.sub}`,
    }, accessToken);
    const groupIds = memberships.map((membership) => membership.group_id).filter(Boolean);
    const groups = memberships.flatMap((membership) => {
      const relation = membership.user_groups;
      return (Array.isArray(relation) ? relation : relation ? [relation] : []).filter(Boolean);
    });

    if (await isAuthenticatedUserTerceirizado(user, accessToken, groups)) return false;
    if (groupIds.length === 0) return false;

    const groupPermissions = await fetchAuthenticatedRows('user_group_screen_permissions', {
      select: 'screen_id', group_id: `in.(${groupIds.join(',')})`,
      screen_id: 'eq.liquidacoes-pagamentos', can_access: 'eq.true', limit: 1,
    }, accessToken);
    if (groupPermissions.length === 0) return false;

    const orgUsers = await fetchAuthenticatedRows('org_users', {
      select: 'org_id', user_id: `eq.${user.sub}`, limit: 1,
    }, accessToken);
    const orgId = orgUsers[0]?.org_id;
    if (!orgId) return true;

    const orgPermissions = await fetchAuthenticatedRows('org_module_permissions', {
      select: 'screen_id', org_id: `eq.${orgId}`,
      screen_id: 'eq.liquidacoes-pagamentos', can_access: 'eq.true', limit: 1,
    }, accessToken);
    return orgPermissions.length > 0;
  }

  async function getCondhAuthorizedSession() {
    if (!globalThis.SiagesExtensionAuth?.getSession) {
      throw new Error('Autentique-se na extensão Suape para consultar RP/NP.');
    }
    const session = await globalThis.SiagesExtensionAuth.getSession();
    const accessToken = session?.accessToken;
    if (!accessToken) throw new Error('Autentique-se na extensão Suape para consultar RP/NP.');

    if (condhPermissionToken !== accessToken) {
      condhPermissionToken = accessToken;
      condhPermissionPromise = checkCondhScreenPermission(accessToken);
    }
    if (!condhPermissionPromise) condhPermissionPromise = checkCondhScreenPermission(accessToken);
    let hasPermission;
    try {
      hasPermission = await condhPermissionPromise;
    } catch (error) {
      condhPermissionToken = '';
      condhPermissionPromise = null;
      throw error;
    }
    if (!hasPermission) throw new Error('Sua conta não tem acesso à tela Liquidações e Pagamentos.');
    return accessToken;
  }

  function formatCondhDocument(digits) {
    if (digits.length === 11) return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    if (digits.length === 14) return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    return digits;
  }

  // Depois de `condh`: CPF/CNPJ inteiro ou em parte (com ou sem máscara), número/final da RP/NP ou nome
  // do favorecido (mesma regra de parseCondhConsulta em src/lib/paletteSearch.ts).
  function parseCondhQuery(query) {
    const raw = String(query || '').trim();
    if (!raw) return null;
    const digits = raw.replace(/\D/g, '');
    if (/^[\d.\-/\s]+$/.test(raw) && /^(?:\d{11}|\d{14})$/.test(digits)) {
      return { kind: 'favorecido', value: digits, label: formatCondhDocument(digits) };
    }

    const number = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^\d{4,}(?:NP|RP)\d+$/.test(number)) {
      return { kind: 'numero', value: number, label: getCondhDisplayNumber(number) };
    }
    if (/^\d+$/.test(raw)) {
      return digits.length >= 5
        ? { kind: 'numero-ou-documento', value: digits, label: `final ou CPF/CNPJ com ${digits}` }
        : { kind: 'numero-parcial', value: raw, label: `número final ${raw}` };
    }
    if (/^[\d.\-/\s*]+$/.test(raw) && digits.length >= 5) {
      return { kind: 'documento-parcial', value: digits, label: `CPF/CNPJ com ${raw}` };
    }

    const words = normalizeSearchText(raw).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    if (words.join('').replace(/[^a-z]/g, '').length >= 3) {
      return { kind: 'nome', value: words.join(' '), words, label: `"${raw}"` };
    }
    return null;
  }

  function getCondhDisplayNumber(id) {
    const match = String(id || '').match(/20\d{2}(?:NP|RP)\d+/i);
    return match ? match[0].toUpperCase() : String(id || '').toUpperCase();
  }

  function resetCondhSearch() {
    condhRequestSequence += 1;
    condhSearchState = { key: '', status: 'idle', data: [], total: 0, page: 1, error: '' };
  }

  async function loadCondhPage(query, page) {
    const requestId = ++condhRequestSequence;
    const key = `${query.kind}:${query.value}`;
    condhSearchState = { ...condhSearchState, key, status: 'loading', data: [], page, error: '' };
    renderResults();

    try {
      const accessToken = await getCondhAuthorizedSession();
      const filters = {
        select: 'id,valor_original,valor_pago,estado,processo,favorecido_nome,favorecido_documento,data_emissao,fonte_sof,empenho_numero',
        order: 'data_emissao.desc.nullslast,id.desc',
      };
      // Só RP/NP. Os valores vêm de parseCondhQuery e têm apenas letras e dígitos.
      const somenteRpNp = 'id.ilike.*NP*,id.ilike.*RP*';
      if (query.kind === 'favorecido') {
        const formatted = formatCondhDocument(query.value);
        filters.favorecido_documento = `in.(${query.value},${formatted})`;
        filters.or = `(${somenteRpNp})`;
      } else if (query.kind === 'numero-ou-documento') {
        filters.and = `(or(${somenteRpNp}),or(id.ilike.*${query.value},favorecido_documento.ilike.*${query.value}*))`;
      } else if (query.kind === 'documento-parcial') {
        filters.favorecido_documento = `ilike.*${query.value}*`;
        filters.or = `(${somenteRpNp})`;
      } else if (query.kind === 'nome') {
        filters.and = `(${query.words.map((word) => `favorecido_nome.ilike.*${word}*`).join(',')})`;
        filters.or = `(${somenteRpNp})`;
      } else {
        filters.id = `ilike.*${query.value}`;
        filters.or = `(${somenteRpNp})`;
      }
      const start = (page - 1) * 20;
      const response = await fetchAuthenticatedFromSupabase(
        'documentos_habeis', encodeRestQuery(filters), accessToken,
        { Prefer: 'count=exact', 'Range-Unit': 'items', Range: `${start}-${start + 19}` },
      );
      const data = (await response.json()).filter((documento) => /20\d{2}(?:NP|RP)\d+$/i.test(String(documento.id || '')));
      const contentRange = response.headers?.get('content-range') || '';
      const totalMatch = contentRange.match(/\/(\d+)$/);
      const total = totalMatch ? Number(totalMatch[1]) : (data.length === 20 ? start + 20 : start + data.length);

      if (requestId !== condhRequestSequence) return;
      condhSearchState = { key, status: 'success', data, total, page, error: '' };
    } catch (error) {
      if (requestId !== condhRequestSequence) return;
      if (error?.message?.includes('Não foi possível consultar os dados financeiros')) {
        condhPermissionToken = '';
        condhPermissionPromise = null;
      }
      condhSearchState = { key, status: 'error', data: [], total: 0, page, error: error?.message || 'Não foi possível consultar RP/NP.' };
    }
    renderResults();
  }

  function ensureCondhSearch(query) {
    const key = `${query.kind}:${query.value}`;
    if (condhSearchState.key === key && ['loading', 'success', 'error'].includes(condhSearchState.status)) return;
    void loadCondhPage(query, 1);
  }

  // Comandos "conns" e "conob": NS (liquidação) e OB (pagamento) do Portal da Transparência, gravadas por
  // empenho em portal_documentos_empenho pela sincronização sync-portal-documentos-empenho, com a RP/NP
  // (documento hábil) ligada a cada uma. Mesma permissão do condh: tela Liquidações e Pagamentos.
  // A busca é sempre no campus ativo: o número da NS/OB se repete entre as UGs.
  const PORTAL_DOC_COMMANDS = Object.freeze({
    conns: Object.freeze({ tipo: 'NS', nome: 'NS', titulo: 'Buscar NS', color: '#7c3aed', exemplo: '2026NS001905' }),
    conob: Object.freeze({ tipo: 'OB', nome: 'OB', titulo: 'Buscar OB', color: '#2563eb', exemplo: '2026OB000418' }),
  });
  const PORTAL_DOC_SELECT = 'id,ug,empenho_numero,documento,doc_tipo,fase,data_emissao,favorecido_nome,favorecido_codigo,valor,valor_documento,observacao,processo,documento_habil_id,vinculo_metodo,ns_pareada';
  const PORTAL_DOC_PAGE_SIZE = 20;
  // UGs com RP/NP em documentos_habeis (mesma lista de v_ugs_com_dh em vincular_documentos_portal_aos_dhs).
  const PORTAL_UGS_COM_DH = Object.freeze(['158366']);
  let portalDocSearchState = { key: '', status: 'idle', data: [], total: 0, page: 1, error: '' };
  let portalDocRequestSequence = 0;

  function findPortalDocCommand(text) {
    const match = String(text || '').match(/^(conns|conob)(?=$|[:\s])/i);
    return match ? match[1].toLowerCase() : null;
  }

  // O Portal grava o CNPJ com máscara (08.334.385/0001-35) e o CPF só com os dígitos do meio (***.832.254-**):
  // a busca por parte do número aceita qualquer pontuação entre os dígitos.
  function portalDigitsPattern(digits) {
    return digits.split('').join('[^0-9]*');
  }

  // Depois de `conns`/`conob`: número inteiro (2026NS001905) ou final (1905, NS1905), empenho (2026NE000058),
  // processo, CPF/CNPJ inteiro ou em parte, ou nome do favorecido.
  function parsePortalDocQuery(queryText, tipo) {
    const raw = String(queryText || '').trim();
    if (!raw) return null;
    const upper = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const digits = raw.replace(/\D/g, '');

    const numero = upper.match(new RegExp(`^(20\\d{2})${tipo}(\\d{1,6})$`));
    if (numero) {
      const value = `${numero[1]}${tipo}${numero[2].padStart(6, '0')}`;
      return { kind: 'numero', value, label: value };
    }
    const final = upper.match(new RegExp(`^${tipo}(\\d{1,6})$`));
    if (final) return { kind: 'numero-parcial', value: final[1], label: `${tipo} terminada em ${final[1]}` };
    const empenho = upper.match(/^(20\d{2})NE(\d{1,6})$/);
    if (empenho) {
      const value = `${empenho[1]}NE${empenho[2].padStart(6, '0')}`;
      return { kind: 'empenho', value, label: `empenho ${value}` };
    }
    if (/^[\d.\-/\s]+$/.test(raw) && digits.length === 17 && /[.\/-]/.test(raw)) {
      return { kind: 'processo', value: digits, label: `processo ${raw}` };
    }
    if (/^[\d.\-/\s]+$/.test(raw) && digits.length === 14) {
      return { kind: 'cnpj', value: digits, label: formatCondhDocument(digits) };
    }
    if (/^[\d.\-/\s]+$/.test(raw) && digits.length === 11) {
      // CPF: o Portal mostra só os dígitos 4 a 9 (***.832.254-**).
      return { kind: 'cpf', value: digits.slice(3, 9), label: formatCondhDocument(digits) };
    }
    if (/^\d+$/.test(raw)) {
      return digits.length >= 5
        ? { kind: 'numero-ou-documento', value: digits, label: `final ou CPF/CNPJ com ${digits}` }
        : { kind: 'numero-parcial', value: digits, label: `${tipo} terminada em ${digits}` };
    }
    if (/^[\d.\-/\s*]+$/.test(raw) && digits.length >= 5) {
      return { kind: 'documento-parcial', value: digits, label: `CPF/CNPJ com ${raw}` };
    }

    const words = normalizeSearchText(raw).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    if (words.join('').replace(/[^a-z]/g, '').length >= 3) {
      return { kind: 'nome', value: words.join(' '), words, label: `"${raw}"` };
    }
    return null;
  }

  // Filtros da consulta em portal_documentos_empenho (PostgREST). Os valores vêm de parsePortalDocQuery e
  // têm só letras, dígitos e espaços.
  function buildPortalDocFilters(query, tipo, ug) {
    const filters = {
      select: PORTAL_DOC_SELECT,
      ug: `eq.${ug}`,
      doc_tipo: `eq.${tipo}`,
      order: 'data_emissao.desc.nullslast,documento.desc,empenho_numero.asc',
    };
    if (query.kind === 'numero') filters.documento = `eq.${query.value}`;
    else if (query.kind === 'numero-parcial') filters.documento = `like.*${query.value}`;
    else if (query.kind === 'empenho') filters.empenho_numero = `eq.${query.value}`;
    else if (query.kind === 'processo') filters.processo_digitos = `eq.${query.value}`;
    else if (query.kind === 'cnpj') filters.favorecido_codigo = `in.(${query.value},${formatCondhDocument(query.value)})`;
    else if (query.kind === 'cpf' || query.kind === 'documento-parcial') filters.favorecido_codigo = `match.${portalDigitsPattern(query.value)}`;
    else if (query.kind === 'numero-ou-documento') {
      filters.or = `(documento.like.*${query.value},favorecido_codigo.match.${portalDigitsPattern(query.value)})`;
    } else if (query.kind === 'nome') {
      filters.and = `(${query.words.map((word) => `favorecido_nome.ilike.*${word}*`).join(',')})`;
    }
    return filters;
  }

  function resetPortalDocSearch() {
    portalDocRequestSequence += 1;
    portalDocSearchState = { key: '', status: 'idle', data: [], total: 0, page: 1, error: '' };
  }

  async function loadPortalDocPage(commandId, query, page) {
    const { tipo } = PORTAL_DOC_COMMANDS[commandId];
    const requestId = ++portalDocRequestSequence;
    const key = portalDocKey(tipo, query);
    portalDocSearchState = { ...portalDocSearchState, key, status: 'loading', data: [], page, error: '' };
    renderResults();

    try {
      const accessToken = await getCondhAuthorizedSession();
      const ug = normalizeCampusUasg(await readStoredCampusUasg());
      const start = (page - 1) * PORTAL_DOC_PAGE_SIZE;
      const response = await fetchAuthenticatedFromSupabase(
        'portal_documentos_empenho', encodeRestQuery(buildPortalDocFilters(query, tipo, ug)), accessToken,
        { Prefer: 'count=exact', 'Range-Unit': 'items', Range: `${start}-${start + PORTAL_DOC_PAGE_SIZE - 1}` },
      );
      const data = (await response.json()).filter((row) => String(row.doc_tipo || '').toUpperCase() === tipo);
      const contentRange = response.headers?.get('content-range') || '';
      const totalMatch = contentRange.match(/\/(\d+)$/);
      const total = totalMatch ? Number(totalMatch[1]) : (data.length === PORTAL_DOC_PAGE_SIZE ? start + PORTAL_DOC_PAGE_SIZE : start + data.length);

      if (requestId !== portalDocRequestSequence) return;
      portalDocSearchState = { key, status: 'success', data, total, page, error: '' };
    } catch (error) {
      if (requestId !== portalDocRequestSequence) return;
      if (error?.message?.includes('Não foi possível consultar os dados financeiros')) {
        condhPermissionToken = '';
        condhPermissionPromise = null;
      }
      portalDocSearchState = { key, status: 'error', data: [], total: 0, page, error: error?.message || `Não foi possível consultar as ${tipo}.` };
    }
    renderResults();
  }

  // A chave inclui o campus ativo: trocar de campus refaz a busca.
  function portalDocKey(tipo, query) {
    return `${cachedCampusUasg || DEFAULT_CAMPUS_UASG}:${tipo}:${query.kind}:${query.value}`;
  }

  function ensurePortalDocSearch(commandId, query) {
    const key = portalDocKey(PORTAL_DOC_COMMANDS[commandId].tipo, query);
    if (portalDocSearchState.key === key && ['loading', 'success', 'error'].includes(portalDocSearchState.status)) return;
    void loadPortalDocPage(commandId, query, 1);
  }

  function portalDocValue(row) {
    return row.valor ?? row.valor_documento ?? 0;
  }

  // Comando "comprar <termo>": opções de compra, em ordem de prioridade:
  // 1) atas em que o campus é gerenciador ou participante, 2) pregões do próprio campus sem registro de preços
  // (sem ata; servem de referência de fornecedor e preço), 3) itens em atas de outras unidades do IFRN,
  // 4) carona (adesão) em atas de outros órgãos, consultada só quando o usuário abre o bloco.
  const COMPRAR_SELECT = [
    'linha_key', 'item_key', 'ata_key', 'numero_ata', 'unidade_gerenciadora_codigo', 'unidade_gerenciadora_nome',
    'data_vigencia_final', 'dias_para_vencer', 'link_ata_pncp', 'numero_item', 'codigo_item', 'descricao_item',
    'fornecedor_nome', 'valor_unitario', 'unidade_codigo', 'unidade_nome', 'tipo_unidade', 'quantidade_registrada',
    'saldo_empenho', 'saldo_adesoes', 'aceita_adesao',
  ].join(',');
  const COMPRAR_MIN_CHARS = 3;
  const COMPRAR_PREGAO_SELECT = [
    'numero_controle_pncp', 'numero_item', 'descricao', 'material_ou_servico', 'unidade_medida', 'quantidade',
    'valor_unitario_estimado', 'valor_total_estimado', 'situacao_item', 'tem_resultado',
    'licitacoes_pncp!inner(numero_compra,ano_compra,sequencial_compra,cnpj_orgao,processo,objeto_compra,srp,uasg_codigo,uasg_nome,modalidade_nome,situacao_compra_nome,data_publicacao_pncp,valor_total_homologado)',
  ].join(',');
  // Itens por bloco antes do "Ver mais": mantém os três blocos (e a carona) visíveis de cara.
  const COMPRAR_GROUP_PREVIEW = 3;
  const COMPRAR_GROUP_LIMIT = 100;

  function cleanComprarTerm(value) {
    return String(value || '').replace(/[,()*%"\\.:]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function resetComprarSearch() {
    comprarRequestSequence += 1;
    clearTimeout(comprarDebounceTimer);
    comprarState = { key: '', status: 'idle', proprias: [], ifrn: [], error: '' };
    comprarPregoesSequence += 1;
    comprarPregoes = { key: '', status: 'idle', itens: [], error: '' };
    comprarCarona = { key: '', status: 'idle', itens: [], codigos: [], error: '' };
    comprarCaronaOpen = false;
    comprarExpanded = { key: '', groups: new Set() };
  }

  // Comandos de consulta (credito, desc, atividade): mostram na própria paleta os dados das telas
  // Crédito disponível, Descentralizações e Planejamento do SIAGES, sem abrir o sistema.
  // Cada conjunto é baixado uma vez e fica na memória da página por DATA_COMMAND_TTL_MS; a busca filtra no navegador.
  const DATA_COMMAND_TTL_MS = 5 * 60 * 1000;
  const DATA_COMMAND_PREVIEW = 30;
  const dataCommandStates = new Map();

  function normalizeSearchText(value) {
    return String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  function matchesAllWords(haystack, term) {
    const words = normalizeSearchText(term).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const text = normalizeSearchText(haystack);
    return words.every((word) => text.includes(word));
  }

  function dataNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function sumBy(rows, field) {
    return rows.reduce((total, row) => total + dataNumber(row[field]), 0);
  }

  function formatImportedAt(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return formatDate(value);
    return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  const DATA_COMMANDS = {
    credito: {
      pattern: /^cr[eé]ditos?(?:[\s:]+dispon[ií]ve(?:l|is))?(?=$|[:\s])/i,
      label: 'Crédito disponível',
      screenLabel: 'Crédito disponível',
      screenPath: '/credito-disponivel',
      color: '#0d9488',
      hint: 'Digite parte do PTRES, do PI ou da descrição para filtrar, como "credito 231796".',
      async load(campusUasg) {
        // Mesmo critério da tela Crédito disponível: só o lote importado mais recente do campus.
        const latest = await fetchFromSupabase('creditos_disponiveis_detalhes', encodeRestQuery({
          select: 'import_batch_id,imported_at',
          campus_uasg: `eq.${campusUasg}`,
          order: 'imported_at.desc',
          limit: '1',
        }));
        const batch = Array.isArray(latest) ? latest[0] : null;
        if (!batch?.import_batch_id) return { rows: [], meta: {} };
        const rows = await fetchFromSupabase('creditos_disponiveis_detalhes', encodeRestQuery({
          select: 'id,ptres,plano_interno,descricao,valor',
          campus_uasg: `eq.${campusUasg}`,
          import_batch_id: `eq.${batch.import_batch_id}`,
          order: 'valor.desc',
        }));
        return { rows: Array.isArray(rows) ? rows : [], meta: { importedAt: batch.imported_at } };
      },
      // Sem termo, mostra só o que tem saldo (como o filtro padrão da tela).
      visible: (row, term) => Boolean(term) || dataNumber(row.valor) !== 0,
      searchText: (row) => [row.ptres, row.plano_interno, row.descricao].join(' '),
      summary(rows, state) {
        const updated = formatImportedAt(state.meta?.importedAt);
        return {
          subtitle: [`${formatNumber(rows.length)} linha(s) com saldo`, updated ? `Relatório de ${updated}` : 'Nenhum relatório importado'],
          metaLabel: 'Total',
          metaValue: formatCurrency(sumBy(rows, 'valor')),
        };
      },
      item: (row) => ({
        title: row.descricao || `PTRES ${row.ptres}`,
        badges: [`PTRES ${row.ptres}`],
        subtitle: [row.plano_interno ? `PI ${row.plano_interno}` : 'Sem PI'],
        metaLabel: 'Saldo',
        metaValue: formatCurrency(row.valor),
      }),
      detailTitle: (row) => `Crédito: PTRES ${row.ptres}`,
      detailMetrics: (row) => [{ label: 'Saldo disponível', value: formatCurrency(row.valor), highlight: true }],
      detailInfo: (row) => [['PTRES', row.ptres, true], ['Plano interno', row.plano_interno, true], ['Descrição', row.descricao]],
      // O detalhe lista as descentralizações recebidas pelo mesmo PTRES, como o modal da tela.
      async detailExtra(row, campusUasg) {
        if (!row.ptres) return '';
        const rows = await fetchFromSupabase('descentralizacoes', encodeRestQuery({
          select: 'id,nota_credito,data_emissao,operacao_tipo,descricao,plano_interno,natureza_despesa,valor',
          campus_uasg: `eq.${campusUasg}`,
          origem_recurso: `eq.${row.ptres}`,
          order: 'data_emissao.desc.nullslast',
          limit: '50',
        }));
        const list = Array.isArray(rows) ? rows : [];
        return `
          <div class="suape-cp-group-header"><span class="suape-cp-group-title">Descentralizações do PTRES (${list.length})</span><span class="suape-cp-group-count">${formatCurrency(sumBy(list, 'valor'))}</span></div>
          ${list.length ? list.map((item) => dataEntryCard(
            `${item.nota_credito || 'Sem NC'} • ${formatDate(item.data_emissao)}`,
            formatCurrency(item.valor),
            [item.plano_interno, item.natureza_despesa ? `ND ${item.natureza_despesa}` : '', item.descricao].filter(Boolean).join(' • '),
          )).join('') : '<p class="suape-cp-empty-desc">Nenhuma descentralização registrada para este PTRES.</p>'}
        `;
      },
    },
    desc: {
      pattern: /^(?:desc|descentraliza(?:[cç](?:[aã]o|[oõ]es))?)(?=$|[:\s])/i,
      label: 'Descentralizações',
      screenLabel: 'Descentralizações',
      screenPath: '/descentralizacoes',
      color: '#2563eb',
      hint: 'Digite a NC, o PTRES, o PI, a natureza ou parte da descrição, como "desc 2026NC001226".',
      async load(campusUasg) {
        const rows = await fetchFromSupabase('descentralizacoes', encodeRestQuery({
          select: 'id,nota_credito,data_emissao,operacao_tipo,dimensao,origem_recurso,natureza_despesa,plano_interno,descricao,valor',
          campus_uasg: `eq.${campusUasg}`,
          order: 'data_emissao.desc.nullslast',
          limit: '2000',
        }));
        return { rows: Array.isArray(rows) ? rows : [], meta: {} };
      },
      visible: () => true,
      searchText: (row) => [row.nota_credito, row.operacao_tipo, row.dimensao, row.origem_recurso, row.natureza_despesa, row.plano_interno, row.descricao].join(' '),
      summary: (rows) => ({
        subtitle: [`${formatNumber(rows.length)} lançamento(s)`, rows.length ? `Último em ${formatDate(rows[0].data_emissao)}` : 'Nenhum lançamento'],
        metaLabel: 'Total líquido',
        metaValue: formatCurrency(sumBy(rows, 'valor')),
      }),
      item: (row) => ({
        title: row.descricao || row.nota_credito || 'Descentralização',
        badges: [row.nota_credito, /anula/i.test(row.operacao_tipo || '') ? 'Anulação' : ''].filter(Boolean),
        subtitle: [formatDate(row.data_emissao), row.dimensao, row.origem_recurso ? `PTRES ${row.origem_recurso}` : '', row.plano_interno].filter(Boolean),
        metaLabel: 'Valor',
        metaValue: formatCurrency(row.valor),
      }),
      detailTitle: (row) => row.nota_credito || 'Descentralização',
      detailMetrics: (row) => [
        { label: 'Valor', value: formatCurrency(row.valor), highlight: true },
        { label: 'Emissão', value: formatDate(row.data_emissao) },
      ],
      detailInfo: (row) => [
        ['Operação', row.operacao_tipo], ['Dimensão', row.dimensao], ['PTRES', row.origem_recurso, true],
        ['Natureza', row.natureza_despesa, true], ['Plano interno', row.plano_interno, true], ['Descrição', row.descricao],
      ],
    },
    atividade: {
      pattern: /^(?:ativ|atividades?)(?=$|[:\s])/i,
      label: 'Atividades do planejamento',
      screenLabel: 'Planejamento',
      screenPath: '/planejamento',
      color: '#9333ea',
      hint: 'Digite parte da atividade, da dimensão, do componente ou do PI, como "atividade manutenção".',
      async load(campusUasg) {
        const rows = await fetchFromSupabase('atividades', encodeRestQuery({
          select: 'id,atividade,descricao,dimensao,componente_funcional,processo,tipo_atividade,valor_total,saldo_disponivel,origem_recurso,natureza_despesa,plano_interno,sync_active',
          campus_uasg: `eq.${campusUasg}`,
          order: 'valor_total.desc.nullslast',
          limit: '3000',
        }));
        // Atividades que saíram do plano no SUAP ficam inativas e a tela também as esconde.
        return { rows: (Array.isArray(rows) ? rows : []).filter((row) => row.sync_active !== false), meta: {} };
      },
      visible: () => true,
      searchText: (row) => [row.atividade, row.descricao, row.dimensao, row.componente_funcional, row.processo, row.plano_interno, row.origem_recurso, row.natureza_despesa].join(' '),
      summary: (rows) => ({
        subtitle: [`${formatNumber(rows.length)} atividade(s)`, `Saldo ${formatCurrency(sumBy(rows, 'saldo_disponivel'))}`],
        metaLabel: 'Planejado',
        metaValue: formatCurrency(sumBy(rows, 'valor_total')),
      }),
      item: (row) => ({
        title: row.atividade || row.descricao || 'Atividade',
        badges: [String(row.dimensao || '').split(' - ')[0], row.tipo_atividade === 'campus' ? '' : row.tipo_atividade].filter(Boolean),
        subtitle: [row.componente_funcional && row.componente_funcional !== '-' ? row.componente_funcional : '', row.origem_recurso ? `PTRES ${row.origem_recurso}` : '', `Saldo ${formatCurrency(row.saldo_disponivel)}`].filter(Boolean),
        metaLabel: 'Planejado',
        metaValue: formatCurrency(row.valor_total),
      }),
      detailTitle: () => 'Atividade do planejamento',
      detailMetrics: (row) => [
        { label: 'Valor planejado', value: formatCurrency(row.valor_total) },
        { label: 'Saldo disponível', value: formatCurrency(row.saldo_disponivel), highlight: dataNumber(row.saldo_disponivel) > 0 },
      ],
      detailInfo: (row) => [
        ['Atividade', row.atividade], ['Descrição', row.descricao !== row.atividade ? row.descricao : ''], ['Dimensão', row.dimensao],
        ['Componente', row.componente_funcional !== '-' ? row.componente_funcional : ''], ['Processo', row.processo, true],
        ['PTRES', row.origem_recurso, true], ['Natureza', row.natureza_despesa, true], ['Plano interno', row.plano_interno],
      ],
    },
  };

  function findDataCommand(text) {
    for (const [id, command] of Object.entries(DATA_COMMANDS)) {
      const match = String(text || '').match(command.pattern);
      if (match) return { id, query: String(text).slice(match[0].length).replace(/^[:\s]+/, '').trim() };
    }
    return null;
  }

  function getDataCommandState(id) {
    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    let state = dataCommandStates.get(id);
    if (!state || state.key !== campusUasg) {
      state = { key: campusUasg, status: 'idle', rows: [], meta: {}, fetchedAt: 0, error: '', expanded: '' };
      dataCommandStates.set(id, state);
    }
    const expired = state.status === 'success' && Date.now() - state.fetchedAt > DATA_COMMAND_TTL_MS;
    if (state.status === 'idle' || state.status === 'error-retry' || expired) {
      // Dado vencido continua na tela enquanto a nova consulta roda.
      if (state.status !== 'success') state.status = 'loading';
      state.fetchedAt = Date.now();
      const requestKey = campusUasg;
      DATA_COMMANDS[id].load(campusUasg).then(({ rows, meta }) => {
        if (dataCommandStates.get(id) !== state || state.key !== requestKey) return;
        Object.assign(state, { status: 'success', rows, meta, fetchedAt: Date.now(), error: '' });
      }).catch((error) => {
        if (dataCommandStates.get(id) !== state) return;
        if (state.status !== 'success') {
          Object.assign(state, { status: 'error', error: error?.message || 'Não foi possível consultar os dados.' });
        }
      }).finally(() => {
        if (dataCommandStates.get(id) === state && overlayEl?.classList.contains('suape-cp-visible')) renderResults();
      });
    }
    return state;
  }

  function dataEntryCard(title, value, desc) {
    return `
      <div class="suape-cp-entry-card">
        <div class="suape-cp-entry-top">
          <span class="suape-cp-entry-title">${escapeHtml(title)}</span>
          <span class="suape-cp-entry-value">${escapeHtml(value)}</span>
        </div>
        ${desc ? `<p class="suape-cp-entry-desc">${escapeHtml(desc)}</p>` : ''}
      </div>
    `;
  }

  function renderDataCommandResults(id, queryText) {
    const command = DATA_COMMANDS[id];
    const term = String(queryText || '').trim();
    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    const campusName = IFRN_CAMPUS_NAMES[campusUasg] || campusUasg;
    ['#suape-cp-count-all', '#suape-cp-count-empenhos', '#suape-cp-count-contratos', '#suape-cp-count-processo'].forEach((selector) => {
      const count = overlayEl?.querySelector(selector);
      if (count) count.style.display = 'none';
    });
    const state = getDataCommandState(id);
    if (state.status === 'loading' || state.status === 'idle') {
      renderCondhMessage(`Carregando ${command.label.toLowerCase()}...`, `Dados de ${campusName}.`, true);
      return;
    }
    if (state.status === 'error') {
      state.status = 'error-retry';
      renderCondhMessage(`Não foi possível carregar ${command.label.toLowerCase()}`, state.error || 'Verifique sua sessão e tente novamente.');
      return;
    }

    const filtered = state.rows.filter((row) => command.visible(row, term) && matchesAllWords(command.searchText(row), term));
    const expanded = state.expanded === term;
    const shown = expanded ? filtered : filtered.slice(0, DATA_COMMAND_PREVIEW);
    const summary = command.summary(filtered, state);

    currentResults = [];
    let html = comprarGroupHeader(`${command.label} — ${campusName}`, term ? `${formatNumber(filtered.length)} resultado(s)` : '', command.color);
    const screenIndex = currentResults.push({ type: 'data_screen', data: { id } }) - 1;
    html += comprarItemHtml(screenIndex, {
      title: `Abrir a tela ${command.screenLabel} no SIAGES`,
      badges: term ? [`Filtro: ${term}`] : [],
      subtitle: summary.subtitle,
      metaLabel: summary.metaLabel,
      metaValue: summary.metaValue,
      hint: 'Abrir ↵',
      color: command.color,
    });
    if (!filtered.length) {
      html += `<p class="suape-cp-empty-desc" style="padding: 8px 14px 10px;">${escapeHtml(term ? `Nada encontrado com "${term}".` : 'Nenhum registro para mostrar.')} ${escapeHtml(command.hint)}</p>`;
    }
    for (const row of shown) {
      const index = currentResults.push({ type: 'data_row', data: { id, row } }) - 1;
      html += comprarItemHtml(index, { ...command.item(row), hint: 'Detalhes ↵', color: command.color });
    }
    if (shown.length < filtered.length) {
      const index = currentResults.push({ type: 'data_more', data: { id, term } }) - 1;
      html += `
        <div class="suape-cp-item suape-cp-comprar-more ${index === selectedIndex ? 'suape-cp-item-selected' : ''}" data-index="${index}" data-data-more="${id}">
          <div class="suape-cp-item-body">
            <span class="suape-cp-item-title-text" style="--suape-cp-more-color: ${command.color};">Ver mais ${formatNumber(filtered.length - shown.length)}</span>
          </div>
          <span class="suape-cp-item-action-hint">Expandir ↵</span>
        </div>
      `;
    }
    if (selectedIndex >= currentResults.length) selectedIndex = Math.max(0, currentResults.length - 1);
    setElementHtml(listEl, html);
    listEl.querySelectorAll('.suape-cp-item').forEach((element) => {
      element.addEventListener('click', () => {
        const result = currentResults[Number(element.dataset.index)];
        if (result) openResultDetail(result);
      });
      element.addEventListener('mouseenter', () => {
        selectedIndex = Number(element.dataset.index);
        updateSelectedVisual();
      });
    });
  }

  async function openDataCommandDetail(id, row) {
    const command = DATA_COMMANDS[id];
    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    const view = beginDetailView(command.detailTitle(row));
    const body = view.body;
    const render = (extraHtml) => {
      setElementHtml(body, `
        <div class="suape-cp-metric-grid">
          ${command.detailMetrics(row).map((metric) => `
            <div class="suape-cp-metric-card ${metric.highlight ? 'metric-highlight' : ''}">
              <p class="suape-cp-metric-label">${escapeHtml(metric.label)}</p>
              <p class="suape-cp-metric-value">${escapeHtml(metric.value)}</p>
            </div>
          `).join('')}
        </div>
        <div class="suape-cp-info-card">
          ${command.detailInfo(row).map(([label, value, mono]) => comprarInfoRow(label, value, mono)).join('')}
        </div>
        ${extraHtml ? `<div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">${extraHtml}</div>` : ''}
        ${comprarLinkButtons([{ label: `Abrir ${command.screenLabel} no SIAGES`, url: `${SIAGES_APP_URL}${command.screenPath}` }])}
      `);
      bindComprarLinkButtons(body);
    };
    const loading = command.detailExtra ? '<p class="suape-cp-empty-desc">Carregando...</p>' : '';
    render(loading);
    showDetailView(view);
    if (!command.detailExtra) return;
    let extra = '';
    try {
      extra = await command.detailExtra(row, campusUasg);
    } catch (_) {
      extra = '<p class="suape-cp-empty-desc">Não foi possível carregar os dados relacionados.</p>';
    }
    if (!view.isAlive()) return;
    if (view.titleEl.textContent !== command.detailTitle(row)) return;
    render(extra);
  }

  function expandDataCommand(id, term) {
    const state = dataCommandStates.get(id);
    if (state) state.expanded = term;
    renderResults();
  }

  function comprarNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  // Agrupa as linhas (uma por item e unidade) em um registro por item de ata.
  function groupComprarRows(rows, campusUasg) {
    const proprias = [];
    const byItem = new Map();
    for (const row of rows) {
      const unidade = String(row.unidade_codigo || '').trim();
      if (unidade === campusUasg) {
        proprias.push(row);
        continue;
      }
      const current = byItem.get(row.item_key) || { ...row, participantes: [], saldoTotal: 0 };
      if (unidade) current.participantes.push(row.unidade_nome || IFRN_CAMPUS_NAMES[unidade] || unidade);
      current.saldoTotal += comprarNumber(row.saldo_empenho) || 0;
      if (String(row.tipo_unidade || '').toUpperCase() === 'GERENCIADORA') {
        current.aceita_adesao = row.aceita_adesao;
        current.saldo_adesoes = row.saldo_adesoes;
      }
      byItem.set(row.item_key, current);
    }
    const proprioItens = new Set(proprias.map((row) => row.item_key));
    const bySaldo = (a, b) => (comprarNumber(b.saldo_empenho ?? b.saldoTotal) || 0) - (comprarNumber(a.saldo_empenho ?? a.saldoTotal) || 0)
      || (comprarNumber(a.valor_unitario) ?? Infinity) - (comprarNumber(b.valor_unitario) ?? Infinity);
    proprias.sort(bySaldo);
    const ifrn = Array.from(byItem.values()).filter((item) => !proprioItens.has(item.item_key));
    ifrn.sort((a, b) => (b.saldoTotal - a.saldoTotal) || ((comprarNumber(a.valor_unitario) ?? Infinity) - (comprarNumber(b.valor_unitario) ?? Infinity)));
    return { proprias, ifrn };
  }

  async function loadComprarResults(term) {
    const requestId = ++comprarRequestSequence;
    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    const key = `${campusUasg}:${term.toLowerCase()}`;
    try {
      const filters = {
        select: COMPRAR_SELECT,
        vigente: 'is.true',
        order: 'valor_unitario.asc.nullslast',
        limit: '400',
      };
      if (/^\d{3,}$/.test(term)) {
        filters.or = `(codigo_item.eq.${term},descricao_item.ilike."*${term}*")`;
      } else {
        // Todas as palavras precisam aparecer na descrição, em qualquer ordem ("papel a4" acha "PAPEL ... A4").
        const words = term.split(' ').filter(Boolean).slice(0, 5);
        filters.and = `(${words.map((word) => `descricao_item.ilike."*${word}*"`).join(',')})`;
      }
      const rows = await fetchFromSupabase('atas_registro_precos_itens_saldo', encodeRestQuery(filters));
      if (requestId !== comprarRequestSequence) return;
      const { proprias, ifrn } = groupComprarRows(Array.isArray(rows) ? rows : [], campusUasg);
      comprarState = { key, status: 'success', proprias, ifrn, error: '' };
    } catch (error) {
      if (requestId !== comprarRequestSequence) return;
      comprarState = { key, status: 'error', proprias: [], ifrn: [], error: error?.message || 'Não foi possível consultar as atas.' };
    }
    if (comprarCaronaOpen) void loadComprarCarona(term);
    renderResults();
  }

  function comprarPregaoFilters(term, campusUasg) {
    const filters = {
      select: COMPRAR_PREGAO_SELECT,
      'licitacoes_pncp.uasg_codigo': `eq.${campusUasg}`,
      'licitacoes_pncp.srp': 'is.false',
      limit: '200',
    };
    const words = term.split(' ').filter(Boolean).slice(0, 5);
    filters.and = `(${words.map((word) => `descricao.ilike."*${word}*"`).join(',')})`;
    return filters;
  }

  function comprarPregaoKey(item) {
    return `${item.numero_controle_pncp || ''}#${item.numero_item ?? ''}`;
  }

  async function loadComprarPregoes(term, key, campusUasg) {
    const requestId = ++comprarPregoesSequence;
    try {
      const rows = await fetchFromSupabase('licitacoes_pncp_itens', encodeRestQuery(comprarPregaoFilters(term, campusUasg)));
      if (requestId !== comprarPregoesSequence) return;
      const itens = (Array.isArray(rows) ? rows : [])
        .filter((row) => row && row.licitacoes_pncp && row.licitacoes_pncp.srp !== true)
        .map((row) => ({ ...row, pregao_key: comprarPregaoKey(row) }))
        .sort((a, b) => String(b.licitacoes_pncp.data_publicacao_pncp || '').localeCompare(String(a.licitacoes_pncp.data_publicacao_pncp || ''))
          || (Number(a.numero_item) || 0) - (Number(b.numero_item) || 0));
      comprarPregoes = { key, status: 'success', itens, error: '' };
    } catch (error) {
      if (requestId !== comprarPregoesSequence) return;
      comprarPregoes = { key, status: 'error', itens: [], error: error?.message || 'Não foi possível consultar os pregões.' };
    }
    if (comprarState.key === key && comprarState.status !== 'loading') renderResults();
  }

  function ensureComprarSearch(term) {
    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    const key = `${campusUasg}:${term.toLowerCase()}`;
    if (comprarState.key === key) return;
    comprarPregoesSequence += 1;
    comprarPregoes = { key, status: 'loading', itens: [], error: '' };
    comprarRequestSequence += 1;
    comprarState = { key, status: 'loading', proprias: [], ifrn: [], error: '' };
    clearTimeout(comprarDebounceTimer);
    // Espera a pessoa parar de digitar antes de consultar.
    comprarDebounceTimer = setTimeout(() => {
      void loadComprarPregoes(term, key, campusUasg);
      void loadComprarResults(term);
    }, 350);
  }

  // Códigos CATMAT/CATSER mais frequentes entre os itens encontrados (a carona busca por código).
  function comprarCaronaCodes() {
    const frequency = new Map();
    for (const row of [...comprarState.proprias, ...comprarState.ifrn]) {
      const code = String(row.codigo_item || '').replace(/\D/g, '');
      if (code) frequency.set(code, (frequency.get(code) || 0) + 1);
    }
    return Array.from(frequency.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([code]) => code);
  }

  async function loadComprarCarona(term) {
    const key = comprarState.key;
    if (comprarState.status !== 'success' || (comprarCarona.key === key && comprarCarona.status !== 'error')) return;
    const porCodigo = /^\d{3,}$/.test(term);
    const codigos = porCodigo ? [term] : comprarCaronaCodes();
    // Códigos genéricos (ex.: locação para eventos) cobrem itens diferentes: a descrição também precisa ter as palavras.
    const termos = porCodigo ? [] : term.split(' ').filter(Boolean).slice(0, 5);
    if (!codigos.length) {
      comprarCarona = { key, status: 'success', itens: [], codigos: [], error: '' };
      renderResults();
      return;
    }
    comprarCarona = { key, status: 'loading', itens: [], codigos, error: '' };
    renderResults();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), COMPRAR_CARONA_TIMEOUT_MS);
    try {
      let token = SUPABASE_ANON_KEY;
      try {
        const session = await globalThis.SiagesExtensionAuth?.getSession?.();
        if (session?.accessToken) token = session.accessToken;
      } catch (_) {}
      const response = await fetch(`${SUPABASE_URL}/functions/v1/sync-atas-registro-precos`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'carona', codigoItens: codigos, termos, source: 'extensao-comprar' }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Não foi possível consultar as atas de outros órgãos (${response.status}).`);
      const payload = await response.json();
      if (comprarCarona.key !== key) return;
      const ifrnUasgs = new Set(Object.keys(IFRN_CAMPUS_NAMES));
      const itens = (Array.isArray(payload?.itens) ? payload.itens : [])
        .filter((item) => !ifrnUasgs.has(String(item?.unidadeGerenciadoraCodigo || '').trim()));
      const parcial = Array.isArray(payload?.errors) && payload.errors.length > 0;
      if (parcial && !itens.length) throw new Error('O Compras.gov não respondeu a consulta agora. Tente de novo em alguns instantes.');
      comprarCarona = { key, status: 'success', itens, codigos, parcial, error: '' };
    } catch (error) {
      if (comprarCarona.key !== key) return;
      const message = error?.name === 'AbortError'
        ? 'O Compras.gov demorou demais para responder. Tente de novo em alguns instantes.'
        : error?.message || 'Não foi possível consultar as atas de outros órgãos.';
      comprarCarona = { key, status: 'error', itens: [], codigos, error: message };
    } finally {
      clearTimeout(timeout);
    }
    renderResults();
  }

  function isComprarGroupExpanded(group) {
    return comprarExpanded.key === comprarState.key && comprarExpanded.groups.has(group);
  }

  function visibleComprarItems(group, items) {
    return items.slice(0, isComprarGroupExpanded(group) ? COMPRAR_GROUP_LIMIT : COMPRAR_GROUP_PREVIEW);
  }

  function expandComprarGroup(group) {
    if (comprarExpanded.key !== comprarState.key) comprarExpanded = { key: comprarState.key, groups: new Set() };
    comprarExpanded.groups.add(group);
    renderResults();
  }

  function toggleComprarCarona(term) {
    comprarCaronaOpen = !comprarCaronaOpen;
    if (comprarCaronaOpen) void loadComprarCarona(term);
    renderResults();
  }

  // Os dados da paleta vêm do cache compartilhado do service worker (palette-data-cache.js):
  // navegar no SUAP não consulta o Supabase de novo enquanto o cache estiver válido.
  const PALETTE_DATA_SOURCE = 'siages-palette-data';

  function requestPaletteBackground(type, payload = {}) {
    return new Promise((resolve) => {
      const runtime = globalThis.chrome?.runtime;
      if (!runtime?.sendMessage) {
        resolve(null);
        return;
      }
      try {
        runtime.sendMessage({ source: PALETTE_DATA_SOURCE, type, ...payload }, (response) => {
          if (runtime.lastError || !response?.ok) {
            resolve(null);
            return;
          }
          resolve(response);
        });
      } catch (_) {
        resolve(null);
      }
    });
  }

  // Caminho reserva, usado só quando o service worker não responde.
  async function fetchPaletteDatasetsDirect(campusUasg, token) {
    const campus = encodeURIComponent(campusUasg);
    const [empenhos, contratosApi, contratosLocais] = await Promise.allSettled([
      fetchFromSupabase(
        'empenhos',
        `select=id,campus_uasg,numero,descricao,valor,natureza_despesa,plano_interno,favorecido_nome,favorecido_documento,valor_liquidado,valor_liquidado_oficial,valor_pago_oficial,valor_liquidado_a_pagar,status,tipo,rap_inscrito,rap_a_liquidar,rap_liquidado,rap_pago,saldo_rap_oficial,processo&campus_uasg=eq.${campus}&order=numero.desc&limit=1500`,
        token,
      ),
      fetchFromSupabase(
        'contratos_api',
        `select=id,numero,fornecedor_nome,fornecedor_documento,unidade_codigo,unidade_nome,unidade_origem_codigo,unidade_origem_nome,objeto,processo,vigencia_inicio,vigencia_fim,vigencia_inicio_derivada,vigencia_fim_derivada,valor_global,valor_acumulado,situacao_derivada,campus_scope_reason&situacao_derivada=eq.true&campus_scope_reason=in.(ug_campus,reitoria_com_empenho_campus,reitoria_com_fatura_campus)&or=(unidade_codigo.is.null,unidade_codigo.eq.${campus},unidade_origem_codigo.eq.${campus},unidade_codigo.eq.158155)&order=numero.asc`,
        token,
      ),
      fetchFromSupabase(
        'contratos',
        `select=id,numero,contratada,valor,data_inicio,data_termino&campus_uasg=eq.${campus}`,
        token,
      ),
    ]);
    const valueOf = (result) => (result.status === 'fulfilled' ? (result.value || []) : null);
    return { empenhos: valueOf(empenhos), contratosApi: valueOf(contratosApi), contratosLocais: valueOf(contratosLocais) };
  }

  function applyPaletteDatasets(campusUasg, datasets) {
    if (Array.isArray(datasets?.empenhos)) {
      empenhosCache = datasets.empenhos.filter(
        (emp) => !emp?.campus_uasg || String(emp.campus_uasg).trim() === campusUasg,
      );
    }

    const apiContratos = Array.isArray(datasets?.contratosApi) ? datasets.contratosApi : [];
    const localContratos = Array.isArray(datasets?.contratosLocais) ? datasets.contratosLocais : [];
    loadedCampusUasg = campusUasg;

    const contratosMap = new Map();
    for (const api of apiContratos) {
      if (api.situacao_derivada !== true) continue;
      if (api.campus_scope_reason && !['ug_campus', 'reitoria_com_empenho_campus', 'reitoria_com_fatura_campus'].includes(api.campus_scope_reason)) {
        continue;
      }
      if (
        api.unidade_codigo &&
        String(api.unidade_codigo).trim() !== campusUasg &&
        String(api.unidade_origem_codigo || '').trim() !== campusUasg &&
        String(api.unidade_codigo).trim() !== '158155'
      ) {
        continue;
      }

      const norm = normalizeContratoNumero(api.numero) || api.numero;
      contratosMap.set(norm, {
        id: api.id,
        numero: api.numero,
        fornecedorNome: api.fornecedor_nome || '',
        fornecedorDocumento: api.fornecedor_documento || '',
        objeto: api.objeto || '',
        processo: api.processo || '',
        valor: Number(api.valor_acumulado || api.valor_global || 0),
        vigenciaInicio: api.vigencia_inicio_derivada || api.vigencia_inicio,
        vigenciaFim: api.vigencia_fim_derivada || api.vigencia_fim,
        unidadeNome: api.unidade_nome || 'IFRN',
        unidadeOrigemNome: api.unidade_origem_nome || null,
        status: 'Ativo',
        isApi: true,
        apiContrato: api,
      });
    }

    for (const loc of localContratos) {
      const statusNorm = (loc.status || '').trim().toLowerCase();
      if (['inativo', 'encerrado', 'concluido', 'concluído', 'rescindido', 'cancelado'].includes(statusNorm)) continue;

      const norm = normalizeContratoNumero(loc.numero) || loc.numero;
      if (contratosMap.has(norm)) {
        const existing = contratosMap.get(norm);
        if (!existing.fornecedorNome && loc.contratada) existing.fornecedorNome = loc.contratada;
        if (!existing.objeto && loc.objeto) existing.objeto = loc.objeto;
      } else {
        contratosMap.set(norm, {
          id: loc.id,
          numero: loc.numero,
          fornecedorNome: loc.contratada || '',
          fornecedorDocumento: '',
          objeto: loc.objeto || '',
          processo: loc.processo || '',
          valor: Number(loc.valor || 0),
          vigenciaInicio: loc.data_inicio,
          vigenciaFim: loc.data_termino,
          unidadeNome: 'IFRN',
          unidadeOrigemNome: null,
          status: loc.status || 'Ativo',
          isApi: false,
        });
      }
    }

    contratosCache = Array.from(contratosMap.values());
  }

  async function refreshStalePaletteData(campusUasg) {
    const fresh = await requestPaletteBackground('get-data', { campusUasg, waitFresh: true });
    if (commandPaletteDisposed || !fresh?.datasets || campusUasg !== cachedCampusUasg) return;
    applyPaletteDatasets(campusUasg, fresh.datasets);
    if (overlayEl?.classList.contains('suape-cp-visible')) renderResults();
  }

  // Load Data
  async function loadData(force = false) {
    if (isFetching) return;
    if (!force && empenhosCache && contratosCache && loadedCampusUasg === cachedCampusUasg) return;

    isFetching = true;
    let staleCampusUasg = '';
    try {
      let token = SUPABASE_ANON_KEY;
      let sessionCampus = '';
      try {
        if (globalThis.SiagesExtensionAuth?.getSession) {
          const session = await globalThis.SiagesExtensionAuth.getSession();
          if (session?.accessToken) token = session.accessToken;
          if (session?.campusUasg) sessionCampus = session.campusUasg;
        }
        if (!sessionCampus && typeof globalThis.SiagesExtensionAuth?.getCampus === 'function') {
          sessionCampus = await globalThis.SiagesExtensionAuth.getCampus();
        }
      } catch (_) {}

      const campusUasg = normalizeCampusUasg(sessionCampus || cachedCampusUasg);
      cachedCampusUasg = campusUasg;

      const shared = await requestPaletteBackground('get-data', { campusUasg, force });
      const datasets = shared?.datasets || await fetchPaletteDatasetsDirect(campusUasg, token);
      if (shared?.stale) staleCampusUasg = campusUasg;
      applyPaletteDatasets(campusUasg, datasets);
    } catch (e) {
      console.warn('Suape Command Palette: Erro ao carregar dados', e);
    } finally {
      isFetching = false;
      renderResults();
    }
    // Cache vencido: a paleta já mostrou o que tinha e troca pelos dados novos quando chegarem.
    if (staleCampusUasg) void refreshStalePaletteData(staleCampusUasg);
  }

  const EXPANDED_STORAGE_KEY = 'siages-palette-expanded';
  let paletteExpanded = false;
  try {
    paletteExpanded = localStorage.getItem(EXPANDED_STORAGE_KEY) === '1';
  } catch (_) {}

  const THEME_STORAGE_KEY = 'siages-palette-theme';
  let currentPaletteTheme = IS_SUAP_PAGE ? 'auto' : 'light'; // 'auto' (no SUAP) | 'light' | 'dark'
  let detectedSuapPaletteTheme = null;
  let suapPaletteThemeWatcherDispose = null;

  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark' || (IS_SUAP_PAGE && savedTheme === 'auto')) {
      currentPaletteTheme = savedTheme;
    }
  } catch (_) {}

  function getSuapPaletteThemeApi() {
    return IS_SUAP_PAGE ? (globalThis.SiagesSuapTheme || null) : null;
  }

  function detectSuapPaletteTheme() {
    const api = getSuapPaletteThemeApi();
    if (!api?.detectSuapTheme) return null;
    try {
      return api.detectSuapTheme();
    } catch {
      return null;
    }
  }

  function getEffectiveTheme() {
    if (currentPaletteTheme === 'dark' || currentPaletteTheme === 'light') {
      return currentPaletteTheme;
    }
    if (IS_SUAP_PAGE && detectedSuapPaletteTheme?.detected) {
      return detectedSuapPaletteTheme.mode;
    }
    return 'light';
  }

  function applyPaletteTheme(theme, options = {}) {
    const normalized = theme === 'dark' || theme === 'light' || (IS_SUAP_PAGE && theme === 'auto')
      ? theme
      : (IS_SUAP_PAGE ? 'auto' : 'light');
    currentPaletteTheme = normalized;
    if (options.persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, normalized);
      } catch (_) {}
    }

    const api = getSuapPaletteThemeApi();
    if (IS_SUAP_PAGE && api) {
      detectedSuapPaletteTheme = detectSuapPaletteTheme();
    }

    const targets = [overlayEl, detailOverlayEl].filter(Boolean);
    let effective = getEffectiveTheme();
    if (IS_SUAP_PAGE && api?.applyToCommandPalette) {
      effective = api.applyToCommandPalette(targets, detectedSuapPaletteTheme, { overrideMode: currentPaletteTheme });
    } else {
      targets.forEach((el) => {
        el.dataset.theme = effective;
        delete el.dataset.suapTheme;
      });
    }

    const isDarkVisual = effective === 'dark' || effective === 'high-contrast';
    const iconHtml = isDarkVisual ? ICONS.sun : ICONS.moon;
    let titleText = isDarkVisual ? 'Alternar para modo claro' : 'Alternar para modo escuro';
    if (IS_SUAP_PAGE) {
      if (currentPaletteTheme === 'auto' && detectedSuapPaletteTheme?.detected) {
        titleText = `Seguindo tema do SUAP (${detectedSuapPaletteTheme.label}) · Clique para alternar`;
      } else if (currentPaletteTheme !== 'auto') {
        titleText = `${currentPaletteTheme === 'dark' ? 'Modo escuro' : 'Modo claro'} manual · Clique para alternar`;
      }
    }

    const mainBtn = overlayEl?.querySelector('#suape-cp-theme-toggle');
    if (mainBtn) {
      setElementHtml(mainBtn, iconHtml);
      mainBtn.title = titleText;
      mainBtn.setAttribute('aria-label', titleText);
    }
    const detailBtn = detailOverlayEl?.querySelector('#suape-cp-detail-theme-toggle');
    if (detailBtn) {
      setElementHtml(detailBtn, iconHtml);
      detailBtn.title = titleText;
      detailBtn.setAttribute('aria-label', titleText);
    }
  }

  function togglePaletteTheme() {
    if (IS_SUAP_PAGE && getSuapPaletteThemeApi()) {
      const currentEffective = getEffectiveTheme();
      const detectedMode = detectedSuapPaletteTheme?.detected ? detectedSuapPaletteTheme.mode : 'light';
      const detectedIsDark = detectedMode === 'dark' || detectedMode === 'high-contrast';
      if (currentPaletteTheme === 'auto') {
        applyPaletteTheme(detectedIsDark ? 'light' : 'dark', { persist: true });
        return;
      }
      if ((detectedIsDark && currentPaletteTheme === 'light') || (!detectedIsDark && currentPaletteTheme === 'dark')) {
        applyPaletteTheme(currentEffective === 'dark' ? 'light' : 'dark', { persist: true });
        return;
      }
      applyPaletteTheme('auto', { persist: true });
      return;
    }
    const current = getEffectiveTheme();
    const next = current === 'dark' ? 'light' : 'dark';
    applyPaletteTheme(next, { persist: true });
  }

  if (IS_SUAP_PAGE && getSuapPaletteThemeApi()?.watchSuapTheme) {
    suapPaletteThemeWatcherDispose = getSuapPaletteThemeApi().watchSuapTheme((nextTheme) => {
      detectedSuapPaletteTheme = nextTheme;
      if (currentPaletteTheme === 'auto') {
        applyPaletteTheme('auto', { persist: false });
      }
    });
    window.addEventListener('pagehide', () => {
      suapPaletteThemeWatcherDispose?.();
      suapPaletteThemeWatcherDispose = null;
    });
  }

  // Create Palette DOM (Exact match with SIAGES UI)
  function createPaletteDOM() {
    if (overlayEl && overlayEl.isConnected && inputEl && listEl && detailOverlayEl?.isConnected) return;
    if (overlayEl && !overlayEl.isConnected) overlayEl = null;
    if (detailOverlayEl && !detailOverlayEl.isConnected) detailOverlayEl = null;

    const mountTarget = document.body || document.documentElement;
    if (!mountTarget) return;

    const nextOverlayEl = document.createElement('div');
    const nextDetailOverlayEl = document.createElement('div');
    try {
      nextOverlayEl.id = 'suape-cp-overlay';
      setElementHtml(nextOverlayEl, `
        <div id="suape-cp-dialog">
          <div class="suape-cp-header">
            <div class="suape-cp-search-box">
              <div class="suape-cp-search-icon-box">
                ${ICONS.search}
              </div>
              <div class="suape-cp-input-wrap">
                <div class="suape-cp-input-highlight" aria-hidden="true"></div>
                <input type="text" class="suape-cp-input" placeholder="Digite um comando, NE, contrato, fornecedor ou módulo..." autocomplete="off" spellcheck="false" autofocus />
              </div>
              <button type="button" class="suape-cp-theme-btn" id="suape-cp-save-search" title="Salvar esta busca (Ctrl + S)" aria-label="Salvar esta busca" aria-pressed="false" disabled></button>
              <button type="button" class="suape-cp-theme-btn" id="suape-cp-expand-toggle" title="Ampliar (Shift + Enter)" aria-label="Ampliar a busca" aria-pressed="false"></button>
              <button type="button" class="suape-cp-theme-btn" id="suape-cp-theme-toggle" title="Alternar tema claro/escuro" aria-label="Alternar tema claro/escuro"></button>
              <span class="suape-cp-kbd">ESC</span>
            </div>
            <div class="suape-cp-chips">
              <button type="button" class="suape-cp-chip suape-cp-chip-active" data-scope="all">
                Todos
                <span class="suape-cp-chip-count" id="suape-cp-count-all" style="display:none;">0</span>
              </button>
              <button type="button" class="suape-cp-chip" data-scope="empenhos">
                ${ICONS.receipt}
                Empenhos
                <span class="suape-cp-chip-count count-emerald" id="suape-cp-count-empenhos" style="display:none;">0</span>
              </button>
              <button type="button" class="suape-cp-chip" data-scope="contratos">
                ${ICONS.fileStack}
                Contratos
                <span class="suape-cp-chip-count count-blue" id="suape-cp-count-contratos" style="display:none;">0</span>
              </button>
              <button type="button" class="suape-cp-chip" data-scope="screens">
                ${ICONS.layoutDashboard}
                Módulos
              </button>
              <button type="button" class="suape-cp-chip" data-scope="actions">
                ${ICONS.sparkles}
                Ações Rápidas
              </button>
              <button type="button" class="suape-cp-chip suape-cp-chip-processo" data-scope="processo" id="suape-cp-chip-processo" style="display:none;">
                ${ICONS.folder}
                Processo
                <span class="suape-cp-chip-count count-teal" id="suape-cp-count-processo" style="display:none;">0</span>
              </button>
            </div>
          </div>
          <div class="suape-cp-main">
            <div class="suape-cp-list"></div>
            <aside class="suape-cp-preview" aria-live="polite">
              <div class="suape-cp-preview-header">
                <h3 class="suape-cp-preview-title">Detalhes</h3>
              </div>
              <div class="suape-cp-preview-body"></div>
            </aside>
          </div>
          <div class="suape-cp-footer">
            <div class="suape-cp-footer-left">
              <span><kbd class="suape-cp-key">↑</kbd> <kbd class="suape-cp-key">↓</kbd> Navegar</span>
              <span><kbd class="suape-cp-key">↵</kbd> Selecionar</span>
              <span><kbd class="suape-cp-key">Shift</kbd> <kbd class="suape-cp-key">↵</kbd> <span class="suape-cp-expand-label">Ampliar</span></span>
            </div>
            <div class="suape-cp-footer-right">
              <span>Sistema Gerencial</span>
              <span class="suape-cp-footer-dot">•</span>
              <kbd class="suape-cp-key suape-cp-key-accent">Ctrl + K</kbd>
            </div>
          </div>
        </div>
      `);

      mountTarget.appendChild(nextOverlayEl);

      const nextDialogEl = nextOverlayEl.querySelector('#suape-cp-dialog');
      const nextInputEl = nextOverlayEl.querySelector('.suape-cp-input');
      const nextListEl = nextOverlayEl.querySelector('.suape-cp-list');
      if (!nextDialogEl || !nextInputEl || !nextListEl) {
        throw new Error('Falha ao montar estrutura da paleta.');
      }

      // Scope chip events
      nextOverlayEl.querySelectorAll('.suape-cp-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          nextOverlayEl.querySelectorAll('.suape-cp-chip').forEach((c) => c.classList.remove('suape-cp-chip-active'));
          chip.classList.add('suape-cp-chip-active');
          activeScope = chip.dataset.scope || 'all';
          nextInputEl.focus();
          if (IS_SIAFI_PAGE && ['empenhos', 'contratos'].includes(activeScope)) loadData(false);
          renderResults();
        });
      });

      nextOverlayEl.querySelector('#suape-cp-save-search')?.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSavedCurrentSearch();
        nextInputEl.focus();
      });

      nextOverlayEl.querySelector('#suape-cp-expand-toggle')?.addEventListener('click', (e) => {
        e.stopPropagation();
        setPaletteExpanded(!paletteExpanded);
        nextInputEl.focus();
      });

      // Theme toggle events
      nextOverlayEl.querySelector('#suape-cp-theme-toggle')?.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePaletteTheme();
        nextInputEl.focus();
      });

      // Input events
      nextInputEl.addEventListener('input', () => {
        selectedIndex = 0;
        if (IS_SIAFI_PAGE && !(['print','printup','prints','solrecfin'].some(command=>command.startsWith(nextInputEl.value.trim().toLowerCase())) || /^prints\s/i.test(nextInputEl.value.trim()))) loadData(false);
        renderResults();
        updateSaveSearchButton();
        scheduleRememberLastSearch();
      });

      nextInputEl.addEventListener('keydown', handleKeyNavigation);
      // Mantém o destaque do comando alinhado quando o texto rola dentro do campo.
      ['scroll', 'keyup', 'select', 'click'].forEach((eventName) => {
        nextInputEl.addEventListener(eventName, syncCommandHighlightScroll);
      });

      // Overlay click to close
      nextOverlayEl.addEventListener('click', (e) => {
        if (e.target === nextOverlayEl) closePalette();
      });

      // Create Details Modal DOM
      nextDetailOverlayEl.id = 'suape-cp-detail-overlay';
      setElementHtml(nextDetailOverlayEl, `
        <div id="suape-cp-detail-dialog">
          <div class="suape-cp-detail-header">
            <div class="suape-cp-detail-title-group">
              <h3 class="suape-cp-detail-title">Detalhes</h3>
            </div>
            <div class="suape-cp-detail-header-actions">
              <button type="button" class="suape-cp-theme-btn" id="suape-cp-detail-theme-toggle" title="Alternar tema claro/escuro" aria-label="Alternar tema claro/escuro"></button>
              <button type="button" class="suape-cp-detail-close" title="Fechar (Esc)">✕</button>
            </div>
          </div>
          <div class="suape-cp-detail-body"></div>
        </div>
      `);
      mountTarget.appendChild(nextDetailOverlayEl);

      const nextDetailDialogEl = nextDetailOverlayEl.querySelector('#suape-cp-detail-dialog');
      nextDetailOverlayEl.querySelector('.suape-cp-detail-close')?.addEventListener('click', closeDetailModal);
      nextDetailOverlayEl.querySelector('#suape-cp-detail-theme-toggle')?.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePaletteTheme();
      });
      nextDetailOverlayEl.addEventListener('click', (e) => {
        if (e.target === nextDetailOverlayEl) closeDetailModal();
      });

      overlayEl = nextOverlayEl;
      dialogEl = nextDialogEl;
      inputEl = nextInputEl;
      listEl = nextListEl;
      detailOverlayEl = nextDetailOverlayEl;
      detailDialogEl = nextDetailDialogEl;
      previewPaneEl = nextOverlayEl.querySelector('.suape-cp-preview');
      previewBodyEl = previewPaneEl?.querySelector('.suape-cp-preview-body') || null;
      previewTitleEl = previewPaneEl?.querySelector('.suape-cp-preview-title') || null;
      previewResultKey = '';

      applyPaletteTheme(currentPaletteTheme);
      applyPaletteExpanded();
    } catch (error) {
      nextOverlayEl.remove?.();
      nextDetailOverlayEl.remove?.();
      overlayEl = null;
      dialogEl = null;
      inputEl = null;
      listEl = null;
      detailOverlayEl = null;
      detailDialogEl = null;
      previewPaneEl = null;
      previewBodyEl = null;
      previewTitleEl = null;
      throw error;
    }
  }

  function updateProcessChip() {
    const procId = getCurrentProcessId();
    const chipProcesso = overlayEl?.querySelector('#suape-cp-chip-processo');
    if (chipProcesso) {
      chipProcesso.style.display = 'inline-flex';
      setElementHtml(chipProcesso, `
        ${ICONS.folder}
        ${procId ? `Processo #${procId}` : 'Processos'}
        <span class="suape-cp-chip-count count-teal" id="suape-cp-count-processo" style="display:none;">0</span>
      `);
    }
  }

  // Key navigation
  function handleKeyNavigation(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentResults.length > 0) {
        selectedIndex = (selectedIndex + 1) % currentResults.length;
        updateSelectedVisual();
        schedulePreview();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentResults.length > 0) {
        selectedIndex = (selectedIndex - 1 + currentResults.length) % currentResults.length;
        updateSelectedVisual();
        schedulePreview();
      }
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S' || e.code === 'KeyS')) {
      e.preventDefault();
      e.stopPropagation();
      toggleSavedCurrentSearch();
    } else if (e.key === 'Delete' && currentResults[selectedIndex]?.type === 'saved_search' && !(inputEl?.value || '').trim()) {
      e.preventDefault();
      removeSavedSearchResult(currentResults[selectedIndex]);
    } else if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setPaletteExpanded(!paletteExpanded);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (currentResults[selectedIndex]) {
        openResultDetail(currentResults[selectedIndex], e);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
    }
  }

  function updateSelectedVisual() {
    const items = listEl.querySelectorAll('.suape-cp-item');
    items.forEach((item, idx) => {
      if (idx === selectedIndex) {
        item.classList.add('suape-cp-item-selected');
        item.scrollIntoView({ block: 'nearest' });
      } else {
        item.classList.remove('suape-cp-item-selected');
      }
    });
  }

  function getSuapContractSearchUrl(query) {
    const urlParams = new URLSearchParams(IS_SUAP_PAGE ? window.location.search : '');
    const campi = urlParams.get('campi') || '3';
    const baseParams = new URLSearchParams();
    baseParams.set('campi', campi);
    if (query) {
      baseParams.set('q', query.trim());
    }
    baseParams.set('tab', 'tab_ativos');
    return new URL(`/admin/contratos/contrato/?${baseParams.toString()}`, SUAP_APP_URL).href;
  }

  function getSuapProcessSearchUrl(query) {
    if (!query) return new URL('/admin/processo_eletronico/processo/', SUAP_APP_URL).href;
    const baseParams = new URLSearchParams();
    baseParams.set('q', query.trim());
    return new URL(`/admin/processo_eletronico/processo/?${baseParams.toString()}`, SUAP_APP_URL).href;
  }

  function getSuapStudentUrl(query) {
    const q = (query || '').trim();
    if (/^\d+$/.test(q)) {
      return new URL(`/edu/aluno/${q}/`, SUAP_APP_URL).href;
    }
    return new URL(`/edu/alunos/?q=${encodeURIComponent(q)}`, SUAP_APP_URL).href;
  }

  function getSuapDocumentSearchUrl(query) {
    if (!query) return new URL('/admin/documento_eletronico/documentotexto/?opcao=1', SUAP_APP_URL).href;
    const baseParams = new URLSearchParams();
    baseParams.set('opcao', '1');
    baseParams.set('q', query.trim());
    return new URL(`/admin/documento_eletronico/documentotexto/?${baseParams.toString()}`, SUAP_APP_URL).href;
  }

  function parseExplicitProcessQuery(rawVal) {
    const text = String(rawVal || '').trim();
    if (!text) return null;

    // Pattern 1: <cmd> <id> or <cmd>:<id> or <cmd> #<id>
    const matchCmdFirst = text.match(/^([a-zA-Z]+)[:\s]+#?(\d{4,8})$/);
    // Pattern 2: <id> <cmd> or #<id> <cmd>
    const matchIdFirst = text.match(/^#?(\d{4,8})[:\s]+([a-zA-Z]+)$/);
    // Pattern 3: proc <id> / processo <id> / p <id>
    const matchProcId = text.match(/^(?:processos|processo|proc|p)[:\s]+#?(\d{4,8})$/i);
    // Pattern 4: just #<id> or bare <id> without leading zero (sequenciais de NE iniciam com 0)
    const matchJustId = text.match(/^(?:#(\d{4,8})|([1-9]\d{3,7}))$/);

    const PROCESS_SHORTCUTS = new Set([
      'upload', 'doc', 'upld', 'anexar',
      ...getUploadShortcuts().map((item) => item.shortcut),
      'enc', 'encaminhar', 'despacho', 'tramitar',
      ...getForwardShortcuts().map((item) => item.shortcut),
      'vis', 'docs', 'arvore', 'timeline',
      'cie', 'ciencia', 'notificar',
      // Atalhos de fluxos que rodam num processo ("upf 498930").
      ...listPaletteFlows().filter((item) => item.needsProcess).map((item) => String(item.trigger).toLowerCase()),
    ]);

    if (matchCmdFirst) {
      const cmd = matchCmdFirst[1].toLowerCase();
      const pid = matchCmdFirst[2];
      if (PROCESS_SHORTCUTS.has(cmd)) {
        return { processId: pid, actionCommand: cmd, isExplicitProcessId: true };
      }
    } else if (matchIdFirst) {
      const pid = matchIdFirst[1];
      const cmd = matchIdFirst[2].toLowerCase();
      if (PROCESS_SHORTCUTS.has(cmd)) {
        return { processId: pid, actionCommand: cmd, isExplicitProcessId: true };
      }
    } else if (matchProcId) {
      return { processId: matchProcId[1], actionCommand: '', isExplicitProcessId: true };
    } else if (matchJustId) {
      return { processId: matchJustId[1] || matchJustId[2], actionCommand: '', isExplicitProcessId: true };
    }

    return null;
  }

  // Search filter matching SIAGES logic
  function getFilteredResults() {
    const rawVal = applyCommandShortcuts((inputEl?.value || '').trim());
    let query = rawVal;
    let scope = activeScope;
    const currentProcId = getCurrentProcessId();
    const rawExplicitProcess = parseExplicitProcessQuery(rawVal);
    const isBareNumericProcess = Boolean(rawExplicitProcess && !rawExplicitProcess.actionCommand && /^\d+$/.test(rawVal));
    const explicitProcess = (isBareNumericProcess && ['empenhos', 'contratos', 'screens', 'actions'].includes(activeScope))
      ? null
      : rawExplicitProcess;
    const targetProcId = explicitProcess ? explicitProcess.processId : currentProcId;

    // Detect prefix
    let isExplicitContractSearch = false;
    let isExplicitProcessSearch = false;
    let isExplicitStudentSearch = false;
    let isExplicitDocumentSearch = false;
    let isExplicitCondhSearch = false;
    let explicitPortalDocCommand = null;
    let isExplicitComprarSearch = false;
    let explicitDataCommand = null;
    const dataCommandMatch = explicitProcess ? null : findDataCommand(rawVal);

    if (explicitProcess) {
      if (!isBareNumericProcess) {
        scope = 'processo';
      }
      if (!explicitProcess.actionCommand && !isBareNumericProcess) {
        isExplicitProcessSearch = true;
      }
    } else if (query.toLowerCase().startsWith('ne ') || query.toLowerCase().startsWith('empenho ') || query.toLowerCase().startsWith('ne:') || query.toLowerCase().startsWith('empenho:')) {
      query = rawVal.replace(/^(ne|empenho)[:\s]+/i, '').trim();
      scope = 'empenhos';
    } else if (dataCommandMatch) {
      query = dataCommandMatch.query;
      scope = dataCommandMatch.id;
      explicitDataCommand = dataCommandMatch.id;
    } else if (/^comprar(?:[:\s]|$)/i.test(query)) {
      query = rawVal.replace(/^comprar(?:[:\s]+)?/i, '').trim();
      scope = 'comprar';
      isExplicitComprarSearch = true;
    } else if (findPortalDocCommand(query)) {
      explicitPortalDocCommand = findPortalDocCommand(query);
      query = rawVal.replace(/^(conns|conob)(?:[:\s]+)?/i, '').trim();
      scope = 'portal_doc';
    } else if (/^condh(?:[:\s]|$)/i.test(query)) {
      query = rawVal.replace(/^condh(?:[:\s]+)?/i, '').trim();
      scope = 'condh';
      isExplicitCondhSearch = true;
    } else if (
      query.toLowerCase().startsWith('contrato ') || query.toLowerCase().startsWith('contratos ') ||
      query.toLowerCase().startsWith('contrato:') || query.toLowerCase().startsWith('contratos:') ||
      query.toLowerCase().startsWith('con ') || query.toLowerCase().startsWith('con:') ||
      query.toLowerCase().startsWith('c ') || query.toLowerCase().startsWith('c:')
    ) {
      query = rawVal.replace(/^(contratos|contrato|con|c)[:\s]+/i, '').trim();
      scope = 'contratos';
      isExplicitContractSearch = true;
    } else if (
      query.toLowerCase().startsWith('processos ') || query.toLowerCase().startsWith('processo ') ||
      query.toLowerCase().startsWith('processos:') || query.toLowerCase().startsWith('processo:') ||
      query.toLowerCase().startsWith('proc ') || query.toLowerCase().startsWith('proc:') ||
      query.toLowerCase().startsWith('p ') || query.toLowerCase().startsWith('p:')
    ) {
      query = rawVal.replace(/^(processos|processo|proc|p)[:\s]+/i, '').trim();
      scope = 'processo';
      isExplicitProcessSearch = true;
    } else if (
      query.toLowerCase().startsWith('alunos ') || query.toLowerCase().startsWith('aluno ') ||
      query.toLowerCase().startsWith('alunos:') || query.toLowerCase().startsWith('aluno:') ||
      query.toLowerCase().startsWith('alu ') || query.toLowerCase().startsWith('alu:') ||
      query.toLowerCase().startsWith('matricula ') || query.toLowerCase().startsWith('matricula:') ||
      query.toLowerCase().startsWith('mat ') || query.toLowerCase().startsWith('mat:') ||
      query.toLowerCase().startsWith('a ') || query.toLowerCase().startsWith('a:')
    ) {
      query = rawVal.replace(/^(alunos|aluno|matricula|alu|mat|a)[:\s]+/i, '').trim();
      isExplicitStudentSearch = true;
    } else if (
      query.toLowerCase().startsWith('documentos ') || query.toLowerCase().startsWith('documento ') ||
      query.toLowerCase().startsWith('documentos:') || query.toLowerCase().startsWith('documento:') ||
      query.toLowerCase().startsWith('docto ') || query.toLowerCase().startsWith('docto:') ||
      query.toLowerCase().startsWith('doc ') || query.toLowerCase().startsWith('doc:') ||
      query.toLowerCase().startsWith('d ') || query.toLowerCase().startsWith('d:')
    ) {
      query = rawVal.replace(/^(documentos|documento|docto|doc|d)[:\s]+/i, '').trim();
      isExplicitDocumentSearch = true;
    } else if (query.toLowerCase().startsWith('tela ') || query.toLowerCase().startsWith('modulo ') || query.toLowerCase().startsWith('tela:') || query.toLowerCase().startsWith('modulo:')) {
      query = rawVal.replace(/^(tela|modulo)[:\s]+/i, '').trim();
      scope = 'screens';
    }

    // Auto-detect format patterns
    if (!isExplicitCondhSearch && !explicitPortalDocCommand && (/^\d{5}\.\d{6}\.\d{4}-\d{2}$/.test(query) || /^230\d{2}\./.test(query))) {
      isExplicitProcessSearch = true;
    } else if (!isExplicitCondhSearch && !explicitPortalDocCommand && (/^20\d{10,14}$/.test(query) || /^\d{13,15}$/.test(query))) {
      isExplicitStudentSearch = true;
    }

    let matchingProcessActions = [];
    if (explicitProcess) {
      const allProcActions = getProcessActions(explicitProcess.processId);
      if (explicitProcess.actionCommand) {
        const cmd = explicitProcess.actionCommand;
        matchingProcessActions = allProcActions
          .map((act) => ({ act, score: scoreProcessAction(act, cmd) }))
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((item) => item.act);
        const exactMatches = matchingProcessActions.filter((act) =>
          act.shortcuts.some((s) => s.toLowerCase() === cmd || s.toLowerCase().startsWith(cmd))
        );
        if (exactMatches.length > 0) {
          matchingProcessActions = exactMatches;
        }
      } else {
        matchingProcessActions = allProcActions;
      }
    } else if (currentProcId && (scope === 'all' || scope === 'processo' || scope === 'actions')) {
      const allProcActions = getProcessActions(currentProcId);
      matchingProcessActions = allProcActions
        .map((act) => ({ act, score: scoreProcessAction(act, query) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((item) => item.act);
    } else if (!targetProcId && (scope === 'all' || scope === 'actions' || scope === 'processo')) {
      const q = query.trim().toLowerCase();
      const shortcutGuides = [
        ...getUploadShortcuts().map((item) => ({
          shortcut: item.shortcut,
          title: uploadShortcutTitle(item),
          example: `${item.shortcut} 498930`,
          desc: `Digite "${item.shortcut} <id_processo>" para abrir o upload com ${item.tipoDocumento} preenchido`,
          icon: 'upload',
        })),
        { shortcut: 'upload', title: 'Fazer Upload de Documento', example: 'upload 498930', desc: 'Digite "upload <id_processo>" para abrir o upload com o upload padrão' },
        { shortcut: 'enc', title: 'Encaminhar Processo', example: 'enc 498930', desc: 'Digite "enc <id_processo>" para tramitar com despacho' },
        ...getForwardShortcuts().map((item) => {
          const semDespacho = Boolean(item.semDespacho);
          const destino = item.setor?.text;
          return {
            shortcut: item.shortcut,
            title: forwardShortcutTitle(item),
            example: `${item.shortcut} 498930`,
            desc: semDespacho
              ? (destino
                ? `Digite "${item.shortcut} <id_processo>" para tramitar sem despacho para ${destino}`
                : `Digite "${item.shortcut} <id_processo>" para tramitar direto sem despacho`)
              : `Digite "${item.shortcut} <id_processo>" para tramitar a ${destino || 'o setor configurado'} com o formulário preenchido`,
            icon: semDespacho ? 'fastForward' : 'send',
          };
        }),
        { shortcut: 'vis', title: 'Visualizar Árvore de Documentos', example: 'vis 498930', desc: 'Digite "vis <id_processo>" para ver a timeline e documentos' },
        { shortcut: 'cie', title: 'Solicitar Ciência', example: 'cie 498930', desc: 'Digite "cie <id_processo>" para notificar interessados' },
      ];
      const matchedGuide = shortcutGuides.find((g) => g.shortcut === q);
      if (matchedGuide) {
        matchingProcessActions.push({
          id: `proc-guide-${matchedGuide.shortcut}`,
          title: `${matchedGuide.title} (digite: ${matchedGuide.example})`,
          subtitle: matchedGuide.desc,
          shortcuts: [matchedGuide.shortcut],
          url: `/processo_eletronico/caixa_processos/`,
          icon: matchedGuide.icon || (matchedGuide.shortcut === 'upload' ? 'upload' : (matchedGuide.shortcut.startsWith('enc') ? 'send' : 'folder')),
          color: '#0A7F70',
          badge: matchedGuide.shortcut,
        });
      }
    }

    let suapProcessSearchAction = null;
    if (explicitProcess && !explicitProcess.actionCommand) {
      const processUrl = getSuapProcessSearchUrl(explicitProcess.processId);
      suapProcessSearchAction = {
        id: 'suap-search-processo',
        title: `Buscar "${explicitProcess.processId}" no SUAP Processos`,
        subtitle: `Abrir consulta oficial de processos eletrônicos (${processUrl})`,
        url: processUrl,
        icon: 'search',
        color: '#0d9488',
        badge: 'suap',
      };
    } else if (!explicitProcess && query && (scope === 'all' || scope === 'processo' || isExplicitProcessSearch)) {
      const processUrl = getSuapProcessSearchUrl(query);
      suapProcessSearchAction = {
        id: 'suap-search-processo',
        title: `Buscar "${query}" no SUAP Processos`,
        subtitle: `Abrir consulta oficial de processos eletrônicos (${processUrl})`,
        url: processUrl,
        icon: 'search',
        color: '#0d9488',
        badge: 'suap',
      };
    }

    let suapStudentAction = null;
    if (query && (scope === 'all' || isExplicitStudentSearch)) {
      const studentUrl = getSuapStudentUrl(query);
      const isMatricula = /^\d+$/.test(query.trim());
      suapStudentAction = {
        id: 'suap-search-aluno',
        title: isMatricula ? `Abrir Aluno #${query}` : `Buscar Aluno "${query}" no SUAP`,
        subtitle: `Acessar registro acadêmico no SUAP (${studentUrl})`,
        url: studentUrl,
        icon: 'graduationCap',
        color: '#6366f1',
        badge: 'suap',
      };
    }

    let suapDocumentSearchAction = null;
    if (query && (scope === 'all' || isExplicitDocumentSearch)) {
      const docUrl = getSuapDocumentSearchUrl(query);
      suapDocumentSearchAction = {
        id: 'suap-search-documento',
        title: `Buscar "${query}" no SUAP Documentos`,
        subtitle: `Abrir consulta oficial de documentos eletrônicos (${docUrl})`,
        url: docUrl,
        icon: 'fileText',
        color: '#8b5cf6',
        badge: 'suap',
      };
    }

    let matchingEmpenhos = [];
    if ((scope === 'all' || scope === 'empenhos') && empenhosCache) {
      const withSaldo = empenhosCache.filter((emp) => calculateEmpenhoSaldo(emp) > 0);
      if (!query && scope === 'empenhos') {
        matchingEmpenhos = withSaldo.slice(0, 15);
      } else if (query) {
        matchingEmpenhos = withSaldo
          .map((emp) => ({ emp, score: scoreEmpenho(emp, query) }))
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((item) => item.emp)
          .slice(0, 10);
      }
    }

    let matchingContratos = [];
    if ((scope === 'all' || scope === 'contratos') && contratosCache) {
      if (!query && scope === 'contratos') {
        matchingContratos = contratosCache.slice(0, 15);
      } else if (query) {
        matchingContratos = contratosCache
          .map((cont) => ({ cont, score: scoreContrato(cont, query) }))
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((item) => item.cont)
          .slice(0, 8);
      }
    }

    let suapContractSearchAction = null;
    if (query && (scope === 'all' || scope === 'contratos')) {
      const contractUrl = getSuapContractSearchUrl(query);
      suapContractSearchAction = {
        id: 'suap-search-contratos',
        title: `Buscar "${query}" no SUAP Contratos`,
        subtitle: `Abrir consulta oficial de contratos ativos (${contractUrl})`,
        url: contractUrl,
        icon: 'search',
        color: '#2563eb',
        badge: 'suap',
      };
    }

    // Grouped screens
    let groupedScreens = [];
    if (scope === 'all' || scope === 'screens') {
      const qLower = query.toLowerCase();
      groupedScreens = appScreenGroups
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((group) => {
          const screens = appScreens
            .filter((s) => s.groupId === group.id)
            .filter((s) => {
              if (!qLower) return true;
              return s.name.toLowerCase().includes(qLower) || group.name.toLowerCase().includes(qLower);
            })
            .sort((a, b) => a.sortOrder - b.sortOrder);
          return { ...group, screens };
        })
        .filter((g) => g.screens.length > 0);
    }

    // Actions
    let matchingActions = [];
    if (scope === 'all' || scope === 'actions') {
      const qLower = query.toLowerCase();
      // Ação de outro site (SIAFI/SUAP) some da busca comum, mas aparece com o aviso quando o texto é o
      // próprio atalho; o atalho exato vem antes das ações que só citam a palavra.
      matchingActions = systemActions.flatMap((act) => {
        const shortcut = SYSTEM_ACTION_SHORTCUTS[act.id] || '';
        // prints aceita a faixa depois do atalho ("prints 261 268").
        const exact = Boolean(qLower && (shortcut === qLower || (SYSTEM_ACTION_ALIASES[act.id] || []).includes(qLower)
          || (act.acceptsArgs && shortcut && qLower.startsWith(`${shortcut} `))));
        const unavailableReason = act.suapOnly && !IS_SUAP_PAGE
          ? 'Disponível só nas páginas do SUAP.'
          : act.siafiPageOnly && !globalThis.SiagesSiafiBatch?.available()
            ? 'Disponível no SIAFI, na lista de documentos hábeis.'
          : act.siafiOnly && !globalThis.SiagesSiafiEvidence?.available()
            ? 'Disponível no SIAFI, com um documento hábil aberto.'
            : '';
        if (unavailableReason) return exact ? [{ ...act, shortcut, exact, subtitle: unavailableReason, unavailableReason }] : [];
        if (!qLower || exact || act.title.toLowerCase().includes(qLower) || act.keywords.toLowerCase().includes(qLower) || act.subtitle.toLowerCase().includes(qLower)) {
          return [{ ...act, shortcut, exact }];
        }
        return [];
      });
      matchingActions.sort((left, right) => Number(Boolean(right.exact)) - Number(Boolean(left.exact)));
      // Atalhos de documento entram na frente quando o texto é o próprio atalho.
      const documentActions = [...getFlowActions(), ...getDocumentActions()].filter((act) => !qLower
        || act.title.toLowerCase().includes(qLower) || act.keywords.toLowerCase().includes(qLower));
      const exactDocument = documentActions.filter((act) => act.shortcut === qLower);
      matchingActions = [...exactDocument, ...documentActions.filter((act) => act.shortcut !== qLower), ...matchingActions];
    }

    return {
      matchingProcessActions,
      suapProcessSearchAction,
      isExplicitProcessSearch,
      isExplicitProcessId: !!explicitProcess,
      explicitProcessId: explicitProcess ? explicitProcess.processId : null,
      targetProcId,
      suapStudentAction,
      isExplicitStudentSearch,
      suapDocumentSearchAction,
      isExplicitDocumentSearch,
      isExplicitCondhSearch,
      explicitPortalDocCommand,
      isExplicitComprarSearch,
      explicitDataCommand,
      matchingEmpenhos,
      matchingContratos,
      suapContractSearchAction,
      isExplicitContractSearch,
      groupedScreens,
      matchingActions,
      query,
      currentProcId,
    };
  }

  function renderCondhMessage(title, description, showSpinner = false) {
    currentResults = [];
    setElementHtml(listEl, `
      <div class="suape-cp-empty">
        ${showSpinner ? '<div class="suape-cp-spinner"></div>' : `<div class="suape-cp-empty-icon">${ICONS.search}</div>`}
        <p class="suape-cp-empty-title">${escapeHtml(title)}</p>
        <p class="suape-cp-empty-desc">${escapeHtml(description)}</p>
      </div>
    `);
  }

  function renderCondhResults(queryText) {
    const query = parseCondhQuery(queryText);
    if (!query) {
      renderCondhMessage(
        'Buscar RP/NP',
        'Digite o nome do favorecido, um CPF/CNPJ (com ou sem pontuação, inteiro ou em parte) ou o número de uma RP/NP, como 2026NP000085.',
      );
      return;
    }

    ensureCondhSearch(query);
    const state = condhSearchState;
    const allCount = overlayEl?.querySelector('#suape-cp-count-all');
    const empenhosCount = overlayEl?.querySelector('#suape-cp-count-empenhos');
    const contratosCount = overlayEl?.querySelector('#suape-cp-count-contratos');
    const processosCount = overlayEl?.querySelector('#suape-cp-count-processo');
    if (allCount) {
      allCount.textContent = state.status === 'success' ? String(state.total) : '0';
      allCount.style.display = state.status === 'success' && state.total > 0 ? 'inline-flex' : 'none';
    }
    [empenhosCount, contratosCount, processosCount].forEach((count) => {
      if (count) {
        count.textContent = '0';
        count.style.display = 'none';
      }
    });
    if (state.status === 'loading') {
      renderCondhMessage('Consultando documentos hábeis...', `Busca por ${query.label}.`, true);
      return;
    }
    if (state.status === 'error') {
      renderCondhMessage('Não foi possível fazer a consulta', state.error || 'Verifique sua sessão e tente novamente.');
      return;
    }
    if (state.status !== 'success' || state.data.length === 0) {
      renderCondhMessage('Nenhuma RP ou NP encontrada', `Não há documentos correspondentes a ${query.label}.`);
      return;
    }

    currentResults = state.data.map((documento) => ({ type: 'condh_document', data: documento }));
    const totalPages = Math.max(1, Math.ceil(state.total / 20));
    let html = `
      <div class="suape-cp-group-header">
        <span class="suape-cp-group-title" style="color: #0d9488;">RP/NP • ${escapeHtml(query.label)}</span>
        <span class="suape-cp-group-count">${state.total} documento(s)</span>
      </div>
    `;

    state.data.forEach((documento, index) => {
      const id = getCondhDisplayNumber(documento.id);
      const tipo = id.match(/(NP|RP)/i)?.[1]?.toUpperCase() || 'RP/NP';
      const status = documento.estado || 'Situação não informada';
      const isSelected = index === selectedIndex;
      const amount = documento.valor_original ?? documento.valor_pago ?? 0;
      html += `
        <div class="suape-cp-item ${isSelected ? 'suape-cp-item-selected' : ''}" data-index="${index}">
          <div class="suape-cp-item-icon" style="color: #0d9488; background: #0d948815;">${ICONS.fileText}</div>
          <div class="suape-cp-item-body">
            <div class="suape-cp-item-title-row">
              <span class="suape-cp-item-title-text">${escapeHtml(id)}</span>
              <span class="suape-cp-badge badge-pago">${tipo}</span>
              <span class="suape-cp-badge">${escapeHtml(status)}</span>
            </div>
            <p class="suape-cp-item-subtitle">
              <span class="suape-cp-subtitle-main">${highlightMatch(documento.favorecido_nome || 'Favorecido não informado', String(queryText || '').trim())}</span>
              ${documento.favorecido_documento ? `<span class="suape-cp-subtitle-extra">(${highlightMatch(formatCondhDocument(searchDigits(documento.favorecido_documento)), String(queryText || '').trim())})</span>` : ''}
              <span class="suape-cp-subtitle-extra">• Emissão: ${formatDate(documento.data_emissao)}</span>
              ${documento.empenho_numero ? `<span class="suape-cp-subtitle-extra">• NE: <span class="suape-cp-code">${escapeHtml(documento.empenho_numero)}</span></span>` : ''}
            </p>
          </div>
          <div class="suape-cp-item-meta">
            <span class="suape-cp-item-meta-label">Valor</span>
            <span class="suape-cp-item-meta-value value-dark">${formatCurrency(amount)}</span>
          </div>
          <span class="suape-cp-item-action-hint">Detalhes ↵</span>
        </div>
      `;
    });

    html += `
      <div style="display:flex;align-items:center;justify-content:center;gap:12px;padding:12px 8px 4px;color:var(--suape-cp-text-muted,#64748b);font-size:12px;">
        <button type="button" class="suape-cp-condh-page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>Anterior</button>
        <span>Página ${state.page} de ${totalPages}</span>
        <button type="button" class="suape-cp-condh-page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>Próxima</button>
      </div>
    `;
    setElementHtml(listEl, html);

    listEl.querySelectorAll('.suape-cp-item').forEach((item) => {
      item.addEventListener('click', () => {
        const result = currentResults[Number(item.dataset.index)];
        if (result) openResultDetail(result);
      });
      item.addEventListener('mouseenter', () => {
        selectedIndex = Number(item.dataset.index);
        updateSelectedVisual();
      });
    });
    listEl.querySelectorAll('.suape-cp-condh-page-btn:not(:disabled)').forEach((button) => {
      button.addEventListener('click', () => {
        selectedIndex = 0;
        void loadCondhPage(query, Number(button.dataset.page));
      });
    });
  }

  function renderPortalDocResults(commandId, queryText) {
    const command = PORTAL_DOC_COMMANDS[commandId];
    const { tipo, color } = command;
    const query = parsePortalDocQuery(queryText, tipo);
    if (!query) {
      renderCondhMessage(
        command.titulo,
        `Digite o número da ${tipo} (como ${command.exemplo}) ou o final dele, o empenho, o processo, um CPF/CNPJ (inteiro ou em parte) ou o nome do favorecido.`,
      );
      return;
    }

    ensurePortalDocSearch(commandId, query);
    const state = portalDocSearchState;
    const allCount = overlayEl?.querySelector('#suape-cp-count-all');
    if (allCount) {
      allCount.textContent = state.status === 'success' ? String(state.total) : '0';
      allCount.style.display = state.status === 'success' && state.total > 0 ? 'inline-flex' : 'none';
    }
    ['#suape-cp-count-empenhos', '#suape-cp-count-contratos', '#suape-cp-count-processo'].forEach((selector) => {
      const count = overlayEl?.querySelector(selector);
      if (count) {
        count.textContent = '0';
        count.style.display = 'none';
      }
    });
    if (state.status === 'loading') {
      renderCondhMessage(`Consultando ${tipo} no Portal da Transparência...`, `Busca por ${query.label}.`, true);
      return;
    }
    if (state.status === 'error') {
      renderCondhMessage('Não foi possível fazer a consulta', state.error || 'Verifique sua sessão e tente novamente.');
      return;
    }
    if (state.status !== 'success' || state.data.length === 0) {
      renderCondhMessage(`Nenhuma ${tipo} encontrada`, `Não há ${tipo} correspondentes a ${query.label}. As ${tipo} vêm do Portal da Transparência, lidas por empenho.`);
      return;
    }

    currentResults = state.data.map((row) => ({ type: 'portal_document', data: row }));
    const totalPages = Math.max(1, Math.ceil(state.total / PORTAL_DOC_PAGE_SIZE));
    let html = `
      <div class="suape-cp-group-header">
        <span class="suape-cp-group-title" style="color: ${color};">${tipo} • ${escapeHtml(query.label)}${IFRN_CAMPUS_NAMES[cachedCampusUasg] ? ` • ${escapeHtml(IFRN_CAMPUS_NAMES[cachedCampusUasg])}` : ''}</span>
        <span class="suape-cp-group-count">${state.total} registro(s)</span>
      </div>
    `;

    state.data.forEach((row, index) => {
      const isSelected = index === selectedIndex;
      const dh = row.documento_habil_id ? getCondhDisplayNumber(row.documento_habil_id) : '';
      html += `
        <div class="suape-cp-item ${isSelected ? 'suape-cp-item-selected' : ''}" data-index="${index}">
          <div class="suape-cp-item-icon" style="color: ${color}; background: ${color}15;">${ICONS.fileText}</div>
          <div class="suape-cp-item-body">
            <div class="suape-cp-item-title-row">
              <span class="suape-cp-item-title-text">${escapeHtml(row.documento || tipo)}</span>
              <span class="suape-cp-badge badge-pago">${tipo}</span>
              <span class="suape-cp-badge">${dh ? `DH ${escapeHtml(dh)}` : (PORTAL_UGS_COM_DH.includes(String(row.ug)) ? 'Sem RP/NP ligada' : 'RP/NP fora do SIAGES')}</span>
            </div>
            <p class="suape-cp-item-subtitle">
              <span class="suape-cp-subtitle-main">${highlightMatch(row.favorecido_nome || 'Favorecido não informado', String(queryText || '').trim())}</span>
              ${row.favorecido_codigo ? `<span class="suape-cp-subtitle-extra">(${escapeHtml(row.favorecido_codigo)})</span>` : ''}
              <span class="suape-cp-subtitle-extra">• Emissão: ${formatDate(row.data_emissao)}</span>
              ${row.empenho_numero ? `<span class="suape-cp-subtitle-extra">• NE: <span class="suape-cp-code">${escapeHtml(row.empenho_numero)}</span></span>` : ''}
            </p>
          </div>
          <div class="suape-cp-item-meta">
            <span class="suape-cp-item-meta-label">Valor</span>
            <span class="suape-cp-item-meta-value value-dark">${formatCurrency(portalDocValue(row))}</span>
          </div>
          <span class="suape-cp-item-action-hint">Detalhes ↵</span>
        </div>
      `;
    });

    html += `
      <div style="display:flex;align-items:center;justify-content:center;gap:12px;padding:12px 8px 4px;color:var(--suape-cp-text-muted,#64748b);font-size:12px;">
        <button type="button" class="suape-cp-portal-doc-page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>Anterior</button>
        <span>Página ${state.page} de ${totalPages}</span>
        <button type="button" class="suape-cp-portal-doc-page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>Próxima</button>
      </div>
    `;
    setElementHtml(listEl, html);

    listEl.querySelectorAll('.suape-cp-item').forEach((item) => {
      item.addEventListener('click', () => {
        const result = currentResults[Number(item.dataset.index)];
        if (result) openResultDetail(result);
      });
      item.addEventListener('mouseenter', () => {
        selectedIndex = Number(item.dataset.index);
        updateSelectedVisual();
      });
    });
    listEl.querySelectorAll('.suape-cp-portal-doc-page-btn:not(:disabled)').forEach((button) => {
      button.addEventListener('click', () => {
        selectedIndex = 0;
        void loadPortalDocPage(commandId, query, Number(button.dataset.page));
      });
    });
  }

  function comprarItemHtml(index, { title, badges = [], subtitle = [], metaLabel, metaValue, hint, color }) {
    const isSelected = index === selectedIndex;
    return `
      <div class="suape-cp-item ${isSelected ? 'suape-cp-item-selected' : ''}" data-index="${index}">
        <div class="suape-cp-item-icon" style="color: ${color}; background: ${color}15;">${ICONS.receipt}</div>
        <div class="suape-cp-item-body">
          <div class="suape-cp-item-title-row">
            <span class="suape-cp-item-title-text suape-cp-comprar-title" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
            ${badges.map((badge) => `<span class="suape-cp-badge">${escapeHtml(badge)}</span>`).join('')}
          </div>
          <p class="suape-cp-item-subtitle">
            ${subtitle.map((part, i) => `<span class="${i === 0 ? 'suape-cp-subtitle-main' : 'suape-cp-subtitle-extra'}">${i === 0 ? '' : '• '}${escapeHtml(part)}</span>`).join('')}
          </p>
        </div>
        <div class="suape-cp-item-meta">
          <span class="suape-cp-item-meta-label">${escapeHtml(metaLabel)}</span>
          <span class="suape-cp-item-meta-value value-dark">${escapeHtml(metaValue)}</span>
        </div>
        <span class="suape-cp-item-action-hint">${escapeHtml(hint)}</span>
      </div>
    `;
  }

  function comprarMoreHtml(group, total, shown, color) {
    const hidden = Math.min(total, COMPRAR_GROUP_LIMIT) - shown;
    if (hidden <= 0) return '';
    const index = currentResults.push({ type: 'comprar_more', data: { group } }) - 1;
    return `
      <div class="suape-cp-item suape-cp-comprar-more ${index === selectedIndex ? 'suape-cp-item-selected' : ''}" data-index="${index}" data-comprar-more="${group}">
        <div class="suape-cp-item-body">
          <span class="suape-cp-item-title-text" style="--suape-cp-more-color: ${color};">Ver mais ${formatNumber(hidden)}</span>
        </div>
        <span class="suape-cp-item-action-hint">Expandir ↵</span>
      </div>
    `;
  }

  function comprarItemTitle(row) {
    const text = String(row.descricao_item || row.descricaoItem || '').replace(/^["\s]+|["\s]+$/g, '').replace(/\s+/g, ' ');
    return text || `Item ${row.numero_item || row.numeroItem || ''}`.trim();
  }

  function comprarGroupHeader(title, count, color) {
    return `
      <div class="suape-cp-group-header">
        <span class="suape-cp-group-title" style="color: ${color};">${escapeHtml(title)}</span>
        <span class="suape-cp-group-count">${escapeHtml(count)}</span>
      </div>
    `;
  }

  function comprarVigencia(row) {
    const dias = comprarNumber(row.dias_para_vencer);
    if (dias !== null && dias <= 90) return `Vence em ${dias} dia(s)`;
    return row.data_vigencia_final ? `Vigente até ${formatDate(row.data_vigencia_final)}` : 'Vigente';
  }

  function renderComprarResults(queryText) {
    const term = cleanComprarTerm(queryText);
    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    const campusName = IFRN_CAMPUS_NAMES[campusUasg] || campusUasg;
    ['#suape-cp-count-all', '#suape-cp-count-empenhos', '#suape-cp-count-contratos', '#suape-cp-count-processo'].forEach((selector) => {
      const count = overlayEl?.querySelector(selector);
      if (count) count.style.display = 'none';
    });
    if (term.length < COMPRAR_MIN_CHARS) {
      renderCondhMessage(
        'Comprar por ata de registro de preços',
        `Digite o item que quer comprar, como "comprar papel A4". Mostra primeiro as atas de ${campusName}, depois os pregões do campus sem ata, as atas de outras unidades do IFRN e, por último, as opções de carona.`,
      );
      return;
    }
    ensureComprarSearch(term);
    const state = comprarState;
    if (state.status === 'loading' || state.status === 'idle') {
      renderCondhMessage('Procurando atas...', `Itens com "${term}" nas atas vigentes.`, true);
      return;
    }
    if (state.status === 'error') {
      renderCondhMessage('Não foi possível consultar as atas', state.error || 'Verifique sua sessão e tente novamente.');
      return;
    }

    currentResults = [];
    let html = '';
    const proprias = visibleComprarItems('proprias', state.proprias);
    html += comprarGroupHeader(`1. Atas de ${campusName}`, `${state.proprias.length} item(ns)`, '#0d9488');
    if (!proprias.length) {
      html += `<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">${escapeHtml(campusName)} não é gerenciador nem participante de ata vigente com esse item.</p>`;
    }
    for (const row of proprias) {
      const index = currentResults.push({ type: 'comprar_ata', data: row }) - 1;
      const saldo = comprarNumber(row.saldo_empenho);
      const papel = String(row.tipo_unidade || '').toUpperCase() === 'GERENCIADORA' ? 'Gerenciadora' : 'Participante';
      html += comprarItemHtml(index, {
        title: comprarItemTitle(row),
        badges: [papel, `Ata ${row.numero_ata}`],
        subtitle: [row.fornecedor_nome || 'Fornecedor não informado', `Saldo ${saldo === null ? '—' : formatNumber(saldo)}`, comprarVigencia(row)],
        metaLabel: 'Unitário',
        metaValue: formatCurrency(row.valor_unitario || 0),
        hint: 'Detalhes ↵',
        color: '#0d9488',
      });
    }

    html += comprarMoreHtml('proprias', state.proprias.length, proprias.length, '#0d9488');

    const pregoesState = comprarPregoes.key === state.key ? comprarPregoes : { status: 'loading', itens: [], error: '' };
    const pregoes = visibleComprarItems('pregoes', pregoesState.itens);
    html += comprarGroupHeader(`2. Pregões de ${campusName} sem ata`, pregoesState.status === 'success' ? `${pregoesState.itens.length} item(ns)` : '', '#b45309');
    if (pregoesState.status === 'loading' || pregoesState.status === 'idle') {
      html += '<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">Procurando nos pregões do campus...</p>';
    } else if (pregoesState.status === 'error') {
      html += `<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">${escapeHtml(pregoesState.error)}</p>`;
    } else if (!pregoes.length) {
      html += `<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">Nenhum pregão de ${escapeHtml(campusName)} sem registro de preços com esse item.</p>`;
    }
    for (const item of pregoes) {
      const index = currentResults.push({ type: 'comprar_pregao', data: item }) - 1;
      const compra = item.licitacoes_pncp || {};
      html += comprarItemHtml(index, {
        title: comprarItemTitle({ descricao_item: item.descricao, numero_item: item.numero_item }),
        badges: [comprarPregaoNumero(compra), 'Sem ata'],
        subtitle: [
          item.situacao_item || compra.situacao_compra_nome || 'Situação não informada',
          compra.data_publicacao_pncp ? `Publicado em ${formatDate(compra.data_publicacao_pncp)}` : '',
          item.quantidade ? `Qtd. ${formatNumber(comprarNumber(item.quantidade) || 0)}` : '',
        ].filter(Boolean),
        metaLabel: 'Estimado',
        metaValue: formatCurrency(comprarNumber(item.valor_unitario_estimado) || 0),
        hint: 'Detalhes ↵',
        color: '#b45309',
      });
    }
    html += comprarMoreHtml('pregoes', pregoesState.itens.length, pregoes.length, '#b45309');

    const ifrn = visibleComprarItems('ifrn', state.ifrn);
    html += comprarGroupHeader('3. Outras unidades do IFRN', `${state.ifrn.length} item(ns)`, '#2563eb');
    if (!ifrn.length) {
      html += '<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">Nenhuma outra ata vigente do IFRN com esse item.</p>';
    }
    for (const row of ifrn) {
      const index = currentResults.push({ type: 'comprar_ata', data: row }) - 1;
      const participantes = Array.from(new Set(row.participantes)).filter(Boolean);
      const adesao = row.aceita_adesao === true ? 'Aceita adesão' : row.aceita_adesao === false ? 'Sem adesão' : '';
      html += comprarItemHtml(index, {
        title: comprarItemTitle(row),
        badges: [`Ata ${row.numero_ata}`, adesao].filter(Boolean),
        subtitle: [
          `Gerenciadora: ${IFRN_CAMPUS_NAMES[row.unidade_gerenciadora_codigo] || row.unidade_gerenciadora_nome || row.unidade_gerenciadora_codigo}`,
          participantes.length ? `Saldo ${formatNumber(row.saldoTotal)} em ${participantes.length} unidade(s)` : 'Saldo não sincronizado',
          comprarVigencia(row),
        ],
        metaLabel: 'Unitário',
        metaValue: formatCurrency(row.valor_unitario || 0),
        hint: 'Detalhes ↵',
        color: '#2563eb',
      });
    }

    html += comprarMoreHtml('ifrn', state.ifrn.length, ifrn.length, '#2563eb');

    const toggleIndex = currentResults.push({ type: 'comprar_carona_toggle', data: { term } }) - 1;
    const carona = comprarCarona;
    const caronaCount = comprarCaronaOpen && carona.status === 'success' ? `${carona.itens.length} opção(ões)` : '';
    html += `
      <div class="suape-cp-item ${toggleIndex === selectedIndex ? 'suape-cp-item-selected' : ''}" data-index="${toggleIndex}" data-comprar-toggle="1">
        <div class="suape-cp-item-icon" style="color: #9333ea; background: #9333ea15;">${ICONS.search}</div>
        <div class="suape-cp-item-body">
          <div class="suape-cp-item-title-row">
            <span class="suape-cp-item-title-text">4. Carona em atas de outros órgãos</span>
            ${caronaCount ? `<span class="suape-cp-badge">${escapeHtml(caronaCount)}</span>` : ''}
          </div>
          <p class="suape-cp-item-subtitle"><span class="suape-cp-subtitle-main">${comprarCaronaOpen ? 'Atas vigentes de outros órgãos, do menor preço para o maior.' : 'Consulta o Compras.gov pelos códigos dos itens encontrados.'}</span></p>
        </div>
        <span class="suape-cp-item-action-hint">${comprarCaronaOpen ? 'Recolher ↵' : 'Mostrar ↵'}</span>
      </div>
    `;
    if (comprarCaronaOpen) {
      if (carona.status === 'loading' || carona.status === 'idle') {
        html += '<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">Consultando atas de outros órgãos no Compras.gov...</p>';
      } else if (carona.status === 'error') {
        html += `<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">${escapeHtml(carona.error)}</p>`;
      } else if (!carona.itens.length) {
        html += `<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">${carona.codigos.length ? 'Nenhuma ata vigente de outro órgão com esses itens.' : 'Os itens encontrados não têm código CATMAT/CATSER para buscar carona. Tente "comprar" com o código do item.'}</p>`;
      }
      if (carona.status === 'success' && carona.parcial && carona.itens.length) {
        html += '<p class="suape-cp-empty-desc" style="padding: 4px 14px 10px;">O Compras.gov não devolveu tudo: pode haver outras atas.</p>';
      }
      const caronaItens = visibleComprarItems('carona', carona.itens);
      for (const item of caronaItens) {
        const index = currentResults.push({ type: 'comprar_carona', data: item }) - 1;
        html += comprarItemHtml(index, {
          title: comprarItemTitle(item),
          badges: [`Ata ${item.numeroAta}`, item.maximoAdesao ? `Adesão até ${formatNumber(item.maximoAdesao)}` : ''].filter(Boolean),
          subtitle: [
            item.unidadeGerenciadoraNome || item.unidadeGerenciadoraCodigo || 'Órgão não informado',
            item.fornecedorNome || 'Fornecedor não informado',
            item.dataVigenciaFinal ? `Vigente até ${formatDate(item.dataVigenciaFinal)}` : 'Vigente',
          ],
          metaLabel: 'Unitário',
          metaValue: formatCurrency(item.valorUnitario || 0),
          hint: 'Detalhes ↵',
          color: '#9333ea',
        });
      }
      html += comprarMoreHtml('carona', carona.itens.length, caronaItens.length, '#9333ea');
    }

    if (selectedIndex >= currentResults.length) selectedIndex = Math.max(0, currentResults.length - 1);
    setElementHtml(listEl, html);
    listEl.querySelectorAll('.suape-cp-item').forEach((element) => {
      element.addEventListener('click', () => {
        const result = currentResults[Number(element.dataset.index)];
        if (result) openResultDetail(result);
      });
      element.addEventListener('mouseenter', () => {
        selectedIndex = Number(element.dataset.index);
        updateSelectedVisual();
      });
    });
  }

  // Render Results (Exact visual mirror of SIAGES)
  // Destaque da palavra de comando no campo (ex.: "condh", "ne", "enc"), para separar comando de termo de busca.
  const PREFIX_COMMAND_WORDS = [
    'ne', 'empenho', 'condh', 'conns', 'conob', 'contrato', 'contratos', 'con', 'c',
    'processo', 'processos', 'proc', 'p', 'aluno', 'alunos', 'alu', 'matricula', 'mat', 'a',
    'documento', 'documentos', 'docto', 'doc', 'd', 'tela', 'modulo',
    'upload', 'upld', 'enc', 'encaminhar', 'tramitar',
    'vis', 'cie', 'ciencia', 'notificar',
  ];
  // Comandos que funcionam sozinhos: destacam assim que a palavra está completa.
  const STANDALONE_COMMAND_WORDS = ['credito', 'creditos', 'desc', 'descentralizacao', 'descentralizacoes', 'ativ', 'atividade', 'atividades', 'condh', 'conns', 'conob', 'print', 'printup', 'prints', 'solrecfin', 'dedcod', 'deducao', 'dob035', 'ddf055', 'sincronizar'];

  function getCommandKeywordSets() {
    const prefix = new Set(PREFIX_COMMAND_WORDS);
    const standalone = new Set(STANDALONE_COMMAND_WORDS);
    const commands = userPreferencesApi?.PALETTE_COMMANDS || [];
    for (const command of commands) {
      const custom = userPreferences?.commandShortcuts?.[command.id];
      const target = STANDALONE_COMMAND_WORDS.includes(command.shortcut) ? standalone : prefix;
      target.add(String(command.shortcut).toLowerCase());
      if (custom) target.add(String(custom).toLowerCase());
    }
    for (const item of [...getUploadShortcuts(), ...getForwardShortcuts(), ...getDocumentShortcuts()]) {
      if (item?.shortcut) prefix.add(String(item.shortcut).toLowerCase());
    }
    return { prefix, standalone };
  }

  function findCommandKeyword(value) {
    const match = String(value || '').match(/^(\s*)(#?\d{4,8}[:\s]+)?([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ0-9]*)(?=$|[:\s])/);
    if (!match) return null;
    const [, leading, idPrefix = '', word] = match;
    // "crédito" e "credito" valem igual.
    const lower = normalizeSearchText(word);
    const { prefix, standalone } = getCommandKeywordSets();
    const rest = String(value).slice(match[0].length);
    const isComplete = /^[:\s]/.test(rest);
    if (!(standalone.has(lower) || (isComplete && prefix.has(lower)))) return null;
    const start = leading.length + idPrefix.length;
    return { start, end: start + word.length };
  }

  function syncCommandHighlightScroll() {
    const highlightEl = inputEl?.parentElement?.querySelector?.('.suape-cp-input-highlight');
    if (highlightEl) highlightEl.scrollLeft = inputEl.scrollLeft;
  }

  function updateCommandHighlight() {
    const wrapEl = inputEl?.parentElement;
    const highlightEl = wrapEl?.querySelector?.('.suape-cp-input-highlight');
    if (!highlightEl) return;
    const value = inputEl.value || '';
    const keyword = findCommandKeyword(value);
    wrapEl.classList.toggle('suape-cp-has-command', Boolean(keyword));
    highlightEl.textContent = '';
    if (!keyword) return;
    const mark = document.createElement('mark');
    mark.className = 'suape-cp-command-word';
    mark.textContent = value.slice(keyword.start, keyword.end);
    highlightEl.append(
      document.createTextNode(value.slice(0, keyword.start)),
      mark,
      document.createTextNode(value.slice(keyword.end)),
    );
    syncCommandHighlightScroll();
  }

  function renderResults() {
    renderResultsList();
    schedulePreview();
  }

  function renderResultsList() {
    if (commandPaletteDisposed || !listEl) return;
    updateCommandHighlight();

    const {
      matchingProcessActions,
      suapProcessSearchAction,
      isExplicitProcessSearch,
      isExplicitProcessId,
      explicitProcessId,
      targetProcId,
      suapStudentAction,
      isExplicitStudentSearch,
      suapDocumentSearchAction,
      isExplicitDocumentSearch,
      isExplicitCondhSearch,
      explicitPortalDocCommand,
      isExplicitComprarSearch,
      explicitDataCommand,
      matchingEmpenhos,
      matchingContratos,
      suapContractSearchAction,
      isExplicitContractSearch,
      groupedScreens,
      matchingActions,
      query,
      currentProcId,
    } = getFilteredResults();

    const hasHighPriorityShortcut = (query && matchingProcessActions.some((p) => {
      const q = query.trim().toLowerCase();
      return p.shortcuts.some((s) => s.toLowerCase() === q || s.toLowerCase().startsWith(q)) || p.title.toLowerCase().startsWith(q);
    })) || (isExplicitProcessId && matchingProcessActions.length > 0 && matchingEmpenhos.length === 0);

    if (isExplicitCondhSearch) {
      renderCondhResults(query);
      return;
    }

    if (explicitPortalDocCommand) {
      renderPortalDocResults(explicitPortalDocCommand, query);
      return;
    }

    if (isExplicitComprarSearch) {
      renderComprarResults(query);
      return;
    }

    if (explicitDataCommand) {
      renderDataCommandResults(explicitDataCommand, query);
      return;
    }

    // Comandos (processo, ações, telas e buscas no SUAP) não dependem dos dados do SIAGES: aparecem já.
    // O aviso de carregamento fica só quando nada além de empenhos e contratos pode responder.
    const hasCommandResults = matchingProcessActions.length > 0 || matchingActions.length > 0
      || groupedScreens.some((group) => group.screens.length > 0)
      || Boolean((isExplicitStudentSearch && suapStudentAction) || (isExplicitDocumentSearch && suapDocumentSearchAction)
        || (isExplicitProcessSearch && suapProcessSearchAction) || (isExplicitContractSearch && suapContractSearchAction));
    if (isFetching && !empenhosCache && !contratosCache && !hasCommandResults) {
      setElementHtml(listEl, `
        <div class="suape-cp-empty">
          <div class="suape-cp-spinner"></div>
          <p class="suape-cp-empty-title">Carregando dados...</p>
          <p class="suape-cp-empty-desc">Sincronizando dados com o SIAGES.</p>
        </div>
      `);
      currentResults = [];
      return;
    }

    currentResults = [];
    if (isExplicitStudentSearch && suapStudentAction) {
      currentResults.push({ type: 'suap_student_search', data: suapStudentAction });
    }
    if (isExplicitDocumentSearch && suapDocumentSearchAction) {
      currentResults.push({ type: 'suap_document_search', data: suapDocumentSearchAction });
    }
    if (isExplicitProcessSearch && suapProcessSearchAction && !isExplicitProcessId) {
      currentResults.push({ type: 'suap_process_search', data: suapProcessSearchAction });
    }
    if (hasHighPriorityShortcut) {
      matchingProcessActions.forEach((p) => currentResults.push({ type: 'process_action', data: p, processId: targetProcId }));
    }
    if (isExplicitProcessId && suapProcessSearchAction && hasHighPriorityShortcut) {
      currentResults.push({ type: 'suap_process_search', data: suapProcessSearchAction });
    }
    matchingEmpenhos.forEach((e) => currentResults.push({ type: 'empenho', data: e }));

    // Contratos
    if (isExplicitContractSearch && suapContractSearchAction) {
      currentResults.push({ type: 'suap_contract_search', data: suapContractSearchAction });
    }
    matchingContratos.forEach((c) => currentResults.push({ type: 'contrato', data: c }));
    if (!isExplicitContractSearch && suapContractSearchAction && (matchingContratos.length > 0 || activeScope === 'contratos')) {
      currentResults.push({ type: 'suap_contract_search', data: suapContractSearchAction });
    }

    groupedScreens.forEach((g) => {
      g.screens.forEach((s) => currentResults.push({ type: 'screen', data: s, group: g }));
    });
    matchingActions.forEach((a) => currentResults.push({ type: 'action', data: a }));

    if (!hasHighPriorityShortcut && matchingProcessActions && matchingProcessActions.length > 0) {
      matchingProcessActions.forEach((p) => currentResults.push({ type: 'process_action', data: p, processId: targetProcId }));
    }
    if (!isExplicitProcessSearch && (!isExplicitProcessId || !hasHighPriorityShortcut) && suapProcessSearchAction && ((matchingProcessActions && matchingProcessActions.length > 0) || activeScope === 'processo')) {
      currentResults.push({ type: 'suap_process_search', data: suapProcessSearchAction });
    }

    if (!isExplicitStudentSearch && suapStudentAction && (activeScope === 'all' || activeScope === 'actions')) {
      currentResults.push({ type: 'suap_student_search', data: suapStudentAction });
    }
    if (!isExplicitDocumentSearch && suapDocumentSearchAction && (activeScope === 'all' || activeScope === 'actions')) {
      currentResults.push({ type: 'suap_document_search', data: suapDocumentSearchAction });
    }

    // Buscas salvas e a última busca aparecem no topo enquanto o campo está vazio.
    const savedSearchResults = !String(query || '').trim() ? getSavedSearchResults() : [];
    if (savedSearchResults.length > 0) currentResults.unshift(...savedSearchResults);

    // Update counts on scope chips
    const countAllEl = overlayEl?.querySelector('#suape-cp-count-all');
    const countProcEl = overlayEl?.querySelector('#suape-cp-count-processo');
    const countEmpEl = overlayEl?.querySelector('#suape-cp-count-empenhos');
    const countContEl = overlayEl?.querySelector('#suape-cp-count-contratos');

    if (countAllEl) {
      countAllEl.textContent = currentResults.length;
      countAllEl.style.display = query && currentResults.length > 0 ? 'inline-flex' : 'none';
    }
    if (countProcEl) {
      const showProcSearch = suapProcessSearchAction && (isExplicitProcessSearch || activeScope === 'processo' || (matchingProcessActions && matchingProcessActions.length > 0));
      const procTotal = (matchingProcessActions ? matchingProcessActions.length : 0) + (showProcSearch ? 1 : 0);
      countProcEl.textContent = procTotal;
      countProcEl.style.display = procTotal > 0 ? 'inline-flex' : 'none';
    }
    if (countEmpEl) {
      countEmpEl.textContent = matchingEmpenhos.length;
      countEmpEl.style.display = matchingEmpenhos.length > 0 ? 'inline-flex' : 'none';
    }
    if (countContEl) {
      const contTotal = matchingContratos.length + (suapContractSearchAction ? 1 : 0);
      countContEl.textContent = contTotal;
      countContEl.style.display = contTotal > 0 ? 'inline-flex' : 'none';
    }

    if (currentResults.length === 0) {
      setElementHtml(listEl, `
        <div class="suape-cp-empty">
          <div class="suape-cp-empty-icon">
            ${ICONS.search}
          </div>
          <p class="suape-cp-empty-title">Nenhum resultado encontrado</p>
          <p class="suape-cp-empty-desc">Não encontramos correspondências para "<strong>${escapeHtml(query)}</strong>". Tente matrícula do aluno (ex: "alu 2009..."), documento (ex: "doc texto"), processo ou contrato.</p>
        </div>
      `);
      return;
    }

    let html = '';
    let globalIndex = 0;

    if (savedSearchResults.length > 0) {
      html += savedSearchesBlockHtml(savedSearchResults, selectedIndex);
      globalIndex += savedSearchResults.length;
    }

    function renderStudentBlock() {
      if (!suapStudentAction) return '';
      let block = '';
      if (html.length > 0) {
        block += `<div class="suape-cp-divider"></div>`;
      }
      block += `
        <div class="suape-cp-group-header">
          <span class="suape-cp-group-title" style="color: #6366f1;">
            ${ICONS.graduationCap}
            Aluno / Ensino
          </span>
        </div>
      `;
      const isSel = globalIndex === selectedIndex;
      block += `
        <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected' : ''}" data-index="${globalIndex}">
          <div class="suape-cp-item-icon" style="color: #6366f1; background: #6366f115;">
            ${ICONS.graduationCap}
          </div>
          <div class="suape-cp-item-body">
            <div class="suape-cp-item-title-row">
              <span class="suape-cp-item-title-text">${highlightMatch(suapStudentAction.title, query)}</span>
              <span class="suape-cp-badge badge-pago">SUAP Oficial</span>
            </div>
            <p class="suape-cp-item-subtitle">
              <span class="suape-cp-subtitle-main">${escapeHtml(suapStudentAction.subtitle)}</span>
            </p>
          </div>
          <span class="suape-cp-item-action-hint">Acessar ↵</span>
        </div>
      `;
      globalIndex++;
      return block;
    }

    function renderDocumentBlock() {
      if (!suapDocumentSearchAction) return '';
      let block = '';
      if (html.length > 0) {
        block += `<div class="suape-cp-divider"></div>`;
      }
      block += `
        <div class="suape-cp-group-header">
          <span class="suape-cp-group-title" style="color: #8b5cf6;">
            ${ICONS.fileText}
            Documentos Eletrônicos
          </span>
        </div>
      `;
      const isSel = globalIndex === selectedIndex;
      block += `
        <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected' : ''}" data-index="${globalIndex}">
          <div class="suape-cp-item-icon" style="color: #8b5cf6; background: #8b5cf615;">
            ${ICONS.fileText}
          </div>
          <div class="suape-cp-item-body">
            <div class="suape-cp-item-title-row">
              <span class="suape-cp-item-title-text">${highlightMatch(suapDocumentSearchAction.title, query)}</span>
              <span class="suape-cp-badge badge-pago">SUAP Oficial</span>
            </div>
            <p class="suape-cp-item-subtitle">
              <span class="suape-cp-subtitle-main">${escapeHtml(suapDocumentSearchAction.subtitle)}</span>
            </p>
          </div>
          <span class="suape-cp-item-action-hint">Pesquisar ↵</span>
        </div>
      `;
      globalIndex++;
      return block;
    }

    function renderProcessActionsBlock() {
      const showProcSearch = suapProcessSearchAction && (isExplicitProcessSearch || activeScope === 'processo' || (matchingProcessActions && matchingProcessActions.length > 0));
      const totalCount = (matchingProcessActions ? matchingProcessActions.length : 0) + (showProcSearch ? 1 : 0);
      if (totalCount === 0) return '';

      let block = '';
      if (html.length > 0) {
        block += `<div class="suape-cp-divider"></div>`;
      }
      block += `
        <div class="suape-cp-group-header">
          <span class="suape-cp-group-title process-group">
            ${ICONS.folder}
            ${targetProcId ? `Ações do Processo #${escapeHtml(targetProcId)}` : (currentProcId ? `Ações do Processo #${escapeHtml(currentProcId)}` : 'Processos Eletrônicos')}
          </span>
          <span class="suape-cp-group-count">${totalCount} resultado(s)</span>
        </div>
      `;

      if (!isExplicitProcessId && isExplicitProcessSearch && suapProcessSearchAction) {
        const isSel = globalIndex === selectedIndex;
        block += `
          <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected' : ''}" data-index="${globalIndex}">
            <div class="suape-cp-item-icon" style="color: #0d9488; background: #0d948815;">
              ${ICONS.search}
            </div>
            <div class="suape-cp-item-body">
              <div class="suape-cp-item-title-row">
                <span class="suape-cp-item-title-text">${highlightMatch(suapProcessSearchAction.title, query)}</span>
                <span class="suape-cp-badge badge-pago">SUAP Oficial</span>
              </div>
              <p class="suape-cp-item-subtitle">
                <span class="suape-cp-subtitle-main">${escapeHtml(suapProcessSearchAction.subtitle)}</span>
              </p>
            </div>
            <span class="suape-cp-item-action-hint">Pesquisar ↵</span>
          </div>
        `;
        globalIndex++;
      }

      if (matchingProcessActions) {
        matchingProcessActions.forEach((act) => {
          const isSel = globalIndex === selectedIndex;
          const actIconSvg = ICONS[act.icon] || ICONS.folder;

          block += `
            <div class="suape-cp-item suape-cp-process-item ${isSel ? 'suape-cp-item-selected' : ''}" data-index="${globalIndex}">
              <div class="suape-cp-item-icon" style="color: ${act.color}; background: ${act.color}15;">
                ${actIconSvg}
              </div>
              <div class="suape-cp-item-body">
                <div class="suape-cp-item-title-row">
                  <span class="suape-cp-item-title-text">${highlightMatch(act.title, query)}</span>
                  ${act.badge ? `<kbd class="suape-cp-kbd suape-cp-kbd-shortcut">${escapeHtml(act.badge)}</kbd>` : ''}
                </div>
                <p class="suape-cp-item-subtitle">
                  <span class="suape-cp-subtitle-main">${highlightMatch(act.subtitle, query)}</span>
                </p>
              </div>
              <div class="suape-cp-item-meta">
                <span class="suape-cp-item-meta-label">Atalho</span>
                <span class="suape-cp-item-meta-value"><kbd class="suape-cp-kbd">${escapeHtml(act.shortcuts[0])}</kbd></span>
              </div>
              <span class="suape-cp-item-action-hint">Abrir ↵</span>
            </div>
          `;
          globalIndex++;
        });
      }

      if ((!isExplicitProcessSearch || isExplicitProcessId) && showProcSearch) {
        const isSel = globalIndex === selectedIndex;
        block += `
          <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected' : ''}" data-index="${globalIndex}">
            <div class="suape-cp-item-icon" style="color: #0d9488; background: #0d948815;">
              ${ICONS.search}
            </div>
            <div class="suape-cp-item-body">
              <div class="suape-cp-item-title-row">
                <span class="suape-cp-item-title-text">${highlightMatch(suapProcessSearchAction.title, query)}</span>
                <span class="suape-cp-badge badge-pago">SUAP Oficial</span>
              </div>
              <p class="suape-cp-item-subtitle">
                <span class="suape-cp-subtitle-main">${escapeHtml(suapProcessSearchAction.subtitle)}</span>
              </p>
            </div>
            <span class="suape-cp-item-action-hint">Pesquisar ↵</span>
          </div>
        `;
        globalIndex++;
      }

      return block;
    }

    // Se houver busca explícita de aluno ou documento, exibe no topo
    if (isExplicitStudentSearch) {
      html += renderStudentBlock();
    }
    if (isExplicitDocumentSearch) {
      html += renderDocumentBlock();
    }

    // Se houver atalho digitado de alta prioridade ou busca explícita de processo, exibe primeiro
    if (isExplicitProcessSearch || hasHighPriorityShortcut) {
      html += renderProcessActionsBlock();
    }

    // 1. EMPENHOS ENCONTRADOS (Quando pesquisando)
    if (matchingEmpenhos.length > 0) {
      if (html.length > 0) {
        html += `<div class="suape-cp-divider"></div>`;
      }

      html += `
        <div class="suape-cp-group-header">
          <span class="suape-cp-group-title empenho-group">
            ${ICONS.receipt}
            Empenhos Encontrados
          </span>
          <span class="suape-cp-group-count">${matchingEmpenhos.length} resultado(s)</span>
        </div>
      `;

      matchingEmpenhos.forEach((emp) => {
        const saldo = calculateEmpenhoSaldo(emp);
        const isSel = globalIndex === selectedIndex;

        html += `
          <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected' : ''}" data-index="${globalIndex}">
            <div class="suape-cp-item-icon empenho-icon">
              ${ICONS.receipt}
            </div>
            <div class="suape-cp-item-body">
              <div class="suape-cp-item-title-row">
                <span class="suape-cp-item-title">${highlightMatch(emp.numero, query)}</span>
                ${emp.tipo === 'rap' ? '<span class="suape-cp-badge badge-rap">RAP</span>' : ''}
              </div>
              <p class="suape-cp-item-subtitle">
                <span class="suape-cp-subtitle-main">${highlightMatch(emp.favorecido_nome || 'Favorecido não informado', query)}</span>
                ${emp.favorecido_documento ? `<span class="suape-cp-subtitle-extra">(${highlightMatch(formatCondhDocument(searchDigits(emp.favorecido_documento)), query)})</span>` : ''}
                ${emp.plano_interno ? `<span class="suape-cp-subtitle-extra">• PI: <span class="suape-cp-code">${highlightMatch(emp.plano_interno, query)}</span></span>` : ''}
              </p>
            </div>
            <div class="suape-cp-item-meta">
              <span class="suape-cp-item-meta-label">Saldo Disponível</span>
              <span class="suape-cp-item-meta-value value-saldo">${formatCurrency(saldo)}</span>
            </div>
            <span class="suape-cp-item-action-hint">Abrir ↵</span>
          </div>
        `;
        globalIndex++;
      });
    }

    // 2. CONTRATOS ATIVOS (Quando pesquisando)
    const showSuapSearch = suapContractSearchAction && (matchingContratos.length > 0 || activeScope === 'contratos' || isExplicitContractSearch);
    if (matchingContratos.length > 0 || showSuapSearch) {
      if (html.length > 0) {
        html += `<div class="suape-cp-divider"></div>`;
      }

      html += `
        <div class="suape-cp-group-header">
          <span class="suape-cp-group-title contrato-group">
            ${ICONS.fileStack}
            Contratos
          </span>
          <span class="suape-cp-group-count">${matchingContratos.length + (showSuapSearch ? 1 : 0)} resultado(s)</span>
        </div>
      `;

      if (isExplicitContractSearch && suapContractSearchAction) {
        const isSel = globalIndex === selectedIndex;
        html += `
          <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected item-selected-blue' : ''}" data-index="${globalIndex}">
            <div class="suape-cp-item-icon contrato-icon">
              ${ICONS.search}
            </div>
            <div class="suape-cp-item-body">
              <div class="suape-cp-item-title-row">
                <span class="suape-cp-item-title-text">${highlightMatch(suapContractSearchAction.title, query)}</span>
                <span class="suape-cp-badge badge-pago">SUAP Oficial</span>
              </div>
              <p class="suape-cp-item-subtitle">
                <span class="suape-cp-subtitle-main">${escapeHtml(suapContractSearchAction.subtitle)}</span>
              </p>
            </div>
            <span class="suape-cp-item-action-hint hint-blue">Pesquisar ↵</span>
          </div>
        `;
        globalIndex++;
      }

      matchingContratos.forEach((cont) => {
        const isSel = globalIndex === selectedIndex;
        const hasVigencia = Boolean(cont.vigenciaInicio || cont.vigenciaFim);
        let deadlineBadge = '<span class="suape-cp-badge badge-pago">Ativo</span>';
        if (cont.vigenciaFim) {
          const endStr = String(cont.vigenciaFim).slice(0, 10);
          const endDate = new Date(`${endStr}T00:00:00`);
          const nowDate = new Date();
          nowDate.setHours(0, 0, 0, 0);
          const diffDays = Math.round((endDate.getTime() - nowDate.getTime()) / 86400000);
          if (Number.isFinite(diffDays)) {
            const label = diffDays < 0 ? `Vencido há ${Math.abs(diffDays)}d` : diffDays === 0 ? 'Vence hoje' : `${diffDays}d restantes`;
            const badgeCls = diffDays <= 90 ? 'badge-rap' : 'badge-pago';
            deadlineBadge = `<span class="suape-cp-badge ${badgeCls}">${escapeHtml(label)}</span>`;
          }
        }
        html += `
          <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected item-selected-blue' : ''}" data-index="${globalIndex}">
            <div class="suape-cp-item-icon contrato-icon">
              ${ICONS.fileStack}
            </div>
            <div class="suape-cp-item-body">
              <div class="suape-cp-item-title-row">
                <span class="suape-cp-item-title-text">Contrato ${highlightMatch(cont.numero, query)}</span>
                ${deadlineBadge}
              </div>
              <p class="suape-cp-item-subtitle">
                <span class="suape-cp-subtitle-main">${highlightMatch(cont.fornecedorNome || 'Fornecedor não informado', query)}</span>
                ${cont.fornecedorDocumento ? `<span class="suape-cp-subtitle-extra">(${highlightMatch(cont.fornecedorDocumento, query)})</span>` : ''}
                ${cont.objeto ? `<span class="suape-cp-subtitle-extra">• ${highlightMatch(cont.objeto, query)}</span>` : ''}
              </p>
              ${hasVigencia || cont.processo ? `
                <p class="suape-cp-item-subtitle" style="margin-top:2px;font-size:11px;opacity:0.85;">
                  ${hasVigencia ? `<span>Vigência: ${formatDate(cont.vigenciaInicio)} a ${formatDate(cont.vigenciaFim)}</span>` : ''}
                  ${cont.processo ? `<span class="suape-cp-subtitle-extra">${hasVigencia ? '• ' : ''}Proc. <span class="suape-cp-code">${escapeHtml(cont.processo)}</span></span>` : ''}
                </p>
              ` : ''}
            </div>
            <div class="suape-cp-item-meta">
              <span class="suape-cp-item-meta-label">Valor Global</span>
              <span class="suape-cp-item-meta-value value-dark">${formatCurrency(cont.valor)}</span>
            </div>
            <span class="suape-cp-item-action-hint hint-blue">Ver ↵</span>
          </div>
        `;
        globalIndex++;
      });

      if (!isExplicitContractSearch && showSuapSearch) {
        const isSel = globalIndex === selectedIndex;
        html += `
          <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected item-selected-blue' : ''}" data-index="${globalIndex}">
            <div class="suape-cp-item-icon contrato-icon">
              ${ICONS.search}
            </div>
            <div class="suape-cp-item-body">
              <div class="suape-cp-item-title-row">
                <span class="suape-cp-item-title-text">${highlightMatch(suapContractSearchAction.title, query)}</span>
                <span class="suape-cp-badge badge-pago">SUAP Oficial</span>
              </div>
              <p class="suape-cp-item-subtitle">
                <span class="suape-cp-subtitle-main">${escapeHtml(suapContractSearchAction.subtitle)}</span>
              </p>
            </div>
            <span class="suape-cp-item-action-hint hint-blue">Pesquisar ↵</span>
          </div>
        `;
        globalIndex++;
      }
    }

    // 3. MÓDULOS AGRUPADOS (ORÇAMENTÁRIO, FINANCEIRO, etc.)
    if (groupedScreens.length > 0) {
      groupedScreens.forEach((group) => {
        if (html.length > 0) {
          html += `<div class="suape-cp-divider"></div>`;
        }

        const groupIconSvg = ICONS[group.icon] || ICONS.fileText;

        html += `
          <div class="suape-cp-group-header">
            <span class="suape-cp-group-title">
              ${groupIconSvg}
              ${group.name}
            </span>
          </div>
        `;

        group.screens.forEach((screen) => {
          const isSel = globalIndex === selectedIndex;
          const screenIconSvg = ICONS[screen.icon] || groupIconSvg;

          html += `
            <div class="suape-cp-item suape-cp-screen-item ${isSel ? 'suape-cp-item-selected' : ''}" data-index="${globalIndex}">
              <div class="suape-cp-item-icon screen-icon">
                ${screenIconSvg}
              </div>
              <div class="suape-cp-item-body">
                <span class="suape-cp-screen-title">${highlightMatch(screen.name, query)}</span>
                <span class="suape-cp-group-tag">(${group.name})</span>
              </div>
              <span class="suape-cp-item-action-hint">Navegar ↵</span>
            </div>
          `;
          globalIndex++;
        });
      });
    }

    // 4. AÇÕES RÁPIDAS
    if (matchingActions.length > 0) {
      if (html.length > 0) {
        html += `<div class="suape-cp-divider"></div>`;
      }

      html += `
        <div class="suape-cp-group-header">
          <span class="suape-cp-group-title action-group">
            ${ICONS.sparkles}
            Ações Rápidas
          </span>
        </div>
      `;

      matchingActions.forEach((act) => {
        const isSel = globalIndex === selectedIndex;
        const actIconSvg = ICONS[act.icon] || ICONS.sparkles;

        html += `
          <div class="suape-cp-item ${isSel ? 'suape-cp-item-selected' : ''}" data-index="${globalIndex}">
            <div class="suape-cp-item-icon" style="color: ${act.color}; background: ${act.color}15;">
              ${actIconSvg}
            </div>
            <div class="suape-cp-item-body">
              <span class="suape-cp-screen-title">${highlightMatch(act.title, query)}</span>
              <span class="suape-cp-action-sub">${act.subtitle}</span>
            </div>
            <span class="suape-cp-item-action-hint">↵</span>
          </div>
        `;
        globalIndex++;
      });
    }

    // 5. AÇÕES DO PROCESSO / PESQUISA DE PROCESSOS (quando não for prioridade de atalho/pesquisa explícita, aparece no final)
    if (!isExplicitProcessSearch && !hasHighPriorityShortcut) {
      html += renderProcessActionsBlock();
    }

    // 6. ALUNO / DOCUMENTOS (quando busca geral)
    if (!isExplicitStudentSearch && suapStudentAction && (activeScope === 'all' || activeScope === 'actions')) {
      html += renderStudentBlock();
    }
    if (!isExplicitDocumentSearch && suapDocumentSearchAction && (activeScope === 'all' || activeScope === 'actions')) {
      html += renderDocumentBlock();
    }

    // Dados do SIAGES ainda chegando: os comandos já aparecem e o aviso fica no fim da lista.
    if (isFetching && !empenhosCache && !contratosCache) {
      html += `
        <div class="suape-cp-empty suape-cp-loading-note">
          <div class="suape-cp-spinner"></div>
          <p class="suape-cp-empty-desc">Carregando dados do SIAGES (empenhos e contratos)...</p>
        </div>
      `;
    }

    setElementHtml(listEl, html);
    bindSavedSearchRemoveButtons();

    // Attach click and hover events
    listEl.querySelectorAll('.suape-cp-item').forEach((item) => {
      item.addEventListener('click', (e) => {
        const idx = Number(item.dataset.index);
        if (currentResults[idx]) openResultDetail(currentResults[idx], e);
      });
      item.addEventListener('mouseenter', () => {
        selectedIndex = Number(item.dataset.index);
        updateSelectedVisual();
      });
    });
  }

  // Open Results Detail or Navigate
  // Observabilidade de uso: só o tipo e o id do comando (nunca o texto digitado ou dados da página).
  function reportPaletteUsage(kind, result) {
    try {
      if (!globalThis.chrome?.runtime?.sendMessage) return;
      chrome.runtime.sendMessage({
        source: 'siages-usage-telemetry',
        type: 'track',
        kind,
        resultType: result ? String(result.type || '') : undefined,
        resultId: result && ['action', 'process_action', 'screen'].includes(result.type) ? String(result.data?.id || '') : undefined,
        name: kind === 'palette_open' ? 'ctrl_k' : undefined,
      }, () => { void chrome.runtime.lastError; });
    } catch (_) {
      // Extensão recarregada com a aba aberta: ignora.
    }
  }

  async function openResultDetail(result, e, flowOptions = {}) {
    if (result?.type === 'saved_search') {
      restoreSavedSearch(result.data);
      return;
    }
    const flowSteps = Number(flowOptions?.flowSteps || 0);
    reportPaletteUsage('palette_command', result);
    if (result?.data?.flowStart) {
      await startFlowFromPalette(result);
      return;
    }
    if (isInlinePreviewActive() && PREVIEW_RESULT_TYPES.has(result?.type)) {
      const index = currentResults.indexOf(result);
      if (index >= 0 && index !== selectedIndex) {
        selectedIndex = index;
        updateSelectedVisual();
      }
      clearTimeout(previewTimer);
      previewResultKey = previewKeyFor(result, index);
    }
    if (result.type === 'action' && result.data.unavailableReason) {
      closePalette();
      showProcessSyncNotice(`${result.data.title}: ${result.data.unavailableReason}`);
      return;
    }
    if (result.type === 'action' && result.data.id === 'action-siafi-ddf055') {
      if (!globalThis.SiagesDeducoesAssistidas) return;
      const sourceRef = resolveSourceRefForResult(result);
      const flowToken = buildFlowToken(sourceRef, { steps: flowSteps, flow: flowOptions?.flow || null });
      if (flowToken) {
        pendingSiafiChain = { sourceRef, mode: 'awaiting-deduction-fill', nextRef: flowToken.next, steps: flowToken.steps, flow: flowToken.flow || null };
        showFlowBanner(`${describeFlowName(flowToken.flow)}: após preencher e confirmar no SIAFI, abrirá ${describeFlowTarget(flowToken.next)}.`);
      }
      closePalette();
      globalThis.SiagesDeducoesAssistidas.open('DDF055');
      return;
    }
    if (result.type === 'action' && result.data.id === 'action-siafi-codigos-historicos') {
      closePalette();
      const cnpj = globalThis.prompt('Informe o CNPJ do fornecedor para consultar o histórico:');
      if (!cnpj) return;
      const digits = String(cnpj).replace(/\D/g, '');
      if (digits.length !== 14) { globalThis.alert('Informe um CNPJ com 14 dígitos.'); return; }
      try {
        const response = await fetch(chrome.runtime.getURL('siafi-inventario-deducoes.json'));
        if (!response.ok) throw new Error('Não foi possível carregar o inventário da extensão.');
        const inventory = await response.json();
        const supplier = (inventory.credores || []).find(item => String(item.credor || '').replace(/\D/g, '') === digits);
        if (!supplier) { globalThis.alert(`CNPJ ${digits}: sem ocorrência no inventário histórico.`); return; }
        const observed = [];
        const missing = [];
        const situations = new Set(['DDF050', 'DDF055', 'DOB001', 'DOB035', 'DGR001']);
        for (const np of supplier.nps || []) {
          for (const deduction of np.deducoes_observadas || []) {
            if (situations.has(deduction.situacao)) observed.push(`${deduction.situacao} | DARF ${deduction.codigo_receita || '—'} | Natureza ${deduction.natureza || '—'} | NP ${np.np}`);
          }
          for (const situation of np.situacoes_importadas || []) {
            if (situations.has(situation) && !(np.deducoes_observadas || []).some(item => item.situacao === situation)) missing.push(`${situation} | NP ${np.np} (sem detalhe de código)`);
          }
        }
        const unique = [...new Set([...observed, ...missing])];
        const contracts = (supplier.contratos_candidatos || []).map(item => item.numero).filter(Boolean);
        const message = [`${supplier.nomes?.[0] || digits}`, `CNPJ ${digits}`, contracts.length ? `Contratos candidatos: ${contracts.join(', ')}` : 'Sem contrato candidato no recorte.', '', ...(unique.length ? unique : ['Nenhuma situação das cinco mapeadas encontrada.']), '', 'Histórico para conferência; não determina incidência vigente.'].join('\n');
        globalThis.alert(message);
      } catch (error) { globalThis.alert(error?.message || 'Falha ao consultar o inventário histórico.'); }
      return;
    }
    if (result.type === 'action' && result.data.id === 'action-siafi-deducao') {
      if (!globalThis.SiagesDeducoesAssistidas) return;
      const sourceRef = resolveSourceRefForResult(result);
      const flowToken = buildFlowToken(sourceRef, { steps: flowSteps, flow: flowOptions?.flow || null });
      if (flowToken) {
        pendingSiafiChain = { sourceRef, mode: 'awaiting-deduction-fill', nextRef: flowToken.next, steps: flowToken.steps, flow: flowToken.flow || null };
        showFlowBanner(`${describeFlowName(flowToken.flow)}: após preencher e confirmar no SIAFI, abrirá ${describeFlowTarget(flowToken.next)}.`);
      }
      closePalette();
      globalThis.SiagesDeducoesAssistidas.open();
      return;
    }
    if (result.type === 'action' && ['action-siafi-print', 'action-siafi-printup'].includes(result.data.id)) {
      const collector = globalThis.SiagesSiafiEvidence;
      if (!collector?.available()) { renderResults(); return; }
      let isPrintUp = result.data.id === 'action-siafi-printup';
      if (isPrintUp) {
        // "printup" é o fluxo pronto Captura + Anexar a captura no SUAP; o SUAP segue dali.
        await flowsReady;
        rememberPrintupFlowCursor(flowsApi ? flowsApi.printupCursor(flowsState, userPreferences) : null, 1);
      } else {
        const flowToken = buildFlowToken('command:print', { steps: flowSteps, flow: flowOptions?.flow || null });
        if (flowToken?.next === 'command:anexarcaptura') {
          // Captura seguida de "Anexar a captura no SUAP": a própria captura abre o upload com o PDF.
          isPrintUp = true;
          rememberPrintupFlowCursor(flowToken.flow || null, flowToken.steps);
        } else if (flowToken) {
          pendingSiafiChain = { sourceRef: 'command:print', mode: 'after-capture', nextRef: flowToken.next, steps: flowToken.steps, flow: flowToken.flow || null };
          showFlowBanner(`${describeFlowName(flowToken.flow)}: após concluir a captura, executará ${describeFlowTarget(flowToken.next)}.`);
        }
      }
      closePalette();
      await collector.start({ upload: isPrintUp });
      if (!isPrintUp && pendingSiafiChain?.mode === 'after-capture') {
        pendingSiafiChain = null;
        hideFlowBanner();
      }
      return;
    }
    if (result.type === 'action' && result.data.id === 'action-siafi-prints') {
      const batch = globalThis.SiagesSiafiBatch;
      if (!batch?.available()) { renderResults(); return; }
      const typed = String(inputEl?.value || '');
      closePalette();
      batch.open(typed);
      return;
    }
    if (result.type === 'action' && result.data.id === 'action-solrecfin') {
      closePalette();
      await queueSolrecfinChange(writeSolrecfinStorage);
      openSolrecfinDetail();
      return;
    }
    if (result.type === 'action' && result.data.id === 'action-suap-sync-now') {
      closePalette();
      const notice = showProcessSyncNotice('Solicitando sincronização das caixas do SUAP...');
      try {
        chrome.runtime.sendMessage(
          { source: 'siages-extension-process-box-sync', type: 'sync-now' },
          (response) => {
            const runtimeError = chrome.runtime.lastError;
            if (runtimeError) {
              notice.textContent = 'Não foi possível acionar a sincronização. Recarregue a extensão e tente novamente.';
              notice.dataset.error = 'true';
              return;
            }
            notice.textContent = response?.ok
              ? (response.message || 'Sincronização solicitada. Acompanhe o andamento no popup da extensão.')
              : (response?.error || 'Não foi possível iniciar a sincronização.');
            if (!response?.ok) notice.dataset.error = 'true';
          },
        );
      } catch {
        notice.textContent = 'Não foi possível acionar a sincronização. Recarregue a extensão e tente novamente.';
        notice.dataset.error = 'true';
      }
      return;
    }
    if (
      result.type === 'process_action' ||
      result.type === 'suap_contract_search' ||
      result.type === 'suap_process_search' ||
      result.type === 'suap_student_search' ||
      result.type === 'suap_document_search'
    ) {
      if (result.type === 'process_action' && result.data?.uploadPayload) {
        persistUploadAutomation(result.data.uploadPayload);
      } else if (result.type === 'process_action' && (result.data?.id === 'proc-upload' || result.data?.url?.includes('/documento_upload/'))) {
        const uploadPid = result.data?.processId || result.processId || result.data?.url?.match(/\/documento_upload\/(\d+)\//)?.[1];
        if (uploadPid) {
          const uploadData = buildUploadAutomationData(uploadPid);
          persistUploadAutomation(uploadData.payload);
        }
      }
      let url = result.data.url;
      if (url.startsWith('/')) {
        url = `${SUAP_APP_URL}${url}`;
      }
      const openNewTab = Boolean(e && (e.ctrlKey || e.metaKey));
      if (result.type === 'process_action') {
        const pid = String(result.processId || result.data?.processId || result.data?.url?.match(/\/(\d+)\/?(?:#|$)/)?.[1] || getCurrentProcessId() || '');
        const token = buildFlowToken(resolveSourceRefForResult(result), { processId: pid, steps: flowSteps, flow: flowOptions?.flow || null });
        if (token) {
          url = appendFlowToUrl(url, token);
          stageSuapFlowLaunch(url, token, openNewTab);
        }
      }
      closePalette();
      navigateFlowUrl(url, openNewTab);
      return;
    }
    if (result.type === 'empenho') {
      openEmpenhoDetail(result.data);
    } else if (result.type === 'condh_document') {
      void openCondhDocumentDetail(result.data);
    } else if (result.type === 'portal_document') {
      void openPortalDocDetail(result.data);
    } else if (result.type === 'data_screen') {
      closePalette();
      window.open(`${SIAGES_APP_URL}${DATA_COMMANDS[result.data.id].screenPath}`, '_blank');
    } else if (result.type === 'data_row') {
      void openDataCommandDetail(result.data.id, result.data.row);
    } else if (result.type === 'data_more') {
      expandDataCommand(result.data.id, result.data.term);
    } else if (result.type === 'comprar_more') {
      expandComprarGroup(result.data.group);
    } else if (result.type === 'comprar_carona_toggle') {
      toggleComprarCarona(result.data.term);
    } else if (result.type === 'comprar_ata') {
      void openComprarAtaDetail(result.data);
    } else if (result.type === 'comprar_carona') {
      openComprarCaronaDetail(result.data);
    } else if (result.type === 'comprar_pregao') {
      void openComprarPregaoDetail(result.data);
    } else if (result.type === 'contrato') {
      openContratoDetail(result.data);
    } else if (result.type === 'action' && result.data.externalUrl) {
      // Atalho de documento: no SUAP abre na mesma aba; fora dele, em nova aba.
      const openNewTab = Boolean(!IS_SUAP_PAGE || (e && (e.ctrlKey || e.metaKey)));
      const token = buildFlowToken(resolveSourceRefForResult(result), { processId: getCurrentProcessId() || '', steps: flowSteps, flow: flowOptions?.flow || null });
      const docItem = result.data.documentShortcut
        ? getDocumentShortcuts().find((item) => item.shortcut === result.data.documentShortcut)
        : null;
      // Só espera o registro de processos quando o modelo tem {variáveis}; sem elas, abre na hora.
      const baseUrl = docItem && documentNeedsVariables(docItem)
        ? await buildDocumentCloneUrlWithVariables(docItem)
        : result.data.externalUrl;
      const targetUrl = token ? appendFlowToUrl(baseUrl, token) : baseUrl;
      if (token) stageSuapFlowLaunch(targetUrl, token, openNewTab);
      closePalette();
      navigateFlowUrl(targetUrl, openNewTab);
    } else if (result.type === 'screen' || result.type === 'action') {
      const url = `${SIAGES_APP_URL}${result.data.path}`;
      window.open(url, '_blank');
      closePalette();
    }
  }

  // ===== Buscas salvas =====
  // Ficam no chrome.storage.local, para valer em qualquer site onde a paleta abre.
  const SAVED_SEARCHES_STORAGE_KEY = 'siages-palette-saved-searches';
  const LAST_SEARCH_STORAGE_KEY = 'siages-palette-last-search';
  const SAVED_SEARCHES_LIMIT = 12;
  const LAST_SEARCH_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
  const SAVED_SEARCHES_HANDOFF = '\u0000buscas-salvas';
  let savedSearchesCache = [];
  let lastSearchCache = null;
  let savedSearchesLoaded = false;
  let rememberLastSearchTimer = null;

  function normalizeSavedQuery(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function savedSearchKey(entry) {
    return `${normalizeSavedQuery(entry?.query).toLowerCase()}|${entry?.scope || 'all'}`;
  }

  function sanitizeSavedEntry(entry) {
    const query = normalizeSavedQuery(entry?.query).slice(0, 200);
    if (!query) return null;
    const scope = typeof entry?.scope === 'string' && entry.scope ? entry.scope.slice(0, 30) : 'all';
    const at = Number(entry?.at || entry?.savedAt) || Date.now();
    return { query, scope, at };
  }

  function readPaletteStorage(keys) {
    return new Promise((resolve) => {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
          chrome.storage.local.get(keys, (result) => {
            void chrome.runtime?.lastError;
            resolve(result || {});
          });
          return;
        }
      } catch (_) {}
      const result = {};
      keys.forEach((key) => {
        try {
          const raw = localStorage.getItem(key);
          if (raw) result[key] = JSON.parse(raw);
        } catch (_) {}
      });
      resolve(result);
    });
  }

  function writePaletteStorage(values) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
        chrome.storage.local.set(values, () => { void chrome.runtime?.lastError; });
        return;
      }
    } catch (_) {}
    Object.entries(values).forEach(([key, value]) => {
      try {
        if (value === null || value === undefined) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(value));
      } catch (_) {}
    });
  }

  async function loadSavedSearches() {
    const before = JSON.stringify([savedSearchesCache, lastSearchCache]);
    const stored = await readPaletteStorage([SAVED_SEARCHES_STORAGE_KEY, LAST_SEARCH_STORAGE_KEY]);
    const list = Array.isArray(stored?.[SAVED_SEARCHES_STORAGE_KEY]) ? stored[SAVED_SEARCHES_STORAGE_KEY] : [];
    savedSearchesCache = list.map(sanitizeSavedEntry).filter(Boolean).slice(0, SAVED_SEARCHES_LIMIT);
    lastSearchCache = sanitizeSavedEntry(stored?.[LAST_SEARCH_STORAGE_KEY]);
    savedSearchesLoaded = true;
    updateSaveSearchButton();
    return before !== JSON.stringify([savedSearchesCache, lastSearchCache]);
  }

  function currentSearchEntry() {
    const query = normalizeSavedQuery(inputEl?.value);
    if (!query) return null;
    return { query, scope: activeScope || 'all', at: Date.now() };
  }

  function isCurrentSearchSaved() {
    const entry = currentSearchEntry();
    if (!entry) return false;
    const key = savedSearchKey(entry);
    return savedSearchesCache.some((saved) => savedSearchKey(saved) === key);
  }

  function updateSaveSearchButton() {
    const button = overlayEl?.querySelector('#suape-cp-save-search');
    if (!button) return;
    const hasQuery = Boolean(currentSearchEntry());
    const saved = hasQuery && isCurrentSearchSaved();
    button.disabled = !hasQuery;
    button.classList.toggle('suape-cp-save-active', saved);
    button.setAttribute('aria-pressed', saved ? 'true' : 'false');
    const label = saved ? 'Busca salva (Ctrl + S para tirar)' : 'Salvar esta busca (Ctrl + S)';
    button.title = label;
    button.setAttribute('aria-label', saved ? 'Tirar esta busca das salvas' : 'Salvar esta busca');
    setElementHtml(button, saved ? ICONS.bookmarkFilled : ICONS.bookmark);
  }

  function showSavedSearchNotice(text) {
    const footer = overlayEl?.querySelector('.suape-cp-footer-left');
    if (!footer) return;
    let notice = footer.querySelector('.suape-cp-save-notice');
    if (!notice) {
      notice = document.createElement('span');
      notice.className = 'suape-cp-save-notice';
      notice.setAttribute('role', 'status');
      footer.appendChild(notice);
    }
    notice.textContent = text;
    clearTimeout(notice._hideTimer);
    notice._hideTimer = setTimeout(() => { notice.textContent = ''; }, 2500);
  }

  function toggleSavedCurrentSearch() {
    const entry = currentSearchEntry();
    if (!entry) return;
    const key = savedSearchKey(entry);
    const already = savedSearchesCache.some((saved) => savedSearchKey(saved) === key);
    savedSearchesCache = already
      ? savedSearchesCache.filter((saved) => savedSearchKey(saved) !== key)
      : [entry, ...savedSearchesCache.filter((saved) => savedSearchKey(saved) !== key)].slice(0, SAVED_SEARCHES_LIMIT);
    writePaletteStorage({ [SAVED_SEARCHES_STORAGE_KEY]: savedSearchesCache });
    updateSaveSearchButton();
    showSavedSearchNotice(already ? 'Busca tirada das salvas' : 'Busca salva. Ela aparece com o campo vazio.');
  }

  function rememberLastSearch() {
    clearTimeout(rememberLastSearchTimer);
    rememberLastSearchTimer = null;
    const entry = currentSearchEntry();
    if (!entry || entry.query.length < 3) return;
    lastSearchCache = entry;
    writePaletteStorage({ [LAST_SEARCH_STORAGE_KEY]: lastSearchCache });
  }

  function scheduleRememberLastSearch() {
    clearTimeout(rememberLastSearchTimer);
    rememberLastSearchTimer = setTimeout(rememberLastSearch, 800);
  }

  function getSavedSearchResults() {
    if (activeScope !== 'all' && activeScope) return [];
    const results = [];
    const savedKeys = new Set(savedSearchesCache.map(savedSearchKey));
    if (lastSearchCache && !savedKeys.has(savedSearchKey(lastSearchCache)) && Date.now() - lastSearchCache.at <= LAST_SEARCH_MAX_AGE_MS) {
      results.push({ type: 'saved_search', data: { ...lastSearchCache, last: true } });
    }
    savedSearchesCache.forEach((entry) => results.push({ type: 'saved_search', data: { ...entry, last: false } }));
    return results;
  }

  const SAVED_SCOPE_LABELS = {
    all: '', empenhos: 'Empenhos', contratos: 'Contratos', screens: 'Módulos', actions: 'Ações Rápidas', processo: 'Processos',
  };

  function savedSearchWhen(at) {
    try {
      const date = new Date(at);
      const today = new Date();
      const sameDay = date.toDateString() === today.toDateString();
      const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      return sameDay ? `hoje às ${time}` : `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${time}`;
    } catch (_) {
      return '';
    }
  }

  function savedSearchesBlockHtml(results, selected) {
    let block = `
      <div class="suape-cp-group-header">
        <span class="suape-cp-group-title" style="color: #0f766e;">
          ${ICONS.bookmark}
          Buscas salvas
        </span>
      </div>
    `;
    results.forEach((result, index) => {
      const entry = result.data;
      const scopeLabel = SAVED_SCOPE_LABELS[entry.scope] || '';
      const subtitle = [entry.last ? 'Última busca' : 'Salva', savedSearchWhen(entry.at), scopeLabel ? `filtro ${scopeLabel}` : ''].filter(Boolean).join(' • ');
      block += `
        <div class="suape-cp-item suape-cp-saved-search ${index === selected ? 'suape-cp-item-selected' : ''}" data-index="${index}">
          <div class="suape-cp-item-icon" style="color: #0f766e; background: #0f766e15;">
            ${entry.last ? ICONS.history : ICONS.bookmarkFilled}
          </div>
          <div class="suape-cp-item-body">
            <span class="suape-cp-screen-title">${escapeHtml(entry.query)}</span>
            <span class="suape-cp-action-sub">${escapeHtml(subtitle)}</span>
          </div>
          <button type="button" class="suape-cp-saved-remove" data-saved-remove="${index}" title="Tirar da lista (Delete)" aria-label="Tirar ${escapeHtml(entry.query)} da lista">×</button>
          <span class="suape-cp-item-action-hint">Retomar ↵</span>
        </div>
      `;
    });
    return `${block}<div class="suape-cp-divider"></div>`;
  }

  function bindSavedSearchRemoveButtons() {
    listEl?.querySelectorAll('[data-saved-remove]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const result = currentResults[Number(button.dataset.savedRemove)];
        if (result?.type === 'saved_search') removeSavedSearchResult(result);
        inputEl?.focus();
      });
    });
  }

  function removeSavedSearchResult(result) {
    const entry = result?.data;
    if (!entry) return;
    if (entry.last) {
      lastSearchCache = null;
      writePaletteStorage({ [LAST_SEARCH_STORAGE_KEY]: null });
    } else {
      const key = savedSearchKey(entry);
      savedSearchesCache = savedSearchesCache.filter((saved) => savedSearchKey(saved) !== key);
      writePaletteStorage({ [SAVED_SEARCHES_STORAGE_KEY]: savedSearchesCache });
    }
    if (selectedIndex > 0) selectedIndex -= 1;
    renderResults();
  }

  function restoreSavedSearch(entry) {
    if (!entry || !inputEl || !overlayEl) return;
    const scope = entry.scope || 'all';
    activeScope = scope;
    overlayEl.querySelectorAll('.suape-cp-chip').forEach((chip) => chip.classList.toggle('suape-cp-chip-active', (chip.dataset.scope || 'all') === scope));
    inputEl.value = entry.query;
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.focus();
    try { inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length); } catch (_) {}
  }

  // ===== Modo ampliado =====
  // Os detalhes abrem no painel à direita quando a paleta está ampliada e no modal quando não está.
  const PREVIEW_RESULT_TYPES = new Set(['empenho', 'contrato', 'condh_document', 'portal_document', 'data_row', 'comprar_ata', 'comprar_carona', 'comprar_pregao']);

  function isInlinePreviewActive() {
    return Boolean(paletteExpanded && previewPaneEl?.isConnected && previewBodyEl && overlayEl?.classList.contains('suape-cp-visible'));
  }

  function beginDetailView(title) {
    if (isInlinePreviewActive()) {
      // Um corpo novo a cada item: respostas atrasadas de um item anterior escrevem num nó já descartado.
      const fresh = document.createElement('div');
      fresh.className = 'suape-cp-preview-body';
      previewBodyEl.replaceWith(fresh);
      previewBodyEl = fresh;
      if (previewTitleEl) previewTitleEl.textContent = title;
      return {
        inline: true,
        body: fresh,
        titleEl: previewTitleEl,
        isAlive: () => fresh.isConnected && Boolean(overlayEl?.classList.contains('suape-cp-visible')),
      };
    }
    const titleEl = detailDialogEl.querySelector('.suape-cp-detail-title');
    titleEl.textContent = title;
    return {
      inline: false,
      body: detailDialogEl.querySelector('.suape-cp-detail-body'),
      titleEl,
      isAlive: () => detailOverlayEl.classList.contains('suape-cp-visible'),
    };
  }

  function showDetailView(view) {
    if (!view.inline) detailOverlayEl.classList.add('suape-cp-visible');
  }

  function previewKeyFor(result, index) {
    if (!result) return 'none';
    const data = result.data || {};
    if (data.row) {
      const rowId = data.row.id ?? data.row.numero ?? JSON.stringify(data.row).slice(0, 160);
      return `${result.type}:${data.id || ''}:${rowId}`;
    }
    // O painel da carona muda quando o bloco abre e quando a consulta termina.
    if (result.type === 'comprar_carona_toggle') {
      return `${result.type}:${comprarState.key}:${comprarCaronaOpen}:${comprarCarona.key === comprarState.key ? comprarCarona.status : 'idle'}`;
    }
    const id = data.pregao_key || data.linha_key || data.item_key || data.chave || data.numero || data.id || data.numeroAta || data.group || `${index}`;
    return `${result.type}:${id}`;
  }

  function applyPaletteExpanded() {
    if (!overlayEl) return;
    overlayEl.classList.toggle('suape-cp-expanded', paletteExpanded);
    const button = overlayEl.querySelector('#suape-cp-expand-toggle');
    if (button) {
      setElementHtml(button, paletteExpanded ? ICONS.minimize : ICONS.maximize);
      const label = paletteExpanded ? 'Reduzir (Shift + Enter)' : 'Ampliar (Shift + Enter)';
      button.title = label;
      button.setAttribute('aria-label', paletteExpanded ? 'Reduzir a busca' : 'Ampliar a busca');
      button.setAttribute('aria-pressed', String(paletteExpanded));
    }
    const footerLabel = overlayEl.querySelector('.suape-cp-expand-label');
    if (footerLabel) footerLabel.textContent = paletteExpanded ? 'Reduzir' : 'Ampliar';
  }

  function setPaletteExpanded(value) {
    paletteExpanded = Boolean(value);
    try {
      localStorage.setItem(EXPANDED_STORAGE_KEY, paletteExpanded ? '1' : '0');
    } catch (_) {}
    applyPaletteExpanded();
    previewResultKey = '';
    if (paletteExpanded) {
      closeDetailModal();
      schedulePreview(0);
    }
    if (listEl) {
      const selected = listEl.querySelector('.suape-cp-item-selected');
      selected?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  function schedulePreview(delay = 180) {
    if (!isInlinePreviewActive()) return;
    clearTimeout(previewTimer);
    if (delay <= 0) {
      renderSelectedPreview();
      return;
    }
    previewTimer = setTimeout(renderSelectedPreview, delay);
  }

  function renderPreviewEmpty(title, description) {
    const view = beginDetailView(title);
    setElementHtml(view.body, `
      <div class="suape-cp-empty">
        <p class="suape-cp-empty-title">${escapeHtml(title)}</p>
        ${description ? `<p class="suape-cp-empty-desc">${escapeHtml(description)}</p>` : ''}
      </div>
    `);
  }

  function renderGenericPreview(result, index) {
    const item = listEl?.querySelector(`.suape-cp-item[data-index="${index}"]`);
    const title = (item?.querySelector('.suape-cp-item-title-text')?.textContent || result.data?.title || 'Item selecionado').trim();
    const subtitle = (item?.querySelector('.suape-cp-item-subtitle')?.textContent || result.data?.description || '').replace(/\s+/g, ' ').trim();
    const hint = (item?.querySelector('.suape-cp-item-action-hint')?.textContent || '').replace(/↵/g, '').trim();
    const actionLabel = hint || 'Abrir';
    const view = beginDetailView(title);
    setElementHtml(view.body, `
      <div class="suape-cp-info-card">
        <p class="suape-cp-entry-title" style="margin:0;">${escapeHtml(title)}</p>
        ${subtitle ? `<p class="suape-cp-entry-desc" style="margin:6px 0 0;">${escapeHtml(subtitle)}</p>` : ''}
      </div>
      <p class="suape-cp-empty-desc" style="margin:0;">Este item não tem detalhes para mostrar aqui. Enter executa a ação.</p>
      <div class="suape-cp-detail-links">
        <button type="button" class="suape-cp-detail-link-btn" data-preview-run="1">${escapeHtml(actionLabel)} ↵</button>
      </div>
    `);
    view.body.querySelector('[data-preview-run]')?.addEventListener('click', () => {
      const current = currentResults[index];
      if (current) void openResultDetail(current);
    });
  }

  function renderSelectedPreview() {
    clearTimeout(previewTimer);
    if (!isInlinePreviewActive()) return;
    const index = selectedIndex;
    const result = currentResults[index];
    if (!result) {
      previewResultKey = 'none';
      renderPreviewEmpty('Nada selecionado', 'Digite algo na busca e use ↑ ↓ para ver os detalhes de cada resultado aqui.');
      return;
    }
    const key = previewKeyFor(result, index);
    if (key === previewResultKey && previewBodyEl?.isConnected) return;
    previewResultKey = key;
    switch (result.type) {
      case 'empenho': openEmpenhoDetail(result.data); return;
      case 'contrato': void openContratoDetail(result.data); return;
      case 'condh_document': void openCondhDocumentDetail(result.data); return;
      case 'portal_document': void openPortalDocDetail(result.data); return;
      case 'data_row': void openDataCommandDetail(result.data.id, result.data.row); return;
      case 'comprar_ata': void openComprarAtaDetail(result.data); return;
      case 'comprar_carona': openComprarCaronaDetail(result.data); return;
      case 'comprar_pregao': void openComprarPregaoDetail(result.data); return;
      case 'comprar_carona_toggle': renderComprarCaronaPreview(result.data.term); return;
      default: renderGenericPreview(result, index);
    }
  }

  // Empenho Detail Modal
  function openEmpenhoDetail(emp) {
    const saldo = calculateEmpenhoSaldo(emp);
    const valorTotal = Number(emp.valor || 0);
    const liquidado = Number(emp.valor_liquidado_oficial || emp.valor_liquidado || 0);
    const pago = Number(emp.valor_pago_oficial || 0);

    const view = beginDetailView(`Nota de Empenho: ${emp.numero}`);
    const body = view.body;

    setElementHtml(body, `
      <div class="suape-cp-metric-grid">
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Valor Empenhado</p>
          <p class="suape-cp-metric-value">${formatCurrency(valorTotal)}</p>
        </div>
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Valor Liquidado</p>
          <p class="suape-cp-metric-value">${formatCurrency(liquidado)}</p>
        </div>
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Valor Pago</p>
          <p class="suape-cp-metric-value">${formatCurrency(pago)}</p>
        </div>
        <div class="suape-cp-metric-card metric-highlight">
          <p class="suape-cp-metric-label">Saldo Disponível</p>
          <p class="suape-cp-metric-value">${formatCurrency(saldo)}</p>
        </div>
      </div>

      <div class="suape-cp-info-card">
        <div class="suape-cp-info-row">
          <span class="suape-cp-info-key">Favorecido:</span>
          <span class="suape-cp-info-val">${escapeHtml(emp.favorecido_nome) || '—'}</span>
        </div>
        <div class="suape-cp-info-row">
          <span class="suape-cp-info-key">UASG / Campus:</span>
          <span class="suape-cp-info-val font-mono">${escapeHtml(emp.campus_uasg || cachedCampusUasg)}${IFRN_CAMPUS_NAMES[emp.campus_uasg || cachedCampusUasg] ? ` — ${escapeHtml(IFRN_CAMPUS_NAMES[emp.campus_uasg || cachedCampusUasg])}` : ''}</span>
        </div>
        ${emp.favorecido_documento ? `
          <div class="suape-cp-info-row">
            <span class="suape-cp-info-key">CPF / CNPJ:</span>
            <span class="suape-cp-info-val font-mono">${escapeHtml(emp.favorecido_documento)}</span>
          </div>
        ` : ''}
        ${emp.processo ? `
          <div class="suape-cp-info-row">
            <span class="suape-cp-info-key">Processo SUAP:</span>
            <span class="suape-cp-info-val font-mono">${escapeHtml(emp.processo)}</span>
          </div>
        ` : ''}
        ${emp.plano_interno ? `
          <div class="suape-cp-info-row">
            <span class="suape-cp-info-key">Plano Interno (PI):</span>
            <span class="suape-cp-info-val">${escapeHtml(emp.plano_interno)}</span>
          </div>
        ` : ''}
        ${emp.natureza_despesa ? `
          <div class="suape-cp-info-row">
            <span class="suape-cp-info-key">Natureza de Despesa:</span>
            <span class="suape-cp-info-val font-mono">${escapeHtml(emp.natureza_despesa)}</span>
          </div>
        ` : ''}
        <div class="suape-cp-info-row">
          <span class="suape-cp-info-key">Situação / Tipo:</span>
          <span class="suape-cp-info-val">${escapeHtml(emp.status) || 'Pendente'} ${emp.tipo === 'rap' ? '(RAP)' : ''}</span>
        </div>
        ${emp.descricao ? `
          <div class="suape-cp-info-row" style="flex-direction: column; align-items: flex-start;">
            <span class="suape-cp-info-key">Descrição:</span>
            <span class="suape-cp-info-val" style="text-align: left; margin-top: 4px;">${escapeHtml(emp.descricao)}</span>
          </div>
        ` : ''}
      </div>
    `);

    showDetailView(view);
  }

  function comprarLinkButtons(links) {
    const buttons = links.filter((link) => link.url).map((link) => `
      <button type="button" class="suape-cp-detail-link-btn" data-url="${escapeHtml(link.url)}">${escapeHtml(link.label)} ↗</button>
    `).join('');
    return buttons ? `<div class="suape-cp-detail-links">${buttons}</div>` : '';
  }

  function bindComprarLinkButtons(body) {
    body.querySelectorAll('.suape-cp-detail-link-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const url = button.dataset.url;
        if (!url) return;
        // Abre em outra aba e deixa a paleta como está, com a pesquisa e o item aberto.
        rememberLastSearch();
        window.open(url, '_blank');
      });
    });
  }

  function comprarInfoRow(label, value, mono = false) {
    if (value === null || value === undefined || value === '') return '';
    return `<div class="suape-cp-info-row"><span class="suape-cp-info-key">${escapeHtml(label)}:</span><span class="suape-cp-info-val${mono ? ' font-mono' : ''}">${escapeHtml(value)}</span></div>`;
  }

  function renderComprarAtaDetail(body, row, unidades, siblings = null) {
    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    const campusRow = unidades.find((unidade) => String(unidade.unidade_codigo || '').trim() === campusUasg);
    const gerenciadora = unidades.find((unidade) => String(unidade.tipo_unidade || '').toUpperCase() === 'GERENCIADORA') || row;
    const saldoCampus = comprarNumber(campusRow?.saldo_empenho);
    const saldoAdesoes = comprarNumber(gerenciadora.saldo_adesoes ?? row.saldo_adesoes);
    const aceitaAdesao = gerenciadora.aceita_adesao ?? row.aceita_adesao;
    const gerenciadoraNome = IFRN_CAMPUS_NAMES[row.unidade_gerenciadora_codigo] || row.unidade_gerenciadora_nome || row.unidade_gerenciadora_codigo;
    const unidadesOrdenadas = unidades.filter((unidade) => unidade.unidade_codigo).sort((a, b) => {
      const rank = (unidade) => (String(unidade.unidade_codigo).trim() === campusUasg ? 0 : String(unidade.tipo_unidade || '').toUpperCase() === 'GERENCIADORA' ? 1 : 2);
      return rank(a) - rank(b) || (comprarNumber(b.saldo_empenho) || 0) - (comprarNumber(a.saldo_empenho) || 0);
    });

    setElementHtml(body, `
      <div class="suape-cp-metric-grid">
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Valor unitário</p>
          <p class="suape-cp-metric-value">${formatCurrency(row.valor_unitario || 0)}</p>
        </div>
        <div class="suape-cp-metric-card ${saldoCampus ? 'metric-highlight' : ''}">
          <p class="suape-cp-metric-label">Saldo de ${escapeHtml(IFRN_CAMPUS_NAMES[campusUasg] || campusUasg)}</p>
          <p class="suape-cp-metric-value">${campusRow ? formatNumber(saldoCampus || 0) : 'Não participa'}</p>
        </div>
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Saldo para adesões</p>
          <p class="suape-cp-metric-value">${aceitaAdesao === false ? 'Não aceita' : saldoAdesoes === null ? '—' : formatNumber(saldoAdesoes)}</p>
        </div>
      </div>

      <div class="suape-cp-info-card">
        <p class="suape-cp-entry-desc" style="margin:0 0 8px;">${escapeHtml(comprarItemTitle(row))}</p>
        ${comprarInfoRow('Ata', `${row.numero_ata} • item ${row.numero_item || '—'}`)}
        ${comprarInfoRow('Gerenciadora', gerenciadoraNome)}
        ${comprarInfoRow('Fornecedor', row.fornecedor_nome || 'Não informado')}
        ${comprarInfoRow('Vigência', comprarVigencia(row))}
        ${comprarInfoRow('CATMAT/CATSER', row.codigo_item, true)}
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
        <div class="suape-cp-group-header"><span class="suape-cp-group-title">Unidades (${unidadesOrdenadas.length})</span></div>
        ${unidadesOrdenadas.length ? unidadesOrdenadas.map((unidade) => {
          const codigo = String(unidade.unidade_codigo).trim();
          const papel = String(unidade.tipo_unidade || '').toUpperCase() === 'GERENCIADORA' ? 'Gerenciadora' : 'Participante';
          return `
            <div class="suape-cp-entry-card">
              <div class="suape-cp-entry-top">
                <span class="suape-cp-entry-title">${escapeHtml(IFRN_CAMPUS_NAMES[codigo] || unidade.unidade_nome || codigo)}${codigo === campusUasg ? ' (seu campus)' : ''}</span>
                <span class="suape-cp-entry-value">Saldo ${formatNumber(comprarNumber(unidade.saldo_empenho) || 0)}</span>
              </div>
              <p class="suape-cp-entry-desc">${papel}${comprarNumber(unidade.quantidade_registrada) ? ` • Registrado ${formatNumber(comprarNumber(unidade.quantidade_registrada))}` : ''}</p>
            </div>
          `;
        }).join('') : '<p class="suape-cp-empty-desc">As unidades desta ata ainda não foram sincronizadas.</p>'}
      </div>

      ${comprarLinkButtons([
        { label: 'Abrir no SIAGES', url: row.ata_key ? `${SIAGES_APP_URL}/atas-registro-precos?ata=${encodeURIComponent(row.ata_key)}` : '' },
        { label: 'Abrir no PNCP', url: row.link_ata_pncp || '' },
      ])}

      ${Array.isArray(siblings) ? `<div class="suape-cp-sibling-list" style="display:flex;flex-direction:column;gap:8px;">${comprarAtaSiblingsHtml(row, siblings)}</div>` : ''}
    `);
    bindComprarLinkButtons(body);
    if (Array.isArray(siblings)) {
      const siblingRows = [];
      const seen = new Set([row.item_key]);
      for (const sibling of siblings) {
        const key = sibling.item_key || `${sibling.numero_item}`;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        siblingRows.push(siblings.find((other) => (other.item_key || `${other.numero_item}`) === key && String(other.tipo_unidade || '').toUpperCase() === 'GERENCIADORA') || sibling);
      }
      body.querySelectorAll('[data-sibling-index]').forEach((button) => {
        button.addEventListener('click', () => {
          const next = siblingRows[Number(button.dataset.siblingIndex)];
          if (next) void openComprarAtaDetail({ ...next, aceita_adesao: next.aceita_adesao ?? row.aceita_adesao });
        });
      });
    }
  }

  async function openComprarAtaDetail(row) {
    const view = beginDetailView(`Ata ${row.numero_ata || ''}`.trim());
    const body = view.body;
    setElementHtml(body, `
      <div class="suape-cp-empty">
        <div class="suape-cp-spinner"></div>
        <p class="suape-cp-empty-title">Carregando a ata...</p>
      </div>
    `);
    showDetailView(view);
    let unidades = [];
    // No modo ampliado, a tela mostra também os outros itens da mesma ata para navegar entre eles.
    const siblingsPromise = view.inline && row.ata_key
      ? fetchFromSupabase('atas_registro_precos_itens_saldo', encodeRestQuery({
        select: COMPRAR_SELECT,
        ata_key: `eq.${row.ata_key}`,
        order: 'numero_item.asc',
        limit: '500',
      })).then((rows) => (Array.isArray(rows) ? rows : [])).catch(() => null)
      : Promise.resolve(null);
    try {
      const rows = await fetchFromSupabase('atas_registro_precos_itens_saldo', encodeRestQuery({
        select: COMPRAR_SELECT,
        item_key: `eq.${row.item_key}`,
        limit: '100',
      }));
      unidades = Array.isArray(rows) ? rows : [];
    } catch (_) {
      unidades = [row];
    }
    const siblings = await siblingsPromise;
    if (!view.isAlive()) return;
    renderComprarAtaDetail(body, row, unidades.length ? unidades : [row], siblings);
  }

  function comprarAtaSiblingsHtml(row, siblings) {
    if (!Array.isArray(siblings)) return '';
    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    const byItem = new Map();
    for (const sibling of siblings) {
      const key = sibling.item_key || `${sibling.numero_item}`;
      if (!key || key === row.item_key) continue;
      const entry = byItem.get(key) || { row: sibling, saldoCampus: null, saldoTotal: 0, unidades: 0 };
      const saldo = comprarNumber(sibling.saldo_empenho) || 0;
      entry.saldoTotal += saldo;
      entry.unidades += 1;
      if (String(sibling.unidade_codigo || '').trim() === campusUasg) entry.saldoCampus = saldo;
      if (String(sibling.tipo_unidade || '').toUpperCase() === 'GERENCIADORA') entry.row = { ...sibling };
      byItem.set(key, entry);
    }
    const items = Array.from(byItem.values());
    const heading = `<div class="suape-cp-group-header"><span class="suape-cp-group-title">Outros itens desta ata (${items.length})</span></div>`;
    if (!items.length) return `${heading}<p class="suape-cp-empty-desc">A ata não tem outros itens vigentes.</p>`;
    return `${heading}${items.map((entry, i) => `
      <button type="button" class="suape-cp-entry-card suape-cp-sibling-item" data-sibling-index="${i}">
        <span class="suape-cp-entry-top">
          <span class="suape-cp-entry-title">Item ${escapeHtml(entry.row.numero_item || '—')} • ${escapeHtml(comprarItemTitle(entry.row))}</span>
          <span class="suape-cp-entry-value">${formatCurrency(entry.row.valor_unitario || 0)}</span>
        </span>
        <span class="suape-cp-entry-desc">${entry.saldoCampus !== null ? `Saldo do seu campus ${formatNumber(entry.saldoCampus)} • ` : ''}Saldo ${formatNumber(entry.saldoTotal)} em ${entry.unidades} unidade(s)</span>
      </button>
    `).join('')}`;
  }

  // Painel do modo ampliado para a linha do bloco 4: as atas encontradas ou a situação da consulta.
  function renderComprarCaronaPreview(term) {
    const view = beginDetailView('Carona em atas de outros órgãos');
    const body = view.body;
    const carona = comprarCarona;
    if (comprarCaronaOpen && (carona.status === 'loading' || carona.status === 'idle')) {
      setElementHtml(body, `
        <div class="suape-cp-empty">
          <div class="suape-cp-spinner"></div>
          <p class="suape-cp-empty-title">Consultando o Compras.gov...</p>
          <p class="suape-cp-empty-desc">As atas aparecem aqui quando a consulta terminar.</p>
        </div>
      `);
      return;
    }
    if (comprarCaronaOpen && carona.status === 'success' && carona.itens.length) {
      const itens = carona.itens.slice(0, COMPRAR_GROUP_LIMIT);
      const total = carona.itens.length > itens.length ? `${itens.length} de ${carona.itens.length}` : `${itens.length}`;
      setElementHtml(body, `
        <p class="suape-cp-empty-desc" style="margin:0;">Atas vigentes, do menor preço para o maior. Clique numa delas para ver os detalhes.${carona.parcial ? ' O Compras.gov não devolveu tudo: pode haver outras.' : ''}</p>
        <div class="suape-cp-group-header"><span class="suape-cp-group-title">Itens encontrados (${total})</span></div>
        ${itens.map((item, i) => `
          <button type="button" class="suape-cp-entry-card suape-cp-sibling-item" data-carona-index="${i}">
            <span class="suape-cp-entry-top">
              <span class="suape-cp-entry-title">${escapeHtml(comprarItemTitle(item))}</span>
              <span class="suape-cp-entry-value">${formatCurrency(item.valorUnitario || 0)}</span>
            </span>
            <span class="suape-cp-entry-desc">${escapeHtml([
              item.unidadeGerenciadoraNome || item.unidadeGerenciadoraCodigo || 'Órgão não informado',
              `Ata ${item.numeroAta || '—'}`,
              item.maximoAdesao ? `Adesão até ${formatNumber(item.maximoAdesao)}` : '',
              item.dataVigenciaFinal ? `Vigente até ${formatDate(item.dataVigenciaFinal)}` : 'Vigente',
            ].filter(Boolean).join(' • '))}</span>
          </button>
        `).join('')}
      `);
      body.querySelectorAll('[data-carona-index]').forEach((button) => {
        button.addEventListener('click', () => {
          const item = itens[Number(button.dataset.caronaIndex)];
          if (item) openComprarCaronaDetail(item);
        });
      });
      return;
    }
    let message = 'Consulta o Compras.gov pelos códigos dos itens encontrados e mostra as atas vigentes de outros órgãos.';
    let label = 'Mostrar atas';
    if (comprarCaronaOpen && carona.status === 'error') {
      message = carona.error;
      label = 'Tentar de novo';
    } else if (comprarCaronaOpen) {
      message = carona.codigos.length
        ? 'Nenhuma ata vigente de outro órgão com esses itens.'
        : 'Os itens encontrados não têm código CATMAT/CATSER para buscar carona. Tente "comprar" com o código do item.';
      label = '';
    }
    setElementHtml(body, `
      <div class="suape-cp-info-card"><p class="suape-cp-entry-desc" style="margin:0;">${escapeHtml(message)}</p></div>
      ${label ? `<div class="suape-cp-detail-links"><button type="button" class="suape-cp-detail-link-btn" data-carona-run="1">${label}</button></div>` : ''}
    `);
    body.querySelector('[data-carona-run]')?.addEventListener('click', () => {
      if (comprarCaronaOpen) void loadComprarCarona(term);
      else toggleComprarCarona(term);
    });
  }

  function openComprarCaronaDetail(item) {
    const view = beginDetailView(`Carona: ata ${item.numeroAta || ''}`.trim());
    const body = view.body;
    setElementHtml(body, `
      <div class="suape-cp-metric-grid">
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Valor unitário</p>
          <p class="suape-cp-metric-value">${formatCurrency(item.valorUnitario || 0)}</p>
        </div>
        <div class="suape-cp-metric-card metric-highlight">
          <p class="suape-cp-metric-label">Máximo por adesão</p>
          <p class="suape-cp-metric-value">${item.maximoAdesao ? formatNumber(item.maximoAdesao) : '—'}</p>
        </div>
      </div>
      <div class="suape-cp-info-card">
        <p class="suape-cp-entry-desc" style="margin:0 0 8px;">${escapeHtml(comprarItemTitle(item))}</p>
        ${comprarInfoRow('Órgão gerenciador', item.unidadeGerenciadoraNome || item.unidadeGerenciadoraCodigo || 'Não informado')}
        ${comprarInfoRow('UASG', item.unidadeGerenciadoraCodigo, true)}
        ${comprarInfoRow('Ata', `${item.numeroAta || '—'} • item ${item.numeroItem || '—'}`)}
        ${comprarInfoRow('Fornecedor', item.fornecedorNome || 'Não informado')}
        ${comprarInfoRow('Quantidade homologada', item.quantidadeHomologada ? formatNumber(item.quantidadeHomologada) : '')}
        ${comprarInfoRow('Vigência', item.dataVigenciaFinal ? `Vigente até ${formatDate(item.dataVigenciaFinal)}` : 'Vigente')}
        ${comprarInfoRow('CATMAT/CATSER', item.codigoItem, true)}
      </div>
      <p class="suape-cp-empty-desc" style="margin-top:10px;">A adesão depende da anuência do órgão gerenciador e do fornecedor. O saldo para adesões não vem nesta consulta: confira na ata.</p>
      ${comprarLinkButtons([{ label: 'Abrir no PNCP', url: item.linkAtaPncp || '' }])}
    `);
    bindComprarLinkButtons(body);
    showDetailView(view);
  }

  function comprarPregaoNumero(compra) {
    const numero = String(compra?.numero_compra || '').trim();
    const ano = compra?.ano_compra ? `/${compra.ano_compra}` : '';
    return numero ? `Pregão ${numero.padStart(5, '0')}${ano}` : 'Pregão';
  }

  function comprarPregaoPncpUrl(compra) {
    const cnpj = String(compra?.cnpj_orgao || '').replace(/\D/g, '');
    const ano = Number(compra?.ano_compra);
    const sequencial = Number(compra?.sequencial_compra);
    if (cnpj.length !== 14 || !ano || !sequencial) return '';
    return `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${sequencial}`;
  }

  async function openComprarPregaoDetail(item) {
    const compra = item.licitacoes_pncp || {};
    const title = `${comprarPregaoNumero(compra)} • item ${item.numero_item ?? '—'}`;
    const view = beginDetailView(title);
    const body = view.body;
    const render = (resultadosHtml) => {
      setElementHtml(body, `
        <div class="suape-cp-metric-grid">
          <div class="suape-cp-metric-card">
            <p class="suape-cp-metric-label">Unitário estimado</p>
            <p class="suape-cp-metric-value">${formatCurrency(comprarNumber(item.valor_unitario_estimado) || 0)}</p>
          </div>
          <div class="suape-cp-metric-card metric-highlight">
            <p class="suape-cp-metric-label">Quantidade</p>
            <p class="suape-cp-metric-value">${item.quantidade ? formatNumber(comprarNumber(item.quantidade) || 0) : '—'}${item.unidade_medida ? ` <small>${escapeHtml(item.unidade_medida)}</small>` : ''}</p>
          </div>
        </div>
        <div class="suape-cp-info-card">
          <p class="suape-cp-entry-desc" style="margin:0 0 8px;">${escapeHtml(comprarItemTitle({ descricao_item: item.descricao, numero_item: item.numero_item }))}</p>
          ${comprarInfoRow('Pregão', `${comprarPregaoNumero(compra)}${compra.modalidade_nome ? ` (${compra.modalidade_nome})` : ''}`)}
          ${comprarInfoRow('Unidade', compra.uasg_nome || compra.uasg_codigo || '')}
          ${comprarInfoRow('Situação do item', item.situacao_item || '')}
          ${comprarInfoRow('Publicado no PNCP', compra.data_publicacao_pncp ? formatDate(compra.data_publicacao_pncp) : '')}
          ${comprarInfoRow('Processo', compra.processo || '', true)}
          ${comprarInfoRow('Objeto', compra.objeto_compra || '')}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">${resultadosHtml}</div>
        <p class="suape-cp-empty-desc" style="margin-top:10px;">Pregão sem registro de preços: não há ata para empenhar de novo. Use como referência de fornecedor e preço, ou procure o contrato ou o empenho que saiu dele.</p>
        ${comprarLinkButtons([{ label: 'Abrir no PNCP', url: comprarPregaoPncpUrl(compra) }])}
      `);
      bindComprarLinkButtons(body);
    };
    render('<p class="suape-cp-empty-desc">Carregando o resultado...</p>');
    showDetailView(view);
    let resultadosHtml = '';
    try {
      const rows = await fetchFromSupabase('licitacoes_pncp_resultados', encodeRestQuery({
        select: 'fornecedor_nome,fornecedor_ni,quantidade_homologada,valor_unitario_homologado,valor_total_homologado,situacao,data_resultado',
        numero_controle_pncp: `eq.${item.numero_controle_pncp}`,
        numero_item: `eq.${item.numero_item}`,
        order: 'sequencial_resultado.asc',
      }));
      const resultados = Array.isArray(rows) ? rows : [];
      resultadosHtml = resultados.length ? `
        <p class="suape-cp-entry-title" style="margin:0;">Resultado (${resultados.length})</p>
        ${resultados.map((r) => `
          <div class="suape-cp-entry-card">
            <div class="suape-cp-entry-top">
              <span class="suape-cp-entry-title">${escapeHtml(r.fornecedor_nome || 'Fornecedor não informado')}</span>
              <span class="suape-cp-entry-value">${formatCurrency(comprarNumber(r.valor_unitario_homologado) || 0)}</span>
            </div>
            <p class="suape-cp-entry-desc">${[
              r.quantidade_homologada ? `Homologado ${formatNumber(comprarNumber(r.quantidade_homologada) || 0)}` : '',
              r.valor_total_homologado ? `Total ${formatCurrency(comprarNumber(r.valor_total_homologado) || 0)}` : '',
              r.data_resultado ? `em ${formatDate(r.data_resultado)}` : '',
              r.situacao || '',
            ].filter(Boolean).map(escapeHtml).join(' • ')}</p>
          </div>
        `).join('')}
      ` : '<p class="suape-cp-empty-desc">Este item ainda não tem resultado registrado no PNCP.</p>';
    } catch (_) {
      resultadosHtml = '<p class="suape-cp-empty-desc">Não foi possível carregar o resultado deste item.</p>';
    }
    if (!view.isAlive() || view.titleEl.textContent !== title) return;
    render(resultadosHtml);
  }

  async function openCondhDocumentDetail(documento) {
    const displayId = getCondhDisplayNumber(documento.id);
    const view = beginDetailView(`Documento hábil: ${displayId}`);
    const body = view.body;
    setElementHtml(body, `
      <div class="suape-cp-empty">
        <div class="suape-cp-spinner"></div>
        <p class="suape-cp-empty-title">Carregando detalhes de ${escapeHtml(displayId)}...</p>
      </div>
    `);
    showDetailView(view);

    try {
      const accessToken = await getCondhAuthorizedSession();
      const [itemsResponse, situationsResponse] = await Promise.all([
        fetchAuthenticatedFromSupabase('documentos_habeis_itens', encodeRestQuery({
          select: 'id,doc_tipo,data_emissao,valor,observacao',
          documento_habil_id: `eq.${documento.id}`,
          order: 'data_emissao.desc,id.asc',
        }), accessToken),
        fetchAuthenticatedFromSupabase('documentos_habeis_situacoes', encodeRestQuery({
          select: 'situacao_codigo,valor,is_retencao',
          documento_habil_id: `eq.${documento.id}`,
          order: 'situacao_codigo.asc',
        }), accessToken),
      ]);
      const [items, situations] = await Promise.all([itemsResponse.json(), situationsResponse.json()]);
      const tipo = displayId.match(/(NP|RP)/i)?.[1]?.toUpperCase() || 'RP/NP';
      const original = documento.valor_original ?? 0;
      const paid = documento.valor_pago ?? 0;

      setElementHtml(body, `
        <div class="suape-cp-metric-grid">
          <div class="suape-cp-metric-card">
            <p class="suape-cp-metric-label">Valor original</p>
            <p class="suape-cp-metric-value">${formatCurrency(original)}</p>
          </div>
          <div class="suape-cp-metric-card metric-highlight">
            <p class="suape-cp-metric-label">Valor pago</p>
            <p class="suape-cp-metric-value">${formatCurrency(paid)}</p>
          </div>
        </div>

        <div class="suape-cp-info-card">
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">Tipo:</span><span class="suape-cp-info-val">${tipo}</span></div>
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">Situação:</span><span class="suape-cp-info-val">${escapeHtml(documento.estado || 'Não informada')}</span></div>
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">Favorecido:</span><span class="suape-cp-info-val">${escapeHtml(documento.favorecido_nome || 'Não informado')}</span></div>
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">CPF/CNPJ:</span><span class="suape-cp-info-val font-mono">${escapeHtml(documento.favorecido_documento || '—')}</span></div>
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">Emissão:</span><span class="suape-cp-info-val">${formatDate(documento.data_emissao)}</span></div>
          ${documento.empenho_numero ? `<div class="suape-cp-info-row"><span class="suape-cp-info-key">Empenho:</span><span class="suape-cp-info-val font-mono">${escapeHtml(documento.empenho_numero)}</span></div>` : ''}
          ${documento.processo ? `<div class="suape-cp-info-row"><span class="suape-cp-info-key">Processo:</span><span class="suape-cp-info-val font-mono">${escapeHtml(documento.processo)}</span></div>` : ''}
          ${documento.fonte_sof ? `<div class="suape-cp-info-row"><span class="suape-cp-info-key">Fonte:</span><span class="suape-cp-info-val">${escapeHtml(documento.fonte_sof)}</span></div>` : ''}
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
          <div class="suape-cp-group-header"><span class="suape-cp-group-title">Situações (${situations.length})</span></div>
          ${situations.length ? situations.map((situation) => `
            <div class="suape-cp-entry-card">
              <div class="suape-cp-entry-top">
                <span class="suape-cp-entry-title">${escapeHtml(situation.situacao_codigo || 'Situação')}</span>
                <span class="suape-cp-entry-value">${formatCurrency(situation.valor)}</span>
              </div>
              <p class="suape-cp-entry-desc">${situation.is_retencao ? 'Retenção' : 'Despesa'}</p>
            </div>
          `).join('') : '<p class="suape-cp-empty-desc">Nenhuma situação detalhada registrada.</p>'}
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
          <div class="suape-cp-group-header"><span class="suape-cp-group-title">Documentos relacionados (${items.length})</span></div>
          ${items.length ? items.map((item) => `
            <div class="suape-cp-entry-card">
              <div class="suape-cp-entry-top">
                <span class="suape-cp-entry-title">${escapeHtml(item.doc_tipo || 'Documento')} ${escapeHtml(item.id || '')}</span>
                <span class="suape-cp-entry-value">${formatCurrency(item.valor)}</span>
              </div>
              <p class="suape-cp-entry-desc">Emissão: ${formatDate(item.data_emissao)}${item.observacao ? ` • ${escapeHtml(item.observacao)}` : ''}</p>
            </div>
          `).join('') : '<p class="suape-cp-empty-desc">Nenhum documento relacionado registrado.</p>'}
        </div>
      `);
    } catch (error) {
      setElementHtml(body, `
        <div class="suape-cp-empty">
          <p class="suape-cp-empty-title">Não foi possível carregar os detalhes</p>
          <p class="suape-cp-empty-desc">${escapeHtml(error?.message || 'Verifique sua sessão e tente novamente.')}</p>
        </div>
      `);
    }
  }

  const PORTAL_VINCULO_LABELS = Object.freeze({
    processo_favorecido: 'pelo processo e favorecido',
    processo_unico: 'pelo processo (único DH do processo)',
    favorecido_valor_data: 'pelo favorecido, valor e data',
    ns_anterior: 'pela NS que esta OB pagou',
  });

  async function openPortalDocDetail(row) {
    const tipo = String(row.doc_tipo || '').toUpperCase();
    const view = beginDetailView(`${tipo}: ${row.documento}`);
    const body = view.body;
    setElementHtml(body, `
      <div class="suape-cp-empty">
        <div class="suape-cp-spinner"></div>
        <p class="suape-cp-empty-title">Carregando detalhes de ${escapeHtml(row.documento)}...</p>
      </div>
    `);
    showDetailView(view);

    try {
      const accessToken = await getCondhAuthorizedSession();
      // O mesmo documento pode tocar mais de um empenho; a OB aponta a NS que pagou (ns_pareada).
      const requests = [
        fetchAuthenticatedFromSupabase('portal_documentos_empenho', encodeRestQuery({
          select: 'empenho_numero,valor,valor_documento',
          ug: `eq.${row.ug}`,
          documento: `eq.${row.documento}`,
          order: 'empenho_numero.asc',
        }), accessToken),
        fetchAuthenticatedFromSupabase('portal_documentos_empenho', encodeRestQuery(tipo === 'OB'
          ? { select: 'documento,doc_tipo,data_emissao,valor,empenho_numero', ug: `eq.${row.ug}`, documento: `eq.${row.ns_pareada || '-'}`, empenho_numero: `eq.${row.empenho_numero}` }
          : { select: 'documento,doc_tipo,data_emissao,valor,empenho_numero', ug: `eq.${row.ug}`, ns_pareada: `eq.${row.documento}`, empenho_numero: `eq.${row.empenho_numero}`, order: 'data_emissao.asc' }), accessToken),
      ];
      if (row.documento_habil_id) {
        requests.push(fetchAuthenticatedFromSupabase('documentos_habeis', encodeRestQuery({
          select: 'id,valor_original,valor_pago,estado,processo,favorecido_nome,favorecido_documento,data_emissao,fonte_sof,empenho_numero',
          id: `eq.${row.documento_habil_id}`,
        }), accessToken));
      }
      const responses = await Promise.all(requests);
      const [empenhos, pares, dhs = []] = await Promise.all(responses.map((response) => response.json()));
      if (!view.isAlive()) return;
      const dh = Array.isArray(dhs) ? dhs[0] : null;
      const pairTitle = tipo === 'OB' ? 'NS paga por esta OB' : 'OB que pagaram esta NS';

      setElementHtml(body, `
        <div class="suape-cp-metric-grid">
          <div class="suape-cp-metric-card metric-highlight">
            <p class="suape-cp-metric-label">Valor no empenho</p>
            <p class="suape-cp-metric-value">${formatCurrency(row.valor ?? 0)}</p>
          </div>
          <div class="suape-cp-metric-card">
            <p class="suape-cp-metric-label">Valor do documento</p>
            <p class="suape-cp-metric-value">${row.valor_documento == null ? '—' : formatCurrency(row.valor_documento)}</p>
          </div>
        </div>

        <div class="suape-cp-info-card">
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">Tipo:</span><span class="suape-cp-info-val">${escapeHtml(tipo)}${row.fase ? ` (${escapeHtml(row.fase)})` : ''}</span></div>
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">Favorecido:</span><span class="suape-cp-info-val">${escapeHtml(row.favorecido_nome || 'Não informado')}</span></div>
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">CPF/CNPJ:</span><span class="suape-cp-info-val font-mono">${escapeHtml(row.favorecido_codigo || '—')}</span></div>
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">Emissão:</span><span class="suape-cp-info-val">${formatDate(row.data_emissao)}</span></div>
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">Empenho:</span><span class="suape-cp-info-val font-mono">${escapeHtml(row.empenho_numero || '—')}</span></div>
          ${row.processo ? `<div class="suape-cp-info-row"><span class="suape-cp-info-key">Processo:</span><span class="suape-cp-info-val font-mono">${escapeHtml(row.processo)}</span></div>` : ''}
          <div class="suape-cp-info-row"><span class="suape-cp-info-key">RP/NP:</span><span class="suape-cp-info-val font-mono">${row.documento_habil_id ? `${escapeHtml(getCondhDisplayNumber(row.documento_habil_id))}${PORTAL_VINCULO_LABELS[row.vinculo_metodo] ? ` (${PORTAL_VINCULO_LABELS[row.vinculo_metodo]})` : ''}` : (PORTAL_UGS_COM_DH.includes(String(row.ug)) ? 'Ainda não ligada' : 'As RP/NP deste campus ainda não estão no SIAGES')}</span></div>
        </div>

        ${row.observacao ? `
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
            <div class="suape-cp-group-header"><span class="suape-cp-group-title">Observação</span></div>
            <p class="suape-cp-entry-desc" style="white-space:pre-wrap;">${escapeHtml(row.observacao)}</p>
          </div>` : ''}

        ${dh ? `
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
            <div class="suape-cp-group-header"><span class="suape-cp-group-title">Documento hábil</span></div>
            <button type="button" class="suape-cp-entry-card suape-cp-portal-doc-dh" style="text-align:left;cursor:pointer;width:100%;">
              <div class="suape-cp-entry-top">
                <span class="suape-cp-entry-title">${escapeHtml(getCondhDisplayNumber(dh.id))}</span>
                <span class="suape-cp-entry-value">${formatCurrency(dh.valor_original ?? dh.valor_pago ?? 0)}</span>
              </div>
              <p class="suape-cp-entry-desc">${escapeHtml(dh.estado || 'Situação não informada')} • Emissão: ${formatDate(dh.data_emissao)} • Abrir detalhes</p>
            </button>
          </div>` : ''}

        <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
          <div class="suape-cp-group-header"><span class="suape-cp-group-title">${pairTitle} (${pares.length})</span></div>
          ${pares.length ? pares.map((par) => `
            <div class="suape-cp-entry-card">
              <div class="suape-cp-entry-top">
                <span class="suape-cp-entry-title">${escapeHtml(par.documento || '')}</span>
                <span class="suape-cp-entry-value">${formatCurrency(par.valor)}</span>
              </div>
              <p class="suape-cp-entry-desc">Emissão: ${formatDate(par.data_emissao)}</p>
            </div>
          `).join('') : `<p class="suape-cp-empty-desc">${tipo === 'OB' ? 'Nenhuma NS pareada com esta OB.' : 'Nenhuma OB pareada com esta NS.'}</p>`}
        </div>

        ${empenhos.length > 1 ? `
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
            <div class="suape-cp-group-header"><span class="suape-cp-group-title">Empenhos deste documento (${empenhos.length})</span></div>
            ${empenhos.map((item) => `
              <div class="suape-cp-entry-card">
                <div class="suape-cp-entry-top">
                  <span class="suape-cp-entry-title">${escapeHtml(item.empenho_numero || '')}</span>
                  <span class="suape-cp-entry-value">${formatCurrency(item.valor ?? item.valor_documento ?? 0)}</span>
                </div>
              </div>
            `).join('')}
          </div>` : ''}
      `);
      body.querySelector('.suape-cp-portal-doc-dh')?.addEventListener('click', () => {
        void openCondhDocumentDetail(dh);
      });
    } catch (error) {
      if (!view.isAlive()) return;
      setElementHtml(body, `
        <div class="suape-cp-empty">
          <p class="suape-cp-empty-title">Não foi possível carregar os detalhes</p>
          <p class="suape-cp-empty-desc">${escapeHtml(error?.message || 'Verifique sua sessão e tente novamente.')}</p>
        </div>
      `);
    }
  }

  // Contrato Detail Modal
  async function openContratoDetail(cont) {
    const view = beginDetailView(`Contrato ${cont.numero}`);
    const body = view.body;

    setElementHtml(body, `
      <div class="suape-cp-empty">
        <div class="suape-cp-spinner"></div>
        <p class="suape-cp-empty-title">Carregando detalhes do contrato...</p>
        <p class="suape-cp-empty-desc">Buscando empenhos, faturas, itens e histórico contratual.</p>
      </div>
    `);

    showDetailView(view);

    let faturas = [];
    let itens = [];
    let empenhosApi = [];
    let historicos = [];

    const sharedDetail = cont.isApi && cont.id
      ? await requestPaletteBackground('get-contract-detail', { contractId: String(cont.id) })
      : null;
    if (sharedDetail?.detail) {
      faturas = sharedDetail.detail.faturas || [];
      itens = sharedDetail.detail.itens || [];
      empenhosApi = sharedDetail.detail.empenhos || [];
      historicos = sharedDetail.detail.historicos || [];
    } else if (cont.isApi && cont.id) {
      try {
        const [faturasRes, itensRes, empenhosRes, historicosRes] = await Promise.allSettled([
          fetchFromSupabase('contratos_api_faturas', `contrato_api_id=eq.${cont.id}&order=data_emissao.desc`),
          fetchFromSupabase('contratos_api_itens', `contrato_api_id=eq.${cont.id}&order=numero_item_compra.asc`),
          fetchFromSupabase('contratos_api_empenhos', `contrato_api_id=eq.${cont.id}&order=data_emissao.desc`),
          fetchFromSupabase('contratos_api_historico', `contrato_api_id=eq.${cont.id}&order=data_assinatura.asc`),
        ]);

        if (faturasRes.status === 'fulfilled') faturas = faturasRes.value || [];
        if (itensRes.status === 'fulfilled') itens = itensRes.value || [];
        if (empenhosRes.status === 'fulfilled') empenhosApi = empenhosRes.value || [];
        if (historicosRes.status === 'fulfilled') historicos = historicosRes.value || [];
      } catch (err) {
        console.warn('Erro ao carregar detalhes extras do contrato', err);
      }
    }

    const campusUasg = cachedCampusUasg || DEFAULT_CAMPUS_UASG;
    const campusEmpenhosApi = empenhosApi.filter(
      (emp) => !emp.unidade_gestora || String(emp.unidade_gestora).trim() === campusUasg,
    );

    const localByShortNe = new Map();
    for (const localEmp of empenhosCache || []) {
      const m = String(localEmp.numero || '').toUpperCase().match(/\d{4}NE\d+/);
      if (m) localByShortNe.set(m[0], localEmp);
    }

    const empenhoRows = campusEmpenhosApi.map((empApi) => {
      const shortKey = String(empApi.numero || '').toUpperCase().match(/\d{4}NE\d+/)?.[0] || String(empApi.numero || '');
      const localMatch = localByShortNe.get(shortKey);
      const isRap = localMatch
        ? localMatch.tipo === 'rap'
        : Number(empApi.rp_inscrito || 0) > 0 || Number(empApi.rp_a_pagar || 0) > 0;
      const valorBase = localMatch
        ? Number(isRap ? (localMatch.rap_inscrito || localMatch.valor || 0) : (localMatch.valor || 0))
        : Number(isRap ? (empApi.rp_inscrito || empApi.valor_empenhado || 0) : (empApi.valor_empenhado || 0));
      const saldo = localMatch
        ? calculateEmpenhoSaldo(localMatch)
        : Number(isRap ? (empApi.rp_a_pagar ?? 0) : (empApi.valor_a_liquidar ?? 0));
      return {
        numero: empApi.numero || shortKey,
        tipo: isRap ? 'RAP' : 'Exercício',
        fonte: localMatch ? 'SIAFI local + Comprasnet' : 'API Comprasnet',
        valor: valorBase,
        saldo: Math.max(0, saldo),
        localEmp: localMatch || null,
      };
    });

    const valorHistorico = historicos.reduce((sum, h) => sum + (Number(h.valor_inicial) || 0), 0);
    const valorTotal = valorHistorico > 0 ? valorHistorico : Number(cont.valor || 0);
    const valorEmpenhadoCampus = campusEmpenhosApi.reduce((sum, e) => sum + (Number(e.valor_empenhado) || 0), 0);
    const saldoALiquidarCampus = empenhoRows.reduce((sum, e) => sum + e.saldo, 0);
    const faturasPendentes = faturas.filter((f) => {
      const sit = String(f.situacao || '').trim().toLowerCase();
      return sit !== 'pago' && sit !== 'siafi apropriado';
    }).length;

    setElementHtml(body, `
      <div class="suape-cp-metric-grid">
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Valor Global</p>
          <p class="suape-cp-metric-value">${formatCurrency(valorTotal)}</p>
        </div>
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Empenhado Campus</p>
          <p class="suape-cp-metric-value">${formatCurrency(valorEmpenhadoCampus)}</p>
        </div>
        <div class="suape-cp-metric-card metric-highlight">
          <p class="suape-cp-metric-label">A Liquidar / Saldo RAP</p>
          <p class="suape-cp-metric-value">${formatCurrency(saldoALiquidarCampus)}</p>
        </div>
        <div class="suape-cp-metric-card">
          <p class="suape-cp-metric-label">Faturas Pendentes</p>
          <p class="suape-cp-metric-value">${faturasPendentes} de ${faturas.length}</p>
        </div>
      </div>

      <div class="suape-cp-info-card">
        <div class="suape-cp-info-row">
          <span class="suape-cp-info-key">Fornecedor:</span>
          <span class="suape-cp-info-val">${escapeHtml(cont.fornecedorNome) || '—'}${cont.fornecedorDocumento ? ` (${escapeHtml(cont.fornecedorDocumento)})` : ''}</span>
        </div>
        <div class="suape-cp-info-row">
          <span class="suape-cp-info-key">Vigência:</span>
          <span class="suape-cp-info-val">${formatDate(cont.vigenciaInicio)} até ${formatDate(cont.vigenciaFim)}</span>
        </div>
        ${cont.processo ? `
          <div class="suape-cp-info-row">
            <span class="suape-cp-info-key">Processo:</span>
            <span class="suape-cp-info-val font-mono">${escapeHtml(cont.processo)}</span>
          </div>
        ` : ''}
        ${cont.objeto ? `
          <div class="suape-cp-info-row" style="flex-direction: column; align-items: flex-start;">
            <span class="suape-cp-info-key">Objeto:</span>
            <span class="suape-cp-info-val" style="text-align: left; margin-top: 4px;">${escapeHtml(cont.objeto)}</span>
          </div>
        ` : ''}
      </div>

      <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 10px; margin-bottom: 6px; flex-wrap: wrap; gap: 6px;">
        <span style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em;">Detalhamento</span>
        <div class="suape-cp-tabs">
          <button type="button" class="suape-cp-tab-btn suape-cp-tab-active" data-tab="empenhos">Empenhos (${empenhoRows.length})</button>
          <button type="button" class="suape-cp-tab-btn" data-tab="faturas">Faturas (${faturas.length})</button>
          <button type="button" class="suape-cp-tab-btn" data-tab="itens">Itens (${itens.length})</button>
          <button type="button" class="suape-cp-tab-btn" data-tab="termos">Termos (${historicos.length})</button>
        </div>
      </div>

      <div id="suape-cp-tab-empenhos-content" style="display: flex; flex-direction: column; gap: 8px;">
        ${empenhoRows.length > 0 ? empenhoRows.map((emp, idx) => `
          <div class="suape-cp-entry-card" data-emp-index="${idx}" style="${emp.localEmp ? 'cursor:pointer;' : ''}">
            <div class="suape-cp-entry-top">
              <span class="suape-cp-entry-title font-mono">${escapeHtml(emp.numero)} <span class="suape-cp-badge">${escapeHtml(emp.tipo)}</span></span>
              <span class="suape-cp-entry-value">${formatCurrency(emp.saldo)}</span>
            </div>
            <p class="suape-cp-entry-desc">
              Empenhado/Base: ${formatCurrency(emp.valor)} • Fonte: ${escapeHtml(emp.fonte)}
            </p>
          </div>
        `).join('') : '<p class="suape-cp-empty-desc" style="text-align: center; padding: 12px;">Nenhum empenho vinculado ao campus.</p>'}
      </div>

      <div id="suape-cp-tab-faturas-content" style="display: none; flex-direction: column; gap: 8px;">
        ${faturas.length > 0 ? faturas.map((f) => {
          const numFatura = f.numero_instrumento_cobranca || f.numero_fatura || f.api_fatura_id || f.id;
          const valFatura = f.valor_liquido ?? f.valor_bruto ?? f.valor_liquidado ?? 0;
          const refLabel = f.mes_referencia && f.ano_referencia ? `${String(f.mes_referencia).padStart(2, '0')}/${f.ano_referencia}` : '';
          return `
            <div class="suape-cp-entry-card">
              <div class="suape-cp-entry-top">
                <span class="suape-cp-entry-title">Fatura ${escapeHtml(numFatura)}</span>
                <span class="suape-cp-entry-value">${formatCurrency(valFatura)}</span>
              </div>
              <p class="suape-cp-entry-desc">
                Emissão: ${formatDate(f.data_emissao)} • Situação: ${escapeHtml(f.situacao || 'Apropriado')}
                ${refLabel ? ` • Ref.: ${escapeHtml(refLabel)}` : ''}
                ${f.data_pagamento ? ` • Pago em: ${formatDate(f.data_pagamento)}` : ''}
              </p>
            </div>
          `;
        }).join('') : '<p class="suape-cp-empty-desc" style="text-align: center; padding: 12px;">Nenhuma fatura associada na API.</p>'}
      </div>

      <div id="suape-cp-tab-itens-content" style="display: none; flex-direction: column; gap: 8px;">
        ${itens.length > 0 ? itens.map((it) => {
          const numItem = it.numero_item_compra || it.numero_item || it.api_item_id || '';
          const descItem = [it.catmatseritem_id, it.descricao_complementar, it.descricao].filter(Boolean).join(' - ') || 'Item do Contrato';
          return `
            <div class="suape-cp-entry-card">
              <div class="suape-cp-entry-top">
                <span class="suape-cp-entry-title">Item ${escapeHtml(numItem)} • ${escapeHtml(descItem)}</span>
                <span class="suape-cp-entry-value">${formatCurrency(it.valor_total || (Number(it.quantidade || 0) * Number(it.valor_unitario || 0)))}</span>
              </div>
              <p class="suape-cp-entry-desc">
                Qtd. ${formatNumber(it.quantidade)} | Unitário ${formatCurrency(it.valor_unitario || 0)}
              </p>
            </div>
          `;
        }).join('') : '<p class="suape-cp-empty-desc" style="text-align: center; padding: 12px;">Nenhum item discriminado na API.</p>'}
      </div>

      <div id="suape-cp-tab-termos-content" style="display: none; flex-direction: column; gap: 8px;">
        ${historicos.length > 0 ? historicos.map((h) => `
          <div class="suape-cp-entry-card">
            <div class="suape-cp-entry-top">
              <span class="suape-cp-entry-title">${escapeHtml(h.tipo || 'Termo')}${h.numero ? ` — ${escapeHtml(h.numero)}` : ''}</span>
              <span class="suape-cp-entry-value">${formatCurrency(h.novo_valor_global || h.valor_inicial || h.valor_global || 0)}</span>
            </div>
            <p class="suape-cp-entry-desc">
              Assinatura: ${formatDate(h.data_assinatura)} • Vigência: ${formatDate(h.vigencia_inicio)} a ${formatDate(h.vigencia_fim)}
              ${h.observacao ? ` • ${escapeHtml(h.observacao)}` : ''}
            </p>
          </div>
        `).join('') : '<p class="suape-cp-empty-desc" style="text-align: center; padding: 12px;">Nenhum termo de histórico sincronizado.</p>'}
      </div>
    `);

    // Tab switcher events
    const tabs = ['empenhos', 'faturas', 'itens', 'termos'];
    tabs.forEach((tabId) => {
      const btn = body.querySelector(`[data-tab="${tabId}"]`);
      btn?.addEventListener('click', () => {
        tabs.forEach((otherId) => {
          const otherBtn = body.querySelector(`[data-tab="${otherId}"]`);
          const otherContent = body.querySelector(`#suape-cp-tab-${otherId}-content`);
          if (otherBtn) otherBtn.classList.toggle('suape-cp-tab-active', otherId === tabId);
          if (otherContent) otherContent.style.display = otherId === tabId ? 'flex' : 'none';
        });
      });
    });

    body.querySelectorAll('[data-emp-index]').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = Number(card.getAttribute('data-emp-index'));
        const row = empenhoRows[idx];
        if (row?.localEmp) {
          openEmpenhoDetail(row.localEmp);
        }
      });
    });
  }

  function closeDetailModal() {
    clearInterval(solrecfinDayTimer);
    if (detailOverlayEl) detailOverlayEl.classList.remove('suape-cp-visible');
  }

  function openPalette(localCommand = '') {
    if (commandPaletteDisposed) return;
    if (globalThis.SiagesSiafiEvidence?.isRunning()) {
      globalThis.SiagesSiafiEvidence.show();
      return;
    }
    paletteReturnFocus = document.activeElement;
    if (paletteReturnFocus && /^(?:IFRAME|EMBED|OBJECT)$/i.test(String(paletteReturnFocus.tagName || ''))) {
      try { paletteReturnFocus.blur?.(); } catch (_) {}
      try { window.focus?.(); } catch (_) {}
    }
    createPaletteDOM();
    if (!overlayEl || !inputEl) return;
    reportPaletteUsage('palette_open');
    if (IS_SIAFI_PAGE || localCommand) {
      activeScope = 'all';
      overlayEl.querySelectorAll('.suape-cp-chip').forEach(chip => chip.classList.toggle('suape-cp-chip-active', chip.dataset.scope === 'all'));
    }
    applyPaletteTheme(currentPaletteTheme);
    updateProcessChip();
    overlayEl.classList.add('suape-cp-visible');
    resetCondhSearch();
    resetPortalDocSearch();
    resetComprarSearch();
    inputEl.value = localCommand;
    const procId = getCurrentProcessId();
    if (procId) {
      inputEl.placeholder = 'Digite um atalho (ex: up, enc, encs), NE, contrato ou módulo...';
    } else {
      inputEl.placeholder = 'Digite um comando, NE, contrato, fornecedor ou módulo...';
    }
    selectedIndex = 0;
    renderResults();
    updateSaveSearchButton();
    void loadSavedSearches().then((changed) => {
      if (changed && !commandPaletteDisposed && overlayEl?.classList.contains('suape-cp-visible') && !(inputEl?.value || '').trim()) renderResults();
    });
    if (!IS_SIAFI_PAGE && !localCommand) loadData(false);
    // Relê os atalhos do popup a cada abertura, sem depender só do aviso de mudança do Chrome.
    void loadUserPreferences().then((loaded) => {
      if (loaded && !commandPaletteDisposed && overlayEl?.classList.contains('suape-cp-visible')) renderResults();
    });

    // Garantir foco imediato e em frames subsequentes
    inputEl.focus();
    requestAnimationFrame(() => {
      if (commandPaletteDisposed || !overlayEl?.classList.contains('suape-cp-visible')) return;
      inputEl.focus();
      inputEl.select();
    });
    setTimeout(() => {
      if (!commandPaletteDisposed && overlayEl?.classList.contains('suape-cp-visible') && document.activeElement !== inputEl) {
        inputEl.focus();
      }
    }, 20);
    setTimeout(() => {
      if (!commandPaletteDisposed && overlayEl?.classList.contains('suape-cp-visible') && document.activeElement !== inputEl) {
        inputEl.focus();
      }
    }, 80);
  }

  function closePalette() {
    const wasVisible = overlayEl?.classList.contains('suape-cp-visible');
    if (wasVisible) rememberLastSearch();
    if (overlayEl) overlayEl.classList.remove('suape-cp-visible');
    closeDetailModal();
    if (wasVisible) {
      const returnTarget = paletteReturnFocus;
      paletteReturnFocus = null;
      if (isEmbeddedPdfElement(returnTarget)) {
        focusHostBodyWithoutScroll();
      } else if (returnTarget?.isConnected) {
        try { returnTarget.focus(); } catch (_) {}
      }
    }
  }

  function togglePalette() {
    if (overlayEl && overlayEl.classList.contains('suape-cp-visible')) {
      closePalette();
    } else {
      openPalette();
    }
  }

  let lastHandledKeydownEvent = null;
  let lastShortcutHandledAt = 0;
  let dispatchingNativeShortcut = false;

  function handleExternalPaletteToggle(action = 'toggle-command-palette') {
    if (commandPaletteDisposed) return false;
    if (action === 'close-command-palette') {
      if (detailOverlayEl?.classList.contains('suape-cp-visible')) {
        closeDetailModal();
      } else if (overlayEl?.classList.contains('suape-cp-visible')) {
        closePalette();
      }
      return true;
    }

    const now = Date.now();
    if (now - lastShortcutHandledAt < 180) {
      return true;
    }
    lastShortcutHandledAt = now;

    if (IS_SIAGES_PAGE) {
      if (overlayEl?.classList.contains('suape-cp-visible') || detailOverlayEl?.classList.contains('suape-cp-visible')) {
        closePalette();
        return true;
      }
      dispatchingNativeShortcut = true;
      try {
        document.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'k',
          code: 'KeyK',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }));
      } finally {
        dispatchingNativeShortcut = false;
      }
      return true;
    }

    togglePalette();
    return true;
  }

  // Global keydown listener com fase de captura na window e no document para precedência imediata
  const commandPaletteKeydown = (e) => {
    if (commandPaletteDisposed || dispatchingNativeShortcut) return;
    if (e === lastHandledKeydownEvent) return;
    lastHandledKeydownEvent = e;

    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) {
      // SIAGES owns the normal palette. The extension takes over only the
      // local solrecfin command, after the native dialog has closed.
      if (IS_SIAGES_PAGE) {
        if (overlayEl?.classList.contains('suape-cp-visible') || detailOverlayEl?.classList.contains('suape-cp-visible')) {
          e.preventDefault(); e.stopPropagation(); closePalette();
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      lastShortcutHandledAt = Date.now();
      togglePalette();
    } else if (e.key === 'Escape') {
      if (detailOverlayEl?.classList.contains('suape-cp-visible')) {
        e.preventDefault();
        closeDetailModal();
      } else if (overlayEl?.classList.contains('suape-cp-visible')) {
        e.preventDefault();
        closePalette();
      }
    }
  };
  window.addEventListener('keydown', commandPaletteKeydown, true);
  document.addEventListener('keydown', commandPaletteKeydown, true);

  const windowMessageListener = (event) => {
    if (commandPaletteDisposed) return;
    const data = event?.data;
    if (!data || data.source !== COMMAND_PALETTE_SOURCE) return;
    if (data.action === 'toggle-command-palette' || data.action === 'close-command-palette') {
      handleExternalPaletteToggle(data.action);
    }
  };
  window.addEventListener('message', windowMessageListener);

  const runtimeMessageListener = (message, _sender, sendResponse) => {
    if (commandPaletteDisposed) return undefined;
    const isPaletteMsg =
      (message?.source === COMMAND_PALETTE_SOURCE && ['toggle-command-palette', 'open-command-palette', 'close-command-palette'].includes(message.action))
      || message?.action === 'toggle-command-palette'
      || message?.action === 'open-command-palette';
    if (!isPaletteMsg) return undefined;
    const normalizedAction = message.action === 'close-command-palette'
      ? 'close-command-palette'
      : 'toggle-command-palette';
    const ok = handleExternalPaletteToggle(normalizedAction);
    if (typeof sendResponse === 'function') sendResponse({ ok });
    return undefined;
  };
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.addListener) {
      chrome.runtime.onMessage.addListener(runtimeMessageListener);
    }
  } catch (_) {}

  // A paleta nativa do SIAGES não tem os comandos que só existem na extensão. Ao digitar um deles,
  // a extensão fecha a nativa e abre a sua paleta com o mesmo texto, para seguir a busca ali.
  const EXTENSION_ONLY_NATIVE_HANDOFF = /^(?:comprar|cr[eé]ditos?|desc|descentraliza\S*|ativ|atividades?)\s/i;
  function nativeHandoffCommand(value) {
    const text = String(value || '').replace(/^\s+/, '');
    if (text.trim().toLowerCase() === 'solrecfin') return 'solrecfin';
    if (/^(?:buscas?\s+salvas|salvas)$/i.test(text.trim())) return SAVED_SEARCHES_HANDOFF;
    return EXTENSION_ONLY_NATIVE_HANDOFF.test(text) ? text : '';
  }
  const nativeSolrecfinInput = event => {
    if (!IS_SIAGES_PAGE || !event.target.matches?.('[cmdk-input]') || !event.target.closest('[role="dialog"]')) return;
    const command = nativeHandoffCommand(event.target.value);
    if (!command) return;
    event.target.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', code:'Escape', bubbles:true, cancelable:true }));
    clearTimeout(solrecfinNativeTimer);
    solrecfinNativeTimer = setTimeout(() => {
      if (command === SAVED_SEARCHES_HANDOFF) {
        openPalette();
        return;
      }
      openPalette(command);
      if (command !== 'solrecfin') void loadData(false);
      if (inputEl && command !== 'solrecfin') {
        // Cursor no fim, sem selecionar, para a pessoa continuar digitando o termo.
        requestAnimationFrame(() => {
          try { inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length); } catch (_) {}
        });
      }
    }, 0);
  };
  if (IS_SIAGES_PAGE) document.addEventListener('input', nativeSolrecfinInput);

  // No SIAGES o Ctrl+K abre a paleta do site, que não conhece as buscas salvas da extensão: a faixa
  // abaixo é colocada acima da lista do site enquanto o campo está vazio.
  const NATIVE_SAVED_ID = 'suape-native-saved-searches';
  let nativeSavedObserver = null;

  function syncNativeSavedVisibility() {
    const block = document.getElementById(NATIVE_SAVED_ID);
    if (!block) return;
    const input = block.closest('[role="dialog"]')?.querySelector('[cmdk-input]');
    block.hidden = !savedSearchesCache.length || Boolean(input?.value.trim());
  }

  function openSavedSearchFromNative(entry, input) {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    clearTimeout(solrecfinNativeTimer);
    solrecfinNativeTimer = setTimeout(() => {
      openPalette();
      restoreSavedSearch(entry);
    }, 0);
  }

  function renderNativeSavedSearches(block, input) {
    const title = document.createElement('span');
    title.className = 'suape-native-saved-title';
    title.textContent = 'Buscas salvas';
    block.replaceChildren(title, ...savedSearchesCache.map((entry) => {
      const item = document.createElement('span');
      item.className = 'suape-native-saved-item';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'suape-native-saved-open';
      const scopeLabel = SAVED_SCOPE_LABELS[entry.scope] || '';
      open.textContent = scopeLabel ? `${entry.query} (${scopeLabel})` : entry.query;
      open.title = `Refazer a busca: ${entry.query}`;
      open.addEventListener('click', () => openSavedSearchFromNative(entry, input));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'suape-native-saved-remove';
      remove.textContent = '×';
      remove.title = 'Tirar das buscas salvas';
      remove.setAttribute('aria-label', `Tirar ${entry.query} das buscas salvas`);
      remove.addEventListener('click', () => {
        const key = savedSearchKey(entry);
        savedSearchesCache = savedSearchesCache.filter((saved) => savedSearchKey(saved) !== key);
        writePaletteStorage({ [SAVED_SEARCHES_STORAGE_KEY]: savedSearchesCache });
        renderNativeSavedSearches(block, input);
        input.focus();
      });
      item.append(open, remove);
      return item;
    }));
    syncNativeSavedVisibility();
  }

  async function attachNativeSavedSearches(dialog) {
    const input = dialog.querySelector('[cmdk-input]');
    if (!input) return;
    await loadSavedSearches();
    const list = dialog.querySelector('[cmdk-list]');
    if (commandPaletteDisposed || !list || !dialog.isConnected || dialog.querySelector(`#${NATIVE_SAVED_ID}`)) return;
    const block = document.createElement('div');
    block.id = NATIVE_SAVED_ID;
    block.setAttribute('role', 'group');
    block.setAttribute('aria-label', 'Buscas salvas');
    // Sem isto, o Enter num botão da faixa abriria o item selecionado na lista do site.
    block.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); });
    list.before(block);
    renderNativeSavedSearches(block, input);
    // O "X" do site limpa o campo sem disparar o evento input.
    dialog.addEventListener('click', () => setTimeout(syncNativeSavedVisibility, 0));
  }

  if (IS_SIAGES_PAGE) {
    document.addEventListener('input', syncNativeSavedVisibility);
    nativeSavedObserver = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return;
        const dialog = node.matches('[role="dialog"]') ? node : node.querySelector('[role="dialog"]');
        if (dialog) void attachNativeSavedSearches(dialog);
      }));
    });
    nativeSavedObserver.observe(document.body, { childList: true });
  }

  function initProcessBoxIdBadges() {
    if (!IS_SUAP_PAGE || commandPaletteDisposed) return;

    function injectBadges() {
      if (commandPaletteDisposed) return;
      const processLinks = document.querySelectorAll('a[href*="/processo_eletronico/processo/"]');
      processLinks.forEach((link) => {
        const href = link.getAttribute('href') || '';
        const match = href.match(/\/processo_eletronico\/processo\/(\d+)\/?(?:[?#]|$)/);
        if (!match) return;

        const processId = match[1];

        if (link.dataset.suapeBadgeInjected) return;
        if (link.parentElement && link.parentElement.querySelector(`.suape-process-id-badge[data-process-id="${processId}"]`)) {
          link.dataset.suapeBadgeInjected = 'true';
          return;
        }
        link.dataset.suapeBadgeInjected = 'true';

        const badge = document.createElement('span');
        badge.className = 'suape-process-id-badge';
        badge.dataset.processId = processId;
        badge.setAttribute('role', 'button');
        badge.setAttribute('tabindex', '0');
        badge.title = `ID SUAP: ${processId}\n• Clique para copiar\n• Alt+Clique para Upload com automação\n• Use "up ${processId}" ou "enc ${processId}" no Ctrl+K`;
        setElementHtml(badge, `<span class="suape-badge-hash">#</span><span class="suape-badge-num">${processId}</span>`);

        badge.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();

          if (e.altKey) {
            const uploadData = buildUploadAutomationData(processId);
            persistUploadAutomation(uploadData.payload);
            let targetUrl = uploadData.url;
            const flowToken = buildFlowToken('command:upload', { processId });
            if (flowToken) targetUrl = appendFlowToUrl(targetUrl, flowToken);
            if (e.ctrlKey || e.metaKey) {
              const fullUrl = targetUrl.startsWith('/') ? `${SUAP_APP_URL}${targetUrl}` : targetUrl;
              window.open(fullUrl, '_blank');
            } else {
              stageSuapFlowLaunch(targetUrl, flowToken, false);
              window.location.href = targetUrl;
            }
            return;
          }

          let copied = false;
          try {
            if (navigator?.clipboard?.writeText) {
              await navigator.clipboard.writeText(processId);
              copied = true;
            }
          } catch (_) {}

          if (!copied) {
            try {
              const ta = document.createElement('textarea');
              ta.value = processId;
              ta.style.position = 'fixed';
              ta.style.opacity = '0';
              document.body.appendChild(ta);
              ta.select();
              document.execCommand('copy');
              document.body.removeChild(ta);
              copied = true;
            } catch (_) {}
          }

          const prevHtml = badge.innerHTML;
          setElementHtml(badge, `<span class="suape-badge-copied-icon">✓</span> Copiado!`);
          badge.classList.add('suape-badge-copied');
          setTimeout(() => {
            setElementHtml(badge, prevHtml);
            badge.classList.remove('suape-badge-copied');
          }, 1400);
        });

        badge.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            badge.click();
          }
        });

        link.insertAdjacentElement('beforebegin', badge);
      });
    }

    injectBadges();

    try {
      if (typeof chrome !== 'undefined' && chrome?.storage?.local?.get) {
        chrome.storage.local.get(['suape_active_processes', 'suape_recent_processes'], (stored) => {
          const active = stored?.suape_active_processes || {};
          const recent = stored?.suape_recent_processes || [];
          const syncedIds = new Set();
          Object.values(active).forEach((p) => { if (p?.suapId) syncedIds.add(String(p.suapId)); });
          recent.forEach((p) => { if (p?.suapId) syncedIds.add(String(p.suapId)); });

          document.querySelectorAll('.suape-process-id-badge').forEach((b) => {
            const id = b.dataset.processId;
            if (syncedIds.has(id)) {
              b.classList.add('suape-badge-synced');
              if (!b.title.includes('SIAGES')) {
                b.title += '\n• Processo sincronizado com o SIAGES';
              }
            }
          });
        });
      }
    } catch (_) {}

    let debounceTimer = null;
    const observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(injectBadges, 200);
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    const priorCleanup=processBadgesCleanup;
    processBadgesCleanup=()=>{priorCleanup();observer.disconnect();clearTimeout(debounceTimer);};
  }

  void readStoredCampusUasg();
  const storageChangeListener = (changes, areaName) => {
    if (commandPaletteDisposed || areaName !== 'local') return;
    const campusChanged = Boolean(changes[USER_CAMPUS_STORAGE_KEY]);
    const sessionChanged = Boolean(changes['siages-extension-session']);
    if (!campusChanged && !sessionChanged) return;
    if (campusChanged) {
      cachedCampusUasg = normalizeCampusUasg(changes[USER_CAMPUS_STORAGE_KEY].newValue);
    } else if (sessionChanged) {
      const nextSessionCampus = changes['siages-extension-session']?.newValue?.campusUasg;
      if (nextSessionCampus) cachedCampusUasg = normalizeCampusUasg(nextSessionCampus);
    }
    empenhosCache = null;
    contratosCache = null;
    loadedCampusUasg = null;
    if (overlayEl?.classList.contains('suape-cp-visible')) {
      void loadData(true);
    }
  };
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.addListener) {
      chrome.storage.onChanged.addListener(storageChangeListener);
    }
  } catch (_) {}
  // Atalhos e modelos editados no popup valem na hora, sem recarregar a página.
  const userPreferencesChangeListener = (changes, areaName) => {
    if (commandPaletteDisposed || areaName !== 'sync' || !userPreferencesApi) return;
    const change = changes?.[userPreferencesApi.STORAGE_KEY];
    if (change) userPreferences = userPreferencesApi.normalize(change.newValue);
    const flowsChange = flowsApi ? changes?.[flowsApi.STORAGE_KEY] : null;
    if (flowsChange?.newValue) flowsState = flowsApi.normalizeState(flowsChange.newValue);
  };
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.addListener) {
      chrome.storage.onChanged.addListener(userPreferencesChangeListener);
    }
  } catch (_) {}

  solrecfinReady = readSolrecfinStorage().then(entries => {
    solrecfinEntries = retainSolrecfinHistory(entries);
  }).catch(() => { solrecfinEntries = []; });
  const solrecfinCaptureListener = event => {
    if (!IS_SIAFI_PAGE) return;
    const record = event?.detail?.record || event?.detail;
    const savePromise = record
      ? rememberSolrecfinCapture(record).then(result => {
        if (result?.skipped === 'reitoria') showProcessSyncNotice('NP da Reitoria (UG 158155): não entra no solrecfin.');
      }).catch(() => {
        showProcessSyncNotice('Não foi possível salvar a captura no solrecfin.');
      })
      : Promise.resolve();
    if (pendingSiafiChain?.mode === 'after-capture') {
      const next = pendingSiafiChain;
      pendingSiafiChain = null;
      hideFlowBanner();
      void savePromise.then(() => {
        if (!commandPaletteDisposed) {
          void executeChainedAction(next.nextRef, { steps: next.steps, flow: next.flow || null });
        }
      });
    }
  };
  window.addEventListener('siages-siafi-capture-complete', solrecfinCaptureListener);

  const siafiDeductionFilledListener = () => {
    if (!IS_SIAFI_PAGE || !pendingSiafiChain || pendingSiafiChain.mode !== 'awaiting-deduction-fill') return;
    pendingSiafiChain.mode = 'awaiting-siafi-confirm';
  };
  const siafiConfirmClickListener = (event) => {
    if (!IS_SIAFI_PAGE || pendingSiafiChain?.mode !== 'awaiting-siafi-confirm') return;
    const target = event.target?.closest?.('button, input[type="submit"], input[type="button"], a[role="button"]');
    if (!target || target.closest(`#suape-cp-overlay, #${FLOW_BANNER_ID}, [id^="siages-"]`)) return;
    const label = `${target.textContent || ''} ${target.value || ''} ${target.title || ''}`.trim().toLowerCase();
    if (/(confirmar|registrar|salvar|gravar|concluir)/.test(label)) {
      watchSiafiConfirmOutcome();
    } else if (/(cancelar|voltar)/.test(label)) {
      pendingSiafiChain = null;
      clearInterval(siafiConfirmPollTimer);
      siafiConfirmPollTimer = null;
      hideFlowBanner();
    }
  };
  if (IS_SIAFI_PAGE) {
    window.addEventListener('siages-siafi-deduction-filled', siafiDeductionFilledListener);
    document.addEventListener('click', siafiConfirmClickListener, true);
  }

  const printupUploadListener = (event) => {
    if (!IS_SUAP_PAGE || commandPaletteDisposed) return;
    void userPreferencesReady.then(() => {
      if (!commandPaletteDisposed) armPrintupUploadFlow(event?.detail?.suapId || '');
    });
  };
  const flowHashChangeListener = () => {
    if (IS_SUAP_PAGE && !commandPaletteDisposed) void initSuapFlowChain();
  };
  const initSuapFlowDomListener = () => {
    void initSuapFlowChain();
  };
  if (IS_SUAP_PAGE) {
    window.addEventListener('siages-printup-upload-detected', printupUploadListener);
    window.addEventListener('hashchange', flowHashChangeListener);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initSuapFlowDomListener, { once: true });
    } else {
      void initSuapFlowChain();
    }
  }

  pdfFocusGuardCleanup = installEmbeddedPdfFocusGuard();

  // No SUAP a consulta antecipada preserva a resposta imediata da paleta atual.
  // Em sites comuns, os dados do SIAGES so sao carregados quando o usuario abre a paleta.
  if (IS_SUAP_PAGE) {
    if (typeof requestIdleCallback !== 'undefined') {
      requestIdleCallback(() => {
        loadData(false);
        initProcessBoxIdBadges();
      });
    } else {
      setTimeout(() => {
        loadData(false);
        initProcessBoxIdBadges();
      }, 500);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initProcessBoxIdBadges);
    } else {
      initProcessBoxIdBadges();
    }
  }

  function consumeOpenPaletteHash() {
    try {
      const hash = String(window.location.hash || '');
      if (!/(?:^|[#&])siagesOpenPalette=1(?:&|$)/.test(hash)) return false;
      const cleanedParams = new URLSearchParams(hash.replace(/^#/, ''));
      cleanedParams.delete('siagesOpenPalette');
      const nextHash = cleanedParams.toString();
      const nextUrl = `${window.location.pathname || '/'}${window.location.search || ''}${nextHash ? `#${nextHash}` : ''}`;
      window.history?.replaceState?.(null, document.title || '', nextUrl);
      return true;
    } catch (_) {
      return false;
    }
  }

  const openFromHash = () => {
    if (!commandPaletteDisposed) openPalette();
  };
  if (consumeOpenPaletteHash()) {
    if (document.readyState === 'loading' && !document.body && !document.documentElement) {
      document.addEventListener('DOMContentLoaded', openFromHash, { once: true });
    } else {
      openFromHash();
    }
  }

  // Expor utilitários para testes unitários
  if (typeof window !== 'undefined') {
    window.__suapeInitProcessBoxIdBadges = initProcessBoxIdBadges;
    window.__suapeParseExplicitProcessQuery = parseExplicitProcessQuery;
    window.__suapeBuildUploadAutomationData = buildUploadAutomationData;
    window.__suapePersistUploadAutomation = persistUploadAutomation;
    window.__suapeFlowChain = {
      buildFlowToken,
      appendFlowToUrl,
      consumeFlowHash,
      resolveSourceRefForResult,
      executeChainedAction,
      armCurrentSuapForm,
      initSuapFlowChain,
      cancelActiveFlow,
      groupDespachoAcao,
      getPendingSiafiChain: () => pendingSiafiChain,
    };
    window.__suapeSolrecfin = { buildEntry: buildSolrecfinEntry, aggregate: aggregateSolrecfinEntries, parseCents: solrecfinMoneyToCents,
      formatCopyValue: solrecfinFormatCopyValue,
      getEntries: () => solrecfinEntries, day: solrecfinDay, days: solrecfinDays, retain: retainSolrecfinHistory,
      remember: rememberSolrecfinCapture, show: () => { createPaletteDOM(); openSolrecfinDetail(); },
      months: solrecfinMonths, reportRows: solrecfinReportRows, reportSummary: solrecfinReportSummary, reportCsv: solrecfinReportCsv,
      showReport: month => { createPaletteDOM(); openSolrecfinReport(month); },
      destroy: () => {
        commandPaletteDisposed = true;
        suapPaletteThemeWatcherDispose?.();
        suapPaletteThemeWatcherDispose = null;
        activeSuapFlow = null;
        pendingSiafiChain = null;
        clearInterval(siafiConfirmPollTimer);
        siafiConfirmPollTimer = null;
        if (activeSuapFlowSubmitCleanup) {
          activeSuapFlowSubmitCleanup();
          activeSuapFlowSubmitCleanup = null;
        }
        hideFlowBanner();
        processBadgesCleanup();
        pdfFocusGuardCleanup();
        closePalette();
        clearInterval(solrecfinDayTimer);
        clearTimeout(solrecfinNativeTimer);
        clearTimeout(comprarDebounceTimer);
        window.removeEventListener('keydown', commandPaletteKeydown, true);
        document.removeEventListener('keydown', commandPaletteKeydown, true);
        window.removeEventListener('message', windowMessageListener);
        document.removeEventListener('input', nativeSolrecfinInput);
        document.removeEventListener('input', syncNativeSavedVisibility);
        nativeSavedObserver?.disconnect();
        document.getElementById(NATIVE_SAVED_ID)?.remove();
        document.removeEventListener('DOMContentLoaded', initProcessBoxIdBadges);
        document.removeEventListener('DOMContentLoaded', openFromHash);
        document.removeEventListener('DOMContentLoaded', initSuapFlowDomListener);
        window.removeEventListener('siages-siafi-capture-complete', solrecfinCaptureListener);
        window.removeEventListener('siages-siafi-deduction-filled', siafiDeductionFilledListener);
        document.removeEventListener('click', siafiConfirmClickListener, true);
        window.removeEventListener('siages-printup-upload-detected', printupUploadListener);
        window.removeEventListener('hashchange', flowHashChangeListener);
        try { chrome?.runtime?.onMessage?.removeListener?.(runtimeMessageListener); } catch (_) {}
        try { chrome?.storage?.onChanged?.removeListener?.(storageChangeListener); } catch (_) {}
        try { chrome?.storage?.onChanged?.removeListener?.(userPreferencesChangeListener); } catch (_) {}
      } };
  }

  function showProcessSyncNotice(message) {
    document.getElementById('suape-process-sync-notice')?.remove();
    const notice = document.createElement('div');
    notice.id = 'suape-process-sync-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = message;
    Object.assign(notice.style, {
      position: 'fixed',
      zIndex: '2147483647',
      right: '20px',
      bottom: '20px',
      maxWidth: 'min(420px, calc(100vw - 40px))',
      padding: '12px 16px',
      borderRadius: '10px',
      background: '#064e3b',
      color: '#ecfdf5',
      boxShadow: '0 10px 30px rgba(15, 23, 42, .28)',
      font: '500 13px/1.45 system-ui, sans-serif',
    });
    document.body.appendChild(notice);
    window.setTimeout(() => notice.remove(), 7000);
    return notice;
  }
})();
