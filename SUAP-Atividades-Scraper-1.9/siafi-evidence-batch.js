(function () {
  'use strict';
  // prints: repete o print em uma faixa de DHs (ex.: 2026RP000261 a 2026RP000268).
  // A partir da lista "Documentos Hábeis encontrados", abre cada DH, captura, volta à lista e segue.
  // O estado fica no sessionStorage da aba, porque o SIAFI recarrega a página ao abrir e ao fechar o DH.
  if (window.top !== window || window.__siagesSiafiBatchLoaded) return;
  window.__siagesSiafiBatchLoaded = true;
  const STORAGE_KEY = 'siages-siafi-prints';
  const ID = 'siages-siafi-prints';
  const CODE = /^(\d{4})([A-Z]{2})(\d{1,6})$/;
  const MAX_PAGE_MOVES = 80;
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const normalize = value => clean(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  let panel = null, driving = false, stopRequested = false;

  const pad = number => String(number).padStart(6, '0');
  const codeOf = (year, type, number) => `${year}${type}${pad(number)}`;
  function parseCode(value) {
    const match = clean(value).toUpperCase().replace(/\s+/g, '').match(CODE);
    return match ? { year: match[1], type: match[2], number: Number(match[3]) } : null;
  }

  function readState() {
    try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null'); } catch (_) { return null; }
  }
  function writeState(state) {
    if (state) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state)); else sessionStorage.removeItem(STORAGE_KEY);
  }

  const visible = element => {
    if (!element || !element.isConnected) return false;
    for (let current = element; current; current = current.parentElement) {
      const style = getComputedStyle(current);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  };
  const evidence = () => globalThis.SiagesSiafiEvidence;
  const dhOpen = () => Boolean(evidence()?.available());
  const loading = () => visible(document.getElementById('mpStatusContainer'));

  // Links de DH da lista de resultados (texto no formato 2026RP000261).
  function listLinks() {
    return Array.from(document.querySelectorAll('a')).filter(anchor => !anchor.closest(`#${ID}`) && visible(anchor))
      .map(anchor => ({ anchor, code: parseCode(anchor.textContent) })).filter(item => item.code);
  }
  function currentDocument() {
    const identity = globalThis.SiagesSiafiEvidenceCore?.documentIdentity(document);
    const number = Number(String(identity?.number || '').replace(/\D/g, ''));
    return identity && number ? { year: clean(identity.year), type: clean(identity.type).toUpperCase(), number } : null;
  }

  // Aceita "2026RP000261 2026RP000268", "2026RP261 268", "RP 261 268", "261 a 268" e "261-268".
  function parseRange(text) {
    const tokens = clean(text).toUpperCase().replace(/^PRINTS\b/, '').replace(/[-–;,]/g, ' ').split(/\s+/)
      .filter(token => token && !['A', 'ATE', 'ATÉ'].includes(token));
    let type = '', year = '';
    const numbers = [];
    for (const token of tokens) {
      const full = parseCode(token);
      if (full) { year ||= full.year; type ||= full.type; numbers.push(full.number); continue; }
      if (/^[A-Z]{2}$/.test(token)) { type ||= token; continue; }
      const partial = token.match(/^([A-Z]{2})(\d{1,6})$/);
      if (partial) { type ||= partial[1]; numbers.push(Number(partial[2])); continue; }
      if (/^\d{1,6}$/.test(token)) numbers.push(Number(token));
      else return { error: `Não entendi "${token}". Use, por exemplo, 2026RP000261 2026RP000268.` };
    }
    if (numbers.length !== 2) return { error: 'Informe o primeiro e o último DH, por exemplo 2026RP000261 2026RP000268.' };
    // Sem ano ou tipo, usa os da lista na tela (ou do DH aberto), quando são únicos.
    const seen = dhOpen() ? [currentDocument()].filter(Boolean) : listLinks().map(item => item.code);
    if (!type) {
      const types = [...new Set(seen.map(code => code.type))];
      if (types.length !== 1) return { error: 'Informe o tipo do documento, por exemplo prints RP 261 268.' };
      type = types[0];
    }
    if (!year) {
      const years = [...new Set(seen.filter(code => code.type === type).map(code => code.year))];
      year = years.length === 1 ? years[0] : String(new Date().getFullYear());
    }
    const [first, last] = numbers[0] <= numbers[1] ? numbers : [numbers[1], numbers[0]];
    if (last - first > 300) return { error: 'Faixa muito grande: limite de 300 documentos por lote.' };
    return { year, type, first, last };
  }

  // ---------- painel ----------
  function ensurePanel() {
    if (panel?.isConnected) return panel;
    panel = document.createElement('div');
    panel.id = ID;
    panel.innerHTML = '<section role="dialog" aria-labelledby="siages-prints-title"><div class="siages-evidence-header"><strong id="siages-prints-title">Captura em lote (prints)</strong><button type="button" data-close aria-label="Fechar">Fechar</button></div>'
      + '<form data-form><label>Primeiro DH <input name="first" placeholder="2026RP000261" autocomplete="off"></label><label>Último DH <input name="last" placeholder="2026RP000268" autocomplete="off"></label><div class="siages-evidence-actions"><button type="submit">Iniciar lote</button></div></form>'
      + '<p role="status" aria-live="polite"></p><ol data-log></ol><div class="siages-evidence-actions" data-run><button type="button" data-continue hidden>Continuar</button><button type="button" data-stop hidden>Parar lote</button></div></section>';
    panel.querySelector('[data-close]').addEventListener('click', () => {
      const state = readState();
      if (state?.active) return;
      if (state) writeState(null);
      panel.hidden = true;
    });
    panel.querySelector('[data-form]').addEventListener('submit', event => {
      event.preventDefault();
      const form = event.currentTarget;
      begin(`${form.elements.first.value} ${form.elements.last.value}`);
    });
    panel.querySelector('[data-stop]').addEventListener('click', () => stop('Lote interrompido por você.'));
    panel.querySelector('[data-continue]').addEventListener('click', () => {
      const state = readState(); if (!state) return;
      state.paused = false; state.pageMoves = 0; writeState(state); render(state); void drive();
    });
    document.body.appendChild(panel);
    return panel;
  }
  function message(text) { ensurePanel().querySelector('[role="status"]').textContent = text; }
  function render(state) {
    const root = ensurePanel();
    root.hidden = false;
    // A janela do lote não pode aparecer nos screenshots do print.
    root.style.visibility = evidence()?.isRunning() ? 'hidden' : '';
    root.querySelector('[data-form]').hidden = Boolean(state);
    const log = root.querySelector('[data-log]');
    log.replaceChildren(...(state?.results || []).map(result => {
      const item = document.createElement('li');
      const alertList = Array.isArray(result.alerts) ? result.alerts : [];
      const alertSummary = alertList.length
        ? ` — ${alertList.length} alerta(s): ${alertList.map(a => a.message).join(' | ')}`
        : '';
      item.textContent = result.ok
        ? `${result.code}: ${result.fileName || 'capturado'}${result.status === 'partial' ? ' (parcial)' : ''}${result.downloaded === false ? ' (salvo pelo link do navegador)' : ''}${alertSummary}`
        : `${result.code}: ${result.error}`;
      if (!result.ok) item.dataset.error = 'true';
      else if (alertList.length) item.dataset.alert = alertList.some(a => a.severity === 'error') ? 'error' : 'warning';
      return item;
    }));
    root.querySelector('[data-stop]').hidden = !state?.active;
    root.querySelector('[data-continue]').hidden = !(state?.active && state.paused);
    if (state) {
      const range = `${codeOf(state.year, state.type, state.first)} a ${codeOf(state.year, state.type, state.last)}`;
      const done = state.results.filter(result => result.ok).length;
      if (!state.active) message(`${state.finishedMessage || 'Lote concluído.'} ${done} de ${state.results.length} capturado(s) (${range}).`);
      else if (state.paused) message(`Lote pausado: ${state.pauseReason} Volte à lista "Documentos Hábeis encontrados" e clique em Continuar.`);
      else message(`Capturando ${range}: próximo ${codeOf(state.year, state.type, state.current)}. Os PDFs vão direto para Downloads. Mantenha esta aba selecionada; Esc cancela o DH atual.`);
    }
  }

  function open(text) {
    const state = readState();
    if (state?.active) { render(state); return; }
    const parsed = text && clean(text).replace(/^prints\b/i, '').trim() ? parseRange(text) : null;
    if (parsed && !parsed.error) { begin(text); return; }
    const root = ensurePanel(); render(null);
    message(parsed?.error || 'Informe o primeiro e o último DH. Abra antes a lista "Documentos Hábeis encontrados" na consulta do SIAFI.');
    root.querySelector('input[name="first"]').focus();
  }
  function begin(text) {
    const range = parseRange(text);
    if (range.error) { ensurePanel(); render(null); message(range.error); return; }
    if (!dhOpen() && !listLinks().length) { ensurePanel(); render(null); message('Abra a lista "Documentos Hábeis encontrados" (Consultar DH) e repita o prints.'); return; }
    const state = { ...range, current: range.first, active: true, paused: false, results: [], pageMoves: 0, triedBack: false, startedAt: new Date().toISOString() };
    stopRequested = false; writeState(state); render(state); void drive();
  }
  function stop(reason) {
    const state = readState(); if (!state) return;
    stopRequested = true; state.active = false; state.finishedMessage = reason; writeState(state); render(state);
  }
  function finish(state, reason) { state.active = false; state.finishedMessage = reason; writeState(state); render(state); }
  function pause(state, reason) { state.paused = true; state.pauseReason = reason; writeState(state); render(state); }

  // ---------- navegação no SIAFI ----------
  const controlText = element => normalize(element.value || element.textContent || element.title || element.getAttribute('alt') || '');
  // Botão do DH que volta à consulta; nunca Cancelar/Registrar/Confirmar, e nunca o Retornar do pré-doc.
  function findBackControl() {
    const form = 'form_manterDocumentoHabil';
    return Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button, a'))
      .filter(element => visible(element) && !element.disabled && !element.closest(`#${ID}, #siages-siafi-evidence, [id="${form}:abasDocHabil"], [id="${form}:modalPredocContainer"]`))
      .filter(element => !/btnRetornarPredoc$/.test(element.id))
      .find(element => /^(retornar|voltar|voltar para (a )?(consulta|lista|pesquisa)|retornar para (a )?(consulta|lista|pesquisa))$/.test(controlText(element)));
  }
  // Controles de paginação do RichFaces (onclick com 'next'/'previous') ou setas com título/alt.
  function findPager(direction) {
    const words = direction === 'next' ? /(^|\W)(next|proxima|proximo|seguinte)(\W|$)/ : /(^|\W)(previous|anterior|prev)(\W|$)/;
    const onclick = direction === 'next' ? /['"]next['"]/ : /['"]previous['"]/;
    return Array.from(document.querySelectorAll('td, a, img, input, span, button'))
      .filter(element => visible(element) && !element.closest(`#${ID}`) && !/dsbld|disabled/i.test(element.className || ''))
      .find(element => onclick.test(element.getAttribute('onclick') || '') || words.test(normalize(`${element.title || ''} ${element.getAttribute('alt') || ''} ${element.getAttribute('aria-label') || ''}`)));
  }
  const listSignature = () => listLinks().map(item => item.anchor.textContent.trim()).join('|');
  async function waitFor(predicate, timeout = 25000) {
    const start = Date.now(); let stable = 0;
    while (Date.now() - start < timeout) {
      if (stopRequested || !readState()?.active) return false;
      if (predicate() && !loading()) { if (++stable >= 3) return true; } else stable = 0;
      await delay(150);
    }
    return false;
  }

  async function onList(state) {
    const all = listLinks();
    const series = all.filter(item => item.code.year === state.year && item.code.type === state.type);
    const numbers = series.map(item => item.code.number);
    const ascending = numbers.length < 2 || numbers[0] <= numbers[numbers.length - 1];
    const forward = ascending ? 'next' : 'previous', backward = ascending ? 'previous' : 'next';
    const exact = series.find(item => item.code.number === state.current);
    const inRange = series.filter(item => item.code.number >= state.current && item.code.number <= state.last).sort((a, b) => a.code.number - b.code.number);
    const min = Math.min(...numbers), max = Math.max(...numbers);
    let target = exact;
    if (!target && numbers.length && min > state.current && !state.triedBack && findPager(backward)) {
      // O DH pode estar numa página anterior; tenta voltar uma vez antes de pulá-lo.
      return movePage(state, backward, true);
    }
    if (!target && inRange.length) target = inRange[0];
    if (!target) {
      if (numbers.length && min > state.last) return finish(state, 'Lote concluído.');
      if (!numbers.length || max < state.current) {
        if (findPager(forward)) return movePage(state, forward, false);
        return finish(state, 'Lote concluído (fim da lista).');
      }
      return finish(state, 'Lote concluído.');
    }
    // Números ausentes da lista ficam registrados como não encontrados.
    for (let missing = state.current; missing < target.code.number; missing++) {
      state.results.push({ code: codeOf(state.year, state.type, missing), ok: false, error: 'não está na lista' });
    }
    state.current = target.code.number; state.triedBack = false; state.pageMoves = 0;
    writeState(state); render(state);
    target.anchor.click();
    const opened = await waitFor(() => {
      const doc = dhOpen() && currentDocument();
      return Boolean(doc && doc.number === state.current && doc.type === state.type);
    }, 30000);
    // Se o SIAFI recarregou a página, a nova instância continua o lote.
    if (opened) return onDocument(readState());
    if (readState()?.active && !readState().paused && document.contains(target.anchor)) pause(readState(), `O DH ${codeOf(state.year, state.type, state.current)} não abriu.`);
  }

  async function movePage(state, direction, back) {
    if (++state.pageMoves > MAX_PAGE_MOVES) return pause(state, 'Não encontrei o DH percorrendo as páginas da lista.');
    if (back) state.triedBack = true;
    writeState(state);
    const before = listSignature();
    findPager(direction).click();
    const moved = await waitFor(() => listSignature() && listSignature() !== before, 30000);
    if (moved) return drive(true);
    if (readState()?.active && !readState().paused) pause(readState(), 'A lista não mudou de página.');
  }

  async function onDocument(state) {
    if (!state?.active || state.paused) return;
    const doc = currentDocument();
    const inRange = doc && doc.year === state.year && doc.type === state.type && doc.number >= state.current && doc.number <= state.last;
    if (inRange) {
      for (let missing = state.current; missing < doc.number; missing++) state.results.push({ code: codeOf(state.year, state.type, missing), ok: false, error: 'não está na lista' });
      state.current = doc.number; writeState(state);
      await waitFor(() => !loading(), 20000);
      await delay(800);
      if (!readState()?.active) return;
      render(state);
      const code = codeOf(state.year, state.type, doc.number);
      let result;
      try {
        if (panel) panel.style.visibility = 'hidden';
        result = await evidence().start({ upload: false, batch: true });
      } catch (error) { result = { ok: false, error: error.message }; }
      finally { if (panel) panel.style.visibility = ''; }
      const latest = readState();
      if (!latest) return;
      latest.results.push({ code, ...(result || { ok: false, error: 'sem resposta da captura' }) });
      latest.current = doc.number + 1;
      // Esc durante a captura cancela o DH atual; o lote pausa para você decidir.
      if (!result?.ok && /cancelada/i.test(result?.error || '')) { pause(latest, 'captura cancelada.'); return; }
      writeState(latest); render(latest);
      if (!latest.active) return;
      // Dá tempo ao Chrome de iniciar o download antes de sair do DH.
      await delay(1500);
      if (latest.current > latest.last) {
        // Último DH: encerra e devolve a tela à lista, sem esperar.
        finish(latest, 'Lote concluído.');
        const back = findBackControl();
        if (back) back.click();
        return;
      }
    }
    const current = readState();
    if (!current?.active || current.paused) return;
    const back = findBackControl();
    if (back) { back.click(); }
    else history.back();
    const returned = await waitFor(() => !dhOpen() && listLinks().length > 0, 30000);
    if (returned) return drive(true);
    if (readState()?.active && !readState().paused && dhOpen()) pause(readState(), 'não encontrei o botão para voltar à lista.');
  }

  async function drive(nested = false) {
    if (driving && !nested) return;
    driving = true;
    try {
      const state = readState();
      if (!state?.active || state.paused || stopRequested) return;
      render(state);
      if (evidence()?.isRunning()) return;
      if (dhOpen()) return await onDocument(state);
      if (listLinks().length) return await onList(state);
      pause(state, 'esta página não é a lista de documentos hábeis nem um DH.');
    } catch (error) {
      const state = readState(); if (state?.active) pause(state, error.message);
    } finally { if (!nested) driving = false; }
  }

  const available = () => location.protocol === 'https:' && location.hostname === 'siafi.tesouro.gov.br';
  globalThis.SiagesSiafiBatch = { available, open, parseRange, isActive: () => Boolean(readState()?.active), stop };
  // Retoma o lote depois que o SIAFI recarrega a página (abrir DH, voltar à lista, trocar de página).
  const resume = readState();
  if (available() && resume?.active) {
    const kick = () => setTimeout(() => { void drive(); }, 600);
    if (document.readyState === 'complete') kick(); else window.addEventListener('load', kick, { once: true });
  } else if (available() && resume && !resume.active) {
    // Mostra o resumo do lote encerrado uma única vez.
    setTimeout(() => { render(resume); writeState(null); }, 300);
  }
  if (window.__SIAGES_SIAFI_EVIDENCE_TEST__) window.__siagesSiafiBatch = { drive, readState, writeState, findBackControl, findPager, destroy() {
    panel?.remove(); panel = null; sessionStorage.removeItem(STORAGE_KEY); delete globalThis.SiagesSiafiBatch; window.__siagesSiafiBatchLoaded = false; stopRequested = false; driving = false;
  } };
})();
