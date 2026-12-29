(function () {
  'use strict';
  if (window.top !== window || window.__siagesSiafiEvidenceLoaded) return;
  window.__siagesSiafiEvidenceLoaded = true;
  const core = globalThis.SiagesSiafiEvidenceCore;
  const ID = 'siages-siafi-evidence';
  let toolbar, running = false, cancelled = false, lastRecord = null;
  let pageCount = 0;
  let uploadMode = false, uploadGeneration = 0;
  let objectUrls = [];
  let returnFocus = null;
  let auditInventoryCache = null;
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const byId = id => document.getElementById(id);
  const root = () => byId(core.TABS);
  const status = message => { if (toolbar) toolbar.querySelector('[role="status"]').textContent = message; };
  const modal = () => {
    const element = byId(`${core.FORM}:modalPredocContainer`);
    return core.visible(element) ? element : null;
  };
  const loading = () => core.visible(byId('mpStatusContainer'));
  function check() {
    if (cancelled) throw new Error('Captura cancelada.');
    if (document.visibilityState === 'hidden') throw new Error('A aba SIAFI deixou de estar visível. Volte a ela e repita a captura.');
    if (!root()) throw new Error('O documento SIAFI foi fechado ou a sessão expirou.');
    if (lastRecord && JSON.stringify(core.documentIdentity(document)) !== JSON.stringify(lastRecord.document)) throw new Error('O documento mudou durante a captura. Repita no DH correto.');
  }
  async function until(predicate, message, checkCancellation = true) {
    const start = Date.now(); let stable = 0;
    while (Date.now() - start < 20000) {
      if (checkCancellation) check();
      if (predicate() && !loading()) { if (++stable >= 3) return; } else stable = 0;
      await delay(120);
    }
    throw new Error(message);
  }
  async function selectTab(id, restoring = false) {
    if (restoring) await until(() => !loading(), 'O SIAFI não terminou a operação em andamento.', false);
    const element = byId(id);
    if (!element) throw new Error('A aba esperada não está mais disponível.');
    if (!core.active(element)) {
      if (element.disabled) throw new Error(`A aba ${element.value} está desabilitada.`);
      // Only these read/navigation actions can bypass the pending pre-doc alert.
      window.__siagesSiafiEvidenceNavigation = element;
      try { element.click(); } finally { window.__siagesSiafiEvidenceNavigation = null; }
    }
    await until(() => core.active(byId(id)), 'O SIAFI não concluiu a troca de aba.', !restoring);
  }
  function pendingEdits() {
    return Array.from(document.querySelectorAll(`[id^="${core.FORM}:"]`)).some(element =>
      element.matches('input,button') && !element.disabled && core.visible(element) &&
      (/btnConfirmarDadosBasicos$|_painel_confirmar$/.test(element.id)));
  }
  async function expandDetails() {
    const changed = [];
    for (const element of Array.from(root().querySelectorAll('[id$=":panelCollapse"].closed'))) {
      if (core.visible(element)) { element.click(); changed.push({ id: element.id, kind: 'item' }); }
    }
    for (const element of Array.from(root().querySelectorAll('.rich-stglpanel-header'))) {
      const body = byId(element.id.replace(/_header$/, '_body'));
      if (core.visible(element) && body && !core.visible(body)) { element.click(); changed.push({ id: element.id, kind: 'total' }); }
    }
    await delay(180);
    return () => { for (const entry of changed.reverse()) byId(entry.id)?.click(); };
  }
  function unscroll(element) {
    const changes = [];
    const expanded = new WeakSet();
    // RichFaces pre-docs and long lists have their own scroll area.
    // Revisit ancestors after expanding children: RichFaces nests fixed-height
    // overflow:hidden containers around divScrollDados.
    for (let pass = 0; pass < 6; pass++) {
      let count = 0;
      for (const candidate of [element, ...element.querySelectorAll('div,table,td')]) {
        const style = getComputedStyle(candidate);
        if (!expanded.has(candidate) && core.visible(candidate) && (candidate === element || candidate.id === 'divScrollDados' ||
          (/(auto|scroll|hidden)/.test(style.overflowY) && candidate.scrollHeight > candidate.clientHeight + 2))) {
          changes.push({ element: candidate, style: candidate.getAttribute('style'), top: candidate.scrollTop });
          expanded.add(candidate); count++;
          candidate.style.setProperty('height', 'auto', 'important');
          candidate.style.setProperty('max-height', 'none', 'important');
          candidate.style.setProperty('overflow', 'visible', 'important');
        }
      }
      if (!count) break;
    }
    return () => changes.reverse().forEach(change => {
      if (change.style === null) change.element.removeAttribute('style'); else change.element.setAttribute('style', change.style);
      change.element.scrollTop = change.top;
    });
  }
  const imageFrom = url => new Promise((resolve, reject) => {
    const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(new Error('Falha ao ler a captura do navegador.')); image.src = url;
  });
  function jpegPage(canvas, title) {
    const raw = atob(canvas.toDataURL('image/jpeg', 0.84).split(',')[1]);
    return { title, width: canvas.width, height: canvas.height, jpeg: Uint8Array.from(raw, character => character.charCodeAt(0)) };
  }
  async function screenshotPages(element, title, pages) {
    const restoreLayout = unscroll(element);
    const before = { x: scrollX, y: scrollY };
    const captureStyle = element.getAttribute('style');
    let fixed = false;
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      if (getComputedStyle(ancestor).position === 'fixed') { fixed = true; break; }
    }
    const barVisibility = toolbar?.style.visibility;
    if (toolbar) toolbar.style.visibility = 'hidden';
    try {
      // RichFaces puts the pre-doc inside a zero-height fixed wrapper and locks
      // body scrolling. Move the real modal between tiles; window.scrollTo
      // cannot expose its lower fields. Keep its original width and restore all
      // inline styles before returning to SIAFI.
      if (fixed) {
        const width = element.getBoundingClientRect().width;
        for (const [property, value] of Object.entries({ position: 'fixed', width: `${width}px`, 'box-sizing': 'border-box', left: '16px', top: '16px', right: 'auto', bottom: 'auto', margin: '0' })) {
          element.style.setProperty(property, value, 'important');
        }
      }
      await delay(180);
      const rect = element.getBoundingClientRect();
      const bounds = { x: Math.max(0, rect.left + scrollX), y: Math.max(0, rect.top + scrollY), width: rect.width, height: rect.height };
      const viewport = { width: document.documentElement.clientWidth || innerWidth, height: document.documentElement.clientHeight || innerHeight };
      if (bounds.width <= 0 || bounds.height <= 0) throw new Error('A tela do SIAFI não está disponível para captura.');
      // Leave a small overlap so a line crossing a viewport boundary stays legible.
      const tileWidth = Math.max(1, viewport.width - 32), tileHeight = Math.max(1, viewport.height - 64);
      const total = Math.ceil(bounds.width / tileWidth) * Math.ceil(bounds.height / tileHeight);
      if (pageCount + total > 160) throw new Error('Documento muito extenso: limite de 160 imagens. Capture em partes.');
      for (let y = 0; y < bounds.height; y += tileHeight) {
        for (let x = 0; x < bounds.width; x += tileWidth) {
          check();
          if (fixed) {
            element.style.setProperty('left', `${16 - x}px`, 'important');
            element.style.setProperty('top', `${16 - y}px`, 'important');
          } else window.scrollTo({ left: bounds.x + x, top: bounds.y + y, behavior: 'instant' });
          await delay(160);
          const currentRect = element.getBoundingClientRect();
          const left = currentRect.left + x, top = currentRect.top + y;
          const sx = Math.max(0, left), sy = Math.max(0, top);
          const width = Math.min(tileWidth + 16, bounds.width - x, viewport.width - sx);
          const height = Math.min(tileHeight + 24, bounds.height - y, viewport.height - sy);
          if (left < -1 || top < -1 || width <= 0 || height <= 0) throw new Error('O SIAFI reposicionou a tela durante a captura. Repita a operação.');
          const response = await chrome.runtime.sendMessage({ source: 'siages-siafi-evidence', type: 'capture' });
          if (!response?.ok) throw new Error(response?.error || 'O navegador recusou a captura.');
          check();
          const image = await imageFrom(response.dataUrl);
          const rx = image.width / innerWidth, ry = image.height / innerHeight;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(width * rx); canvas.height = Math.round(height * ry);
          canvas.getContext('2d').drawImage(image, Math.round(sx * rx), Math.round(sy * ry), canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
          const page = jpegPage(canvas, `${title} - trecho ${pages.length + 1}`);
          pages.push(page); pageCount++;
        }
      }
    } finally {
      if (captureStyle === null) element.removeAttribute('style'); else element.setAttribute('style', captureStyle);
      restoreLayout(); if (toolbar) toolbar.style.visibility = barVisibility;
      window.scrollTo({ left: before.x, top: before.y, behavior: 'instant' });
    }
  }
  async function capturePredocs(section, pages) {
    for (const descriptor of core.predocs(root())) {
      check();
      const entry = { ...descriptor, sectionKey: section.key, status: descriptor.filled ? 'pending' : 'missing' };
      lastRecord.predocs.push(entry);
      if (!descriptor.filled) { lastRecord.warnings.push(`Pré-doc não preenchido: ${descriptor.row || descriptor.id}`); continue; }
      status(`Capturando pré-doc ${lastRecord.predocs.length}…`);
      const returnScroll = { x: scrollX, y: scrollY };
      try {
        byId(descriptor.id).click();
        await until(() => Boolean(modal()), 'O pré-doc não abriu.');
        const data = core.extract(modal());
        const firstPage = pages.length + 1;
        await screenshotPages(byId(`${core.FORM}:modalPredocCDiv`) || modal(), `Pré-doc ${descriptor.row}`, pages);
        Object.assign(entry, data, { status: 'captured', firstPage, lastPage: pages.length });
      } finally {
        if (modal()) {
          const back = byId(`${core.FORM}:btnRetornarPredoc`);
          if (!back || back.disabled) throw new Error('Feche o pré-doc usando Retornar e repita a captura.');
          back.click();
          await until(() => !modal(), 'O pré-doc não fechou.', false);
        }
        window.scrollTo({ left: returnScroll.x, top: returnScroll.y, behavior: 'instant' });
      }
    }
  }
  async function captureTab(tab, pages) {
    if (!tab.id || !tab.available) {
      lastRecord.sections.push({ key: tab.key, title: tab.title || tab.key, status: 'unavailable' });
      lastRecord.warnings.push(`Aba não disponível: ${tab.title || tab.key}`); return;
    }
    status(`Capturando ${tab.title}…`);
    await selectTab(tab.id);
    if (tab.key === 'deducoes' && !core.hasDeductions(root())) {
      lastRecord.sections.push({ key: tab.key, title: tab.title, status: 'empty', ...core.extract(root()) }); return;
    }
    const originalSituation = Array.from(root().querySelectorAll('.linkParaSituacao')).find(element => element.disabled)?.id;
    const situations = Array.from(root().querySelectorAll('.linkParaSituacao')).map(element => ({ id: element.id, title: element.value }));
    try {
      for (const situation of situations.length ? situations : [null]) {
        if (situation && !byId(situation.id)?.disabled) {
          byId(situation.id).click();
          await until(() => byId(situation.id)?.disabled, 'A situação não carregou.');
        }
        const restoreDetails = await expandDetails();
        try {
          const section = { key: tab.key, title: tab.title, situation: situation?.title || null, status: 'captured', ...core.extract(root()), firstPage: pages.length + 1 };
          await screenshotPages(byId('divDH') || root(), `${tab.title}${situation ? ` - ${situation.title}` : ''}`, pages);
          section.lastPage = pages.length;
          lastRecord.sections.push(section);
          await capturePredocs(section, pages);
        } finally { restoreDetails(); }
      }
    } finally {
      if (originalSituation && byId(originalSituation) && !byId(originalSituation).disabled) {
        byId(originalSituation).click();
        await until(() => byId(originalSituation)?.disabled, 'Não foi possível restaurar a situação original.', false);
      }
    }
  }
  function basicField(record, id, label) {
    const fields = record.sections.filter(section => section.key === 'dados-basicos').flatMap(section => section.fields || []);
    return core.clean((fields.find(field => id.test(field.id)) || fields.find(field => label.test(core.normalize(field.label))))?.value);
  }
  // O campo Processo é digitado no SIAFI; o NUP de 17 dígitos volta ao formato do SUAP.
  function processNumber(record) {
    const typed = basicField(record, /:processo$/, /^processo/);
    const noted = basicField(record, /:observacao$/, /^observacao/).match(/\d{5}\.\d{6}[./]\d{4}-\d{2}/)?.[0] || '';
    const digits = [typed, noted].map(value => value.replace(/\D/g, '')).find(value => value.length === 17);
    return digits ? `${digits.slice(0, 5)}.${digits.slice(5, 11)}.${digits.slice(11, 15)}-${digits.slice(15)}` : typed;
  }
  function documentNumber(record) {
    const identity = record.document;
    const number = core.clean(identity.number);
    return !number || number === '-' ? `${identity.type} em preenchimento` : `${identity.year}${identity.type}${number}`;
  }
  function fileName(record) {
    const process = processNumber(record);
    let beneficiary = basicField(record, /:nomeCredorDevedor/, /^nome do credor/);
    const creditor = basicField(record, /:credorDevedor$/, /^codigo do credor/).replace(/\D/g, '');
    // Bolsas pagas por lista PIX têm o BB como credor; o processo já identifica o aluno ou o projeto.
    if (process && (creditor === '00000000000191' || /^banco do brasil/.test(core.normalize(beneficiary)))) beneficiary = '';
    // Windows rejects these characters; trailing dots and spaces are dropped by the OS.
    const name = [process, documentNumber(record), beneficiary].map(core.clean).filter(Boolean).join(' - ')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').slice(0, 150).replace(/[\s.]+$/, '');
    return name || 'SIAFI-comprovante';
  }
  function toBase64(bytes) {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + 0x8000));
    return btoa(binary);
  }
  // printup: entrega o PDF ao worker, que o guarda no SIAGES e abre o upload do processo no SUAP.
  async function sendToSuap(record, name, pdfBytes, options = {}) {
    const generation = ++uploadGeneration;
    const line = toolbar.querySelector('[data-suap-upload]'), actions = toolbar.querySelector('[data-suap-actions]');
    const report = text => { if (generation !== uploadGeneration) return; line.hidden = false; line.textContent = text; };
    // Cópia local primeiro: se a rede ou a sessão SIAGES falharem, o arquivo já está em Downloads para o seletor do SUAP.
    if (!options.skipLocalDownload) toolbar.querySelector('[data-results] a[download$=".pdf"]')?.click();
    const local = `Cópia salva no computador (${name}.pdf).`;
    const process = processNumber(record);
    if (process.replace(/\D/g, '').length !== 17) { report(`${local} O DH não informa o processo em Dados Básicos; anexe o PDF manualmente no SUAP.`); return; }
    const identity = record.document, number = core.clean(identity.number);
    report(`${local} Enviando o PDF para o upload do processo ${process}…`);
    let response;
    try {
      response = await chrome.runtime.sendMessage({ source: 'siages-siafi-evidence', type: 'stage-upload', payload: {
        processNumber: process, documentLabel: documentNumber(record), fileName: `${name}.pdf`, captureId: record.captureId, openUp: true,
        documentKey: !number || number === '-' ? `${identity.year}${identity.type}-preenchimento` : `${identity.year}${identity.type}${number}`,
        pdfBase64: toBase64(pdfBytes) } });
    } catch (error) { response = { ok: false, error: error.message }; }
    if (!response?.ok || !response.capture) { report(`${local} Não foi possível enviar ao SUAP: ${String(response?.error || 'a extensão não respondeu').replace(/\.$/, '')}. Use up no processo ${process} e escolha a cópia local.`); return; }
    if (response.opened) { report(`${local} Upload do processo ${process} aberto no SUAP com o PDF anexado. Confira e clique em Salvar.`); return; }
    report(`${local} Volte à janela do SUAP: o upload do processo ${process} abre com o documento anexado (ou use up no processo).`);
    if (generation !== uploadGeneration) return;
    const here = document.createElement('button'); here.type = 'button'; here.textContent = 'Abrir upload nesta janela';
    here.addEventListener('click', async () => {
      here.disabled = true;
      const opened = await chrome.runtime.sendMessage({ source: 'siages-siafi-evidence', type: 'open-upload-here', capture: response.capture }).catch(error => ({ ok: false, error: error.message }));
      if (opened?.ok) { actions.replaceChildren(); report(`${local} Upload do processo ${process} aberto com o PDF anexado. Confira e clique em Salvar.`); }
      else { here.disabled = false; report(opened?.error || 'Não foi possível abrir o upload.'); }
    });
    actions.replaceChildren(here);
  }
  const LEARNED_PATTERNS_KEY = 'siages-deduction-patterns-v1';
  const USER_CAMPUS_KEY = 'siages-user-campus-uasg';
  async function readStorageValue(area, key) {
    try {
      if (!area?.get) return null;
      const result = await area.get(key);
      return result?.[key] ?? null;
    } catch (_) {
      return null;
    }
  }
  async function loadLearnedDeductionStore() {
    const local = await readStorageValue(chrome?.storage?.local, LEARNED_PATTERNS_KEY);
    if (local && typeof local === 'object') return local;
    const synced = await readStorageValue(chrome?.storage?.sync, LEARNED_PATTERNS_KEY);
    return synced && typeof synced === 'object' ? synced : null;
  }
  async function readCurrentCampusUasg() {
    const stored = await readStorageValue(chrome?.storage?.local, USER_CAMPUS_KEY);
    return typeof stored === 'string' ? stored.trim() : '';
  }
  async function learnFromCapture(record, alerts, fallbackCampusUasg) {
    const rules = globalThis.SiagesSiafiDeductionRules;
    if (!rules?.extractLearnedObservationsFromRecord || !rules?.mergeLearnedPatternStore) return;
    const observation = rules.extractLearnedObservationsFromRecord(record, alerts, fallbackCampusUasg);
    if (!observation) return;
    try {
      const current = await loadLearnedDeductionStore();
      const next = rules.mergeLearnedPatternStore(current, observation);
      if (chrome?.storage?.local?.set) {
        await chrome.storage.local.set({ [LEARNED_PATTERNS_KEY]: next });
      }
      if (chrome?.storage?.sync?.set) {
        const serialized = JSON.stringify(next);
        if (serialized.length <= 7500) {
          await chrome.storage.sync.set({ [LEARNED_PATTERNS_KEY]: next }).catch(() => undefined);
        }
      }
    } catch (_) {
      // Aprendizado local nunca bloqueia o comprovante.
    }
  }
  async function loadAuditInventory(record) {
    if (globalThis.__SIAGES_DEDUCTION_INVENTORY__) return globalThis.__SIAGES_DEDUCTION_INVENTORY__;
    if (auditInventoryCache) return auditInventoryCache;
    if (typeof chrome?.runtime?.getURL !== 'function' || typeof fetch !== 'function') return null;
    const creditor = basicField(record, /:credorDevedor$/, /^codigo do credor/).replace(/\D/g, '');
    const hasDedSection = (record.sections || []).some(s => s.key === 'deducoes' && s.status === 'captured');
    if (!hasDedSection && (creditor.length !== 14 || creditor === '00000000000191')) return null;
    try {
      const response = await fetch(chrome.runtime.getURL('siafi-inventario-deducoes.json'));
      if (!response?.ok) return null;
      const data = await response.json();
      if (data && Array.isArray(data.credores)) auditInventoryCache = data;
      return auditInventoryCache;
    } catch (_) {
      return null;
    }
  }
  async function runCaptureAudit(record) {
    const rules = globalThis.SiagesSiafiDeductionRules;
    if (rules?.auditCaptureRecord) {
      const [inventory, learnedStore, campusUasg] = await Promise.all([
        loadAuditInventory(record),
        loadLearnedDeductionStore(),
        readCurrentCampusUasg(),
      ]);
      const alerts = rules.auditCaptureRecord(record, { inventory, learnedStore, campusUasg });
      await learnFromCapture(record, alerts, campusUasg);
      return alerts;
    }
    const fallback = [];
    for (const predoc of record.predocs || []) {
      if (predoc.status === 'missing' || predoc.filled === false) {
        const where = predoc.sectionKey === 'dados-pagamento' ? 'pagamento' : predoc.sectionKey === 'deducoes' ? 'dedução' : (predoc.sectionKey || 'documento');
        fallback.push({ severity: 'error', category: 'predoc-missing', message: `Pré-doc de ${where} sem preenchimento: ${core.clean(predoc.row) || predoc.id}.` });
      }
    }
    return fallback;
  }
  function renderAlerts(alerts) {
    const box = toolbar?.querySelector('[data-alerts]');
    if (!box) return;
    box.replaceChildren();
    if (!Array.isArray(alerts) || !alerts.length) {
      box.hidden = true;
      return;
    }
    const errors = alerts.filter(a => a.severity === 'error').length;
    box.dataset.severity = errors > 0 ? 'error' : 'warning';
    const heading = document.createElement('strong');
    heading.textContent = errors > 0
      ? `Alertas na conferência (${alerts.length})`
      : `Pontos de atenção (${alerts.length})`;
    const list = document.createElement('ul');
    alerts.forEach(alert => {
      const item = document.createElement('li');
      item.dataset.severity = alert.severity || 'warning';
      item.textContent = alert.message;
      list.appendChild(item);
    });
    box.append(heading, list);
    box.hidden = false;
  }
  function downloads(record, pages) {
    objectUrls.forEach(url => URL.revokeObjectURL(url)); objectUrls = [];
    const name = fileName(record);
    const json = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json;charset=utf-8' });
    const pdfBytes = globalThis.SiagesSiafiEvidencePdf.buildPdf(pages, record);
    const pdf = new Blob([pdfBytes], { type: 'application/pdf' });
    const results = toolbar.querySelector('[data-results]'); results.replaceChildren();
    for (const [label, extension, blob] of [['Baixar PDF', 'pdf', pdf], ['Baixar dados (JSON)', 'json', json]]) {
      const anchor = document.createElement('a'); anchor.textContent = label; anchor.download = `${name}.${extension}`;
      anchor.href = URL.createObjectURL(blob); objectUrls.push(anchor.href); results.appendChild(anchor);
    }
    try { window.dispatchEvent(new CustomEvent('siages-siafi-capture-complete', { detail: { record } })); } catch (_) {}
    return { name, pdfBytes };
  }
  // A palette chooses print or printup; "Nova captura" repeats the last mode.
  async function start(options) {
    show();
    if (running) return { ok: false, error: 'Já existe uma captura em andamento.' };
    if (options && typeof options.upload === 'boolean') uploadMode = options.upload;
    uploadGeneration++;
    toolbar.querySelector('[data-suap-upload]').hidden = true;
    toolbar.querySelector('[data-suap-actions]').replaceChildren();
    renderAlerts([]);
    const refuse = message => { status(message); return { ok: false, error: message }; };
    if (modal()) return refuse('Retorne do pré-doc antes de iniciar a captura.');
    if (pendingEdits()) return refuse('Conclua a edição da aba no SIAFI antes de capturar.');
    const originalTab = core.getTabs(document).find(tab => tab.active)?.id;
    if (!originalTab) return refuse('Não foi possível identificar a aba ativa do DH.');
    let tabs;
    try { tabs = core.planTabs(document); } catch (error) { return refuse(error.message); }
    const originalScroll = { x: scrollX, y: scrollY };
    const pages = [];
    cancelled = false; running = true; pageCount = 0;
    lastRecord = core.createRecord(core.documentIdentity(document), location.href);
    toolbar.querySelector('[data-results]').replaceChildren();
    toolbar.querySelector('[data-start]').disabled = true;
    toolbar.querySelector('[data-close]').disabled = true;
    toolbar.querySelector('[data-cancel]').hidden = false;
    toolbar.querySelector('[data-cancel]').focus();
    let failure = null;
    try {
      for (const tab of tabs) { check(); await captureTab(tab, pages); }
      lastRecord.status = lastRecord.warnings.length ? 'partial' : 'complete';
    } catch (error) { failure = error; lastRecord.status = 'failed'; lastRecord.warnings.push(error.message); }
    finally {
      try { if (!modal() && root()) await selectTab(originalTab, true); }
      catch (error) { lastRecord.warnings.push(error.message); lastRecord.status = 'failed'; failure ||= error; }
      window.scrollTo({ left: originalScroll.x, top: originalScroll.y, behavior: 'instant' });
      running = false; toolbar.querySelector('[data-start]').disabled = false;
      toolbar.querySelector('[data-close]').disabled = false;
      toolbar.querySelector('[data-cancel]').hidden = true;
      toolbar.querySelector('[data-close]').focus();
      lastRecord.finishedAt = new Date().toISOString();
    }
    if (failure) return refuse(`Não foi gerado comprovante: ${failure.message}`);
    const alerts = await runCaptureAudit(lastRecord);
    lastRecord.alerts = alerts;
    renderAlerts(alerts);
    let files;
    try {
      files = downloads(lastRecord, pages);
      const alertNotice = alerts.length ? ` ${alerts.length} alerta(s) encontrado(s) na conferência.` : '';
      status(lastRecord.status === 'complete'
        ? `Captura pronta. O PDF foi baixado; baixe o JSON se precisar.${alertNotice}`
        : `Captura parcial: ${lastRecord.warnings.join(' ')} Confira os avisos no JSON.${alertNotice}`);
    } catch (error) { return refuse(`Falha ao gerar os arquivos: ${error.message}`); }
    // print baixa o PDF sozinho; no printup, sendToSuap faz esse download antes do envio.
    let download = null;
    const criticalAlerts = alerts.filter(alert => alert.severity === 'error');
    if (options?.batch) {
      // prints (lote): o worker salva pelo chrome.downloads, sem o aviso de "vários downloads" do Chrome,
      // que expira se não for respondido. Na falta da API, volta ao download pelo link.
      try {
        download = await chrome.runtime.sendMessage({ source: 'siages-siafi-evidence', type: 'download', fileName: `${files.name}.pdf`, pdfBase64: toBase64(files.pdfBytes) });
      } catch (error) { download = { ok: false, error: error.message }; }
      if (!download?.ok) toolbar.querySelector('[data-results] a[download$=".pdf"]')?.click();
    } else if (uploadMode && criticalAlerts.length > 0) {
      toolbar.querySelector('[data-results] a[download$=".pdf"]')?.click();
      const line = toolbar.querySelector('[data-suap-upload]');
      const actions = toolbar.querySelector('[data-suap-actions]');
      line.hidden = false;
      line.textContent = `Cópia salva no computador (${files.name}.pdf). Envio ao SUAP pausado por ${criticalAlerts.length} alerta(s) crítico(s). Revise os alertas acima antes de anexar.`;
      const forceBtn = document.createElement('button');
      forceBtn.type = 'button';
      forceBtn.dataset.forceUpload = 'true';
      forceBtn.textContent = 'Enviar ao SUAP mesmo assim';
      forceBtn.addEventListener('click', () => {
        forceBtn.disabled = true;
        actions.replaceChildren();
        void sendToSuap(lastRecord, files.name, files.pdfBytes, { skipLocalDownload: true });
      });
      actions.replaceChildren(forceBtn);
    } else if (uploadMode) await sendToSuap(lastRecord, files.name, files.pdfBytes);
    else toolbar.querySelector('[data-results] a[download$=".pdf"]')?.click();
    // prints (lote) fecha a janela para seguir ao próximo DH.
    if (options?.batch) close();
    return { ok: true, status: lastRecord.status, fileName: `${files.name}.pdf`, downloaded: Boolean(download?.ok), warnings: lastRecord.warnings.slice(), alerts: alerts.slice() };
  }
  function blockDuringCapture(event) {
    if (running && event.type === 'keydown' && event.key === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation(); cancelCapture(); return;
    }
    if (!running || !event.isTrusted || event.target.closest?.(`#${ID}`)) return;
    event.preventDefault(); event.stopImmediatePropagation();
  }
  function cancelCapture() {
    cancelled = true; status('Cancelando e restaurando a aba…');
  }
  function close() {
    if (running || !toolbar) return;
    toolbar.hidden = true;
    if (returnFocus?.isConnected) returnFocus.focus();
  }
  function show() {
    if (!toolbar) {
      toolbar = document.createElement('div'); toolbar.id = ID; toolbar.hidden = true;
      toolbar.innerHTML = '<section role="dialog" aria-modal="true" aria-labelledby="siages-evidence-title"><div class="siages-evidence-header"><strong id="siages-evidence-title">Comprovante da liquidação</strong><button type="button" data-close aria-label="Fechar comprovante">Fechar</button></div><div class="siages-evidence-actions"><button type="button" data-start>Nova captura</button><button type="button" data-cancel hidden>Cancelar captura</button><span data-results></span></div><div data-alerts role="alert" hidden></div><p role="status" aria-live="polite">Gera PDF das telas e dados em JSON neste navegador.</p><p data-suap-upload aria-live="polite" hidden></p><div class="siages-evidence-actions" data-suap-actions></div></section>';
      toolbar.querySelector('[data-start]').addEventListener('click', () => { void start(); });
      toolbar.querySelector('[data-cancel]').addEventListener('click', cancelCapture);
      toolbar.querySelector('[data-close]').addEventListener('click', close);
      toolbar.addEventListener('click', event => { if (event.target === toolbar) close(); });
      toolbar.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
        if (event.key === 'Tab') {
          const controls = Array.from(toolbar.querySelectorAll('button:not(:disabled):not([hidden]),input:not(:disabled),select:not(:disabled),a[href]'))
            .filter(control => !control.closest('[hidden]') && !control.closest('details:not([open])'));
          const first = controls[0], last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
      });
      document.body.appendChild(toolbar);
    }
    if (toolbar.hidden) {
      // The palette has already closed. Restore focus to SIAFI, not its hidden input.
      returnFocus = document.activeElement;
      toolbar.hidden = false;
    }
    if (toolbar.style.visibility !== 'hidden') toolbar.querySelector(running ? '[data-cancel]' : '[data-close]').focus();
  }
  document.addEventListener('click', blockDuringCapture, true);
  document.addEventListener('keydown', blockDuringCapture, true);
  const available = () => location.protocol === 'https:' && location.hostname === 'siafi.tesouro.gov.br' && Boolean(root());
  // Shared only with other content scripts in the extension's isolated world.
  globalThis.SiagesSiafiEvidence = { available, isRunning: () => running, show, start: options => available() ? start(options) : Promise.resolve({ ok: false, error: 'Nenhum documento hábil aberto.' }) };
  if (window.__SIAGES_SIAFI_EVIDENCE_TEST__) window.__siagesSiafiEvidence = { start, selectTab, pendingEdits, captureTab, screenshotPages, unscroll, getRecord: () => lastRecord, destroy() {
    toolbar?.remove(); objectUrls.forEach(url => URL.revokeObjectURL(url));
    document.removeEventListener('click', blockDuringCapture, true); document.removeEventListener('keydown', blockDuringCapture, true);
    delete globalThis.SiagesSiafiEvidence;
    window.__siagesSiafiEvidenceLoaded = false;
  } };
})();
