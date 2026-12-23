/**
 * Editor visual de fluxos do popup (seção "Fluxos" em Automações).
 *
 * Duas telas: a lista de fluxos e o editor de um fluxo. No editor, as ações vêm de uma biblioteca
 * (arrastar ou clicar) e só entram onde combinam com a etapa anterior (regras em user-preferences.js,
 * SiagesFlows). Um fluxo pode terminar numa decisão: a faixa pergunta e o usuário escolhe o caminho.
 * Os fluxos ficam em chrome.storage.sync ("siages-flows"); o background copia para a conta do SIAGES.
 */
(function () {
  'use strict';

  const flowsApi = globalThis.SiagesFlows;
  const prefsApi = globalThis.SiagesUserPreferences;
  const root = document.getElementById('flows-root');
  const storage = globalThis.chrome?.storage?.sync;
  if (!flowsApi || !prefsApi || !root || !storage?.get) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICON_PATHS = {
    doc: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M16 13H8M16 17H8M10 9H8'],
    fwd: ['M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z', 'm21.854 2.147-10.94 10.939'],
    fwdd: ['m6 17 5-5-5-5', 'm13 17 5-5-5-5'],
    upload: ['M12 13v8', 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', 'm8 17 4-4 4 4'],
    suap: ['m4 17 6-6-6-6', 'M12 19h8'],
    siafi: ['m4 17 6-6-6-6', 'M12 19h8'],
    decisao: ['M12 2.5 21.5 12 12 21.5 2.5 12Z', 'M12 8v4', 'M12 16h.01'],
    up: ['m18 15-6-6-6 6'],
    down: ['m6 9 6 6 6-6'],
    remove: ['M18 6 6 18', 'm6 6 12 12'],
    edit: ['M12 20h9', 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z'],
    copy: ['M8 8h12v12H8z', 'M4 16V4h12'],
    back: ['m15 18-6-6 6-6'],
    plus: ['M12 5v14', 'M5 12h14'],
    grip: ['M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01'],
  };
  const KIND_LABELS = {
    doc: 'Documento', fwd: 'Encaminhamento', fwdd: 'Encaminhamento sem despacho', upload: 'Upload', suap: 'Comando no SUAP', siafi: 'Comando no SIAFI',
  };
  const LIBRARY_TABS = [
    { id: 'fwd', label: 'Encaminhamentos' },
    { id: 'doc', label: 'Documentos' },
    { id: 'upload', label: 'Uploads' },
    { id: 'cmd', label: 'Comandos' },
  ];
  const ACTION_TAB_BY_KIND = { forward: 'forwards', document: 'documents', upload: 'uploads', command: 'commands', despacho: 'documents', grupo: 'documents' };
  const LIST_BY_KIND = { forward: 'forward-list', document: 'document-list', upload: 'upload-list', command: 'command-list', despacho: 'despacho-list', grupo: 'group-list' };
  const NOTICE_KEY = 'siages-flows-migration-notice-seen';

  let prefs = prefsApi.normalize(null);
  let state = flowsApi.normalizeState(null);
  let ready = false;
  let screen = 'list';
  let draft = null; // { originalId, flow, dirty }
  let activeLane = 'trunk';
  let libraryTab = 'fwd';
  let libraryQuery = '';
  let dragPayload = null;
  let listMessage = { text: '', error: false };
  let editorMessage = { text: '', error: false };
  let lastRemoved = null;

  // ---------- utilitários de DOM ----------
  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else if (value === true) node.setAttribute(key, '');
      else node.setAttribute(key, String(value));
    }
    for (const child of [].concat(children)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function icon(name, size = 16) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of ICON_PATHS[name] || ICON_PATHS.suap) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  function kindIcon(kind, size = 30) {
    return el('span', { class: 'fe-kind', dataset: { kind }, style: `--fe-size:${size}px`, title: KIND_LABELS[kind] || '' }, [icon(kind, Math.round(size * 0.52))]);
  }

  function iconButton(name, label, onClick, { danger = false, disabled = false, title = '' } = {}) {
    return el('button', {
      type: 'button',
      class: `icon-button fe-icon-btn${danger ? ' danger' : ''}`,
      'aria-label': label,
      title: title || label,
      disabled,
      onclick: (event) => { event.stopPropagation(); onClick(event); },
    }, [icon(name, 15)]);
  }

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const describe = (ref) => flowsApi.describeStep(ref, prefs);
  const visualKind = (ref) => flowsApi.stepVisualKind(ref, prefs);

  // ---------- dados ----------
  async function loadAll() {
    try {
      // Lê as preferências direto: se a leitura falhar, não migra (a migração usa os atalhos salvos).
      const stored = await storage.get(prefsApi.STORAGE_KEY);
      prefs = prefsApi.normalize(stored?.[prefsApi.STORAGE_KEY]);
      state = await flowsApi.load(storage, prefs);
    } catch (_) {
      setListMessage('Não foi possível ler os fluxos agora. Feche e abra de novo.', true);
    }
    ready = true;
    render();
    notifyChanged();
  }

  async function persist(nextState) {
    state = await flowsApi.save(nextState, storage);
    notifyChanged();
    return state;
  }

  function notifyChanged() {
    try { window.dispatchEvent(new CustomEvent('siages-flows-changed')); } catch (_) {}
  }

  function stepsOfLane(flow, lane) {
    if (lane === 'trunk') return flow.etapas;
    return flow.decisao?.opcoes?.[lane]?.etapas || [];
  }

  function setLaneSteps(flow, lane, steps) {
    if (lane === 'trunk') flow.etapas = steps;
    else if (flow.decisao?.opcoes?.[lane]) flow.decisao.opcoes[lane].etapas = steps;
  }

  function problemsOf(flow) {
    return flowsApi.validateFlow(flow, prefs);
  }

  function laneProblems(flow, lane) {
    const map = new Map();
    for (const problem of problemsOf(flow)) {
      const isTrunk = problem.ramo === undefined;
      if ((lane === 'trunk') !== isTrunk) continue;
      if (lane !== 'trunk' && problem.ramo !== lane) continue;
      if (!map.has(problem.index)) map.set(problem.index, problem.message);
    }
    return map;
  }

  /** Aplica a inserção ou o movimento numa cópia do fluxo; devolve a cópia. */
  function applyMove(flow, payload, lane, pos) {
    const next = clone(flow);
    let target = pos;
    if (payload.lane !== undefined && payload.from !== undefined && payload.from !== null) {
      const source = stepsOfLane(next, payload.lane).slice();
      source.splice(payload.from, 1);
      setLaneSteps(next, payload.lane, source);
      if (payload.lane === lane && pos > payload.from) target -= 1;
    }
    const steps = stepsOfLane(next, lane).slice();
    steps.splice(target, 0, payload.ref);
    setLaneSteps(next, lane, steps);
    return next;
  }

  /** Motivo para não soltar a ação nesta posição; '' quando pode. */
  function dropProblem(payload, lane, pos) {
    if (!draft || !payload?.ref) return 'Ação inválida.';
    const flow = draft.flow;
    const sameLane = payload.lane === lane && payload.from !== undefined && payload.from !== null;
    if (sameLane && (pos === payload.from || pos === payload.from + 1)) return 'É a posição atual.';
    let reason = '';
    if (lane === 'trunk') {
      reason = flowsApi.placementProblem(flow.etapas, pos, payload.ref, prefs, { from: sameLane ? payload.from : null });
    } else {
      reason = flowsApi.branchPlacementProblem(flow, lane, pos, payload.ref, prefs, { from: sameLane ? payload.from : null });
    }
    if (reason) return reason;
    const before = problemsOf(flow).length;
    const after = problemsOf(applyMove(flow, payload, lane, pos));
    if (after.length > before) {
      return flow.decisao ? 'Com a decisão logo depois, os caminhos deixariam de combinar.' : (after[after.length - 1]?.message || 'Não combina aqui.');
    }
    return '';
  }

  function decisionProblem(flow) {
    if (!flow.etapas.length) return 'Adicione ao menos uma etapa antes da decisão.';
    const rule = flowsApi.stepRule(flow.etapas[flow.etapas.length - 1]);
    if (rule && !rule.entrega) return 'A última etapa encerra o fluxo; não há o que decidir depois dela.';
    if (flow.etapas.length >= flowsApi.MAX_STEPS) return `O fluxo já tem ${flowsApi.MAX_STEPS} etapas.`;
    return '';
  }

  function triggerText(flow) {
    if (flow.gatilho) return el('span', {}, ['Atalho ', el('code', { text: flow.gatilho })]);
    return el('span', { class: 'fe-card-hint', text: 'Sem atalho: abra e defina um' });
  }

  // ---------- tela: lista ----------
  function renderList() {
    const flows = state.flows;
    const head = el('div', { class: 'fe-head' }, [
      el('div', { class: 'fe-head-copy' }, [
        el('h3', { text: 'Fluxos' }),
        el('p', { class: 'helper', text: 'Combine encaminhamentos, documentos, uploads e comandos em sequências guiadas.' }),
      ]),
    ]);
    const atLimit = flows.length >= flowsApi.MAX_FLOWS;
    // "Novo fluxo" é a última linha da própria lista, no mesmo molde das linhas de fluxo.
    const newRow = el('button', {
      type: 'button',
      class: 'fe-card fe-card-new',
      disabled: atLimit,
      title: atLimit ? `Limite de ${flowsApi.MAX_FLOWS} fluxos` : 'Criar um fluxo novo',
      onclick: () => openEditor(null),
    }, [
      el('span', { class: 'fe-card-new-icon', 'aria-hidden': 'true' }, [icon('plus', 16)]),
      el('strong', { text: 'Novo fluxo' }),
      flows.length ? null : el('span', { class: 'fe-card-sub', text: 'Exemplo: anexar a nota fiscal e, em seguida, encaminhar à DG' }),
    ].filter(Boolean));
    const importLink = el('button', {
      type: 'button',
      class: 'link-button fe-import',
      title: 'Procura encadeamentos ("próxima ação") salvos nos atalhos deste navegador e cria os fluxos que faltam',
      onclick: () => { void importFromShortcuts(); },
    }, ['Buscar encadeamentos nos atalhos']);

    const nodes = [head];
    const migratedCount = flows.filter((flow) => flow.origem === 'migracao').length;
    if (migratedCount && !readNoticeSeen()) {
      nodes.push(el('div', { class: 'fe-notice', role: 'note' }, [
        el('span', { text: `Seus encadeamentos antigos viraram ${migratedCount === 1 ? '1 fluxo' : `${migratedCount} fluxos`}. Nada foi apagado; os que não combinam com as regras novas estão marcados com "Precisa revisar".` }),
        el('button', { type: 'button', class: 'link-button', onclick: () => { markNoticeSeen(); render(); } }, ['Entendi']),
      ]));
    }

    nodes.push(el('div', { class: 'fe-list', role: 'list' }, [
      ...flows.map((flow) => renderCard(flow)),
      el('div', { role: 'listitem', class: 'fe-card-new-item' }, [newRow]),
    ]));

    nodes.push(el('p', { class: 'fe-import-row' }, [importLink]));
    const undo = el('button', { type: 'button', class: 'link-button', hidden: !lastRemoved, onclick: () => { void undoRemove(); } }, ['Desfazer']);
    nodes.push(el('div', { class: 'undo-row' }, [
      el('p', { class: 'helper form-message', role: 'status', 'aria-live': 'polite', 'data-error': String(listMessage.error), text: listMessage.text }),
      undo,
    ]));
    root.replaceChildren(...nodes);
  }

  function renderMiniTrail(flow) {
    const items = [];
    flow.etapas.forEach((ref, index) => {
      if (index) items.push(el('span', { class: 'fe-mini-arrow', 'aria-hidden': 'true', text: '›' }));
      const info = describe(ref);
      items.push(el('span', { class: 'fe-mini-step', title: info?.title || ref }, [kindIcon(visualKind(ref), 22)]));
    });
    if (flow.decisao) {
      items.push(el('span', { class: 'fe-mini-arrow', 'aria-hidden': 'true', text: '›' }));
      items.push(el('span', { class: 'fe-mini-step', title: flow.decisao.pergunta }, [kindIcon('decisao', 22)]));
      items.push(el('span', { class: 'fe-mini-caption', text: `${flow.decisao.opcoes.length} caminhos` }));
    }
    return el('div', { class: 'fe-mini-trail' }, items);
  }

  function renderCard(flow) {
    const problems = problemsOf(flow);
    const badges = [];
    if (flow.revisar || problems.length) badges.push(el('span', { class: 'fe-badge fe-badge-warn', title: problems[0]?.message || '', text: 'Precisa revisar' }));
    else if (!flow.ativo) badges.push(el('span', { class: 'fe-badge', text: 'Desligado' }));
    if (flow.origem === 'padrao') badges.push(el('span', { class: 'fe-badge fe-badge-info', text: 'Pronto' }));

    const toggle = el('label', { class: 'fe-switch', title: flow.ativo ? 'Desligar fluxo' : 'Ligar fluxo' }, [
      el('input', {
        type: 'checkbox',
        role: 'switch',
        'aria-label': `${flow.ativo ? 'Desligar' : 'Ligar'} ${flow.nome}`,
        ...(flow.ativo ? { checked: true } : {}),
        onchange: (event) => { void toggleFlow(flow.id, event.target.checked); },
      }),
      el('span', { class: 'fe-switch-track', 'aria-hidden': 'true' }),
    ]);

    return el('div', { class: `fe-card${flow.ativo ? '' : ' is-off'}`, role: 'listitem', dataset: { flowId: flow.id } }, [
      el('button', { type: 'button', class: 'fe-card-main', onclick: () => openEditor(flow.id), title: 'Abrir no editor' }, [
        renderMiniTrail(flow),
        el('span', { class: 'fe-card-title' }, [el('strong', { text: flow.nome, title: flow.nome }), ...badges]),
        el('span', { class: 'fe-card-sub' }, [
          triggerText(flow),
        ]),
      ]),
      el('div', { class: 'fe-card-actions' }, [
        toggle,
        iconButton('edit', `Editar ${flow.nome}`, () => openEditor(flow.id)),
        iconButton('copy', `Duplicar ${flow.nome}`, () => { void duplicateFlow(flow.id); }, { disabled: state.flows.length >= flowsApi.MAX_FLOWS }),
        iconButton('remove', `Excluir ${flow.nome}`, () => { void removeFlow(flow.id); }, { danger: true }),
      ]),
    ]);
  }

  function readNoticeSeen() {
    try { return localStorage.getItem(NOTICE_KEY) === '1'; } catch (_) { return false; }
  }

  function markNoticeSeen() {
    try { localStorage.setItem(NOTICE_KEY, '1'); } catch (_) {}
  }

  function setListMessage(text, error = false) {
    listMessage = { text, error };
  }

  async function importFromShortcuts() {
    try {
      const stored = await storage.get(prefsApi.STORAGE_KEY);
      prefs = prefsApi.normalize(stored?.[prefsApi.STORAGE_KEY]);
      const result = flowsApi.importChains(state, prefs, { force: true });
      if (result.changed) await persist(result.state);
      setListMessage(result.added
        ? `${result.added === 1 ? '1 fluxo criado' : `${result.added} fluxos criados`} a partir dos encadeamentos dos atalhos.`
        : 'Nenhum encadeamento novo nos atalhos deste navegador. Monte o fluxo em "Novo fluxo".');
    } catch (error) {
      setListMessage(error?.message || 'Não foi possível ler os atalhos.', true);
    }
    render();
  }

  async function toggleFlow(id, on) {
    const flow = flowsApi.findFlow(state, id);
    if (!flow) return;
    if (on) {
      const problems = problemsOf(flow);
      if (problems.length) {
        setListMessage(`"${flow.nome}" não pode ser ligado: ${problems[0].message} Abra no editor para corrigir.`, true);
        render();
        return;
      }
    }
    const next = clone(state);
    next.flows = next.flows.map((item) => (item.id === id ? { ...item, ativo: on, ...(on ? { revisar: false } : {}) } : item));
    try {
      await persist(next);
      setListMessage(on ? `"${flow.nome}" ligado.` : `"${flow.nome}" desligado.`);
    } catch (error) {
      setListMessage(error?.message || 'Não foi possível salvar.', true);
    }
    render();
  }

  async function duplicateFlow(id) {
    const flow = flowsApi.findFlow(state, id);
    if (!flow) return;
    const copy = clone(flow);
    delete copy.gatilho;
    delete copy.origem;
    copy.id = '';
    copy.nome = `${flow.nome} (cópia)`.slice(0, 80);
    const gatilho = flowsApi.suggestTrigger(copy, state, prefs);
    if (gatilho) copy.gatilho = gatilho;
    const next = clone(state);
    next.flows.push(copy);
    try {
      await persist(next);
      setListMessage(`"${flow.nome}" duplicado.`);
    } catch (error) {
      setListMessage(error?.message || 'Não foi possível salvar.', true);
    }
    render();
  }

  async function removeFlow(id) {
    const index = state.flows.findIndex((flow) => flow.id === id);
    if (index < 0) return;
    const removed = state.flows[index];
    const next = clone(state);
    next.flows.splice(index, 1);
    try {
      await persist(next);
      lastRemoved = { flow: removed, index };
      setListMessage(`Fluxo "${removed.nome}" excluído.`);
    } catch (error) {
      setListMessage(error?.message || 'Não foi possível excluir.', true);
    }
    render();
  }

  async function undoRemove() {
    if (!lastRemoved) return;
    const next = clone(state);
    next.flows.splice(Math.min(lastRemoved.index, next.flows.length), 0, lastRemoved.flow);
    try {
      await persist(next);
      setListMessage(`Fluxo "${lastRemoved.flow.nome}" restaurado.`);
      lastRemoved = null;
    } catch (error) {
      setListMessage(error?.message || 'Não foi possível restaurar.', true);
    }
    render();
  }

  // ---------- tela: editor ----------
  function openEditor(id) {
    const existing = id ? flowsApi.findFlow(state, id) : null;
    const flow = existing ? clone(existing) : { id: '', nome: '', etapas: [], ativo: true };
    draft = { originalId: existing?.id || '', flow, dirty: false, nameTouched: Boolean(existing), triggerTouched: Boolean(existing?.gatilho) };
    activeLane = 'trunk';
    editorMessage = { text: '', error: false };
    screen = 'editor';
    lastRemoved = null;
    render();
    root.querySelector('.fe-name')?.focus();
  }

  function closeEditor() {
    draft = null;
    screen = 'list';
    render();
  }

  function markDirty() {
    if (!draft) return;
    draft.dirty = true;
    if (!draft.nameTouched) draft.flow.nome = draft.flow.etapas.length ? flowsApi.flowName(draft.flow.etapas, prefs) : '';
    // Atalho sugerido pela 1ª etapa (upf, encdgf...) até o usuário digitar o dele.
    if (!draft.triggerTouched) {
      const suggestion = draft.flow.etapas.length ? flowsApi.suggestTrigger({ ...draft.flow, id: draft.originalId }, state, prefs) : '';
      if (suggestion) draft.flow.gatilho = suggestion; else delete draft.flow.gatilho;
    }
  }

  function insertStep(payload, lane, pos) {
    const reason = dropProblem(payload, lane, pos);
    if (reason) {
      editorMessage = { text: reason, error: true };
      render();
      return false;
    }
    draft.flow = applyMove(draft.flow, payload, lane, pos);
    activeLane = lane;
    editorMessage = { text: '', error: false };
    markDirty();
    render();
    return true;
  }

  function removeStep(lane, index) {
    const steps = stepsOfLane(draft.flow, lane).slice();
    steps.splice(index, 1);
    setLaneSteps(draft.flow, lane, steps);
    if (lane === 'trunk' && draft.flow.decisao && !steps.length) delete draft.flow.decisao;
    markDirty();
    render();
  }

  function renderEditor() {
    const flow = draft.flow;
    const problems = problemsOf(flow);
    const nameInput = el('input', {
      class: 'fe-name',
      'aria-label': 'Nome do fluxo',
      placeholder: 'Nome do fluxo (sugerido pelas etapas)',
      maxlength: '80',
      value: flow.nome,
      oninput: (event) => { flow.nome = event.target.value; draft.nameTouched = Boolean(event.target.value.trim()); draft.dirty = true; },
    });

    const triggerInput = el('input', {
      class: 'fe-trigger',
      'aria-label': 'Atalho do fluxo na paleta',
      title: 'Atalho que roda o fluxo na paleta (Ctrl+K). O atalho de cada ação continua rodando só a ação.',
      placeholder: 'atalho',
      maxlength: '15',
      spellcheck: 'false',
      autocomplete: 'off',
      value: flow.gatilho || '',
      oninput: (event) => {
        const value = prefsApi.normalizeShortcut ? prefsApi.normalizeShortcut(event.target.value) : event.target.value.trim().toLowerCase();
        if (value) flow.gatilho = value; else delete flow.gatilho;
        draft.triggerTouched = true;
        draft.dirty = true;
      },
    });

    const head = el('div', { class: 'fe-editor-head' }, [
      el('button', { type: 'button', class: 'secondary fe-back', onclick: () => tryLeave() }, [icon('back', 15), 'Fluxos']),
      nameInput,
      el('label', { class: 'fe-trigger-field' }, ['Atalho', triggerInput]),
    ]);

    const canvas = el('div', { class: 'fe-canvas', 'aria-label': 'Etapas do fluxo' }, [
      el('div', { class: 'fe-start' }, [el('span', { class: 'fe-dot' }), flow.gatilho ? el('span', {}, ['Começa ao digitar ', el('code', { text: flow.gatilho }), ' na paleta']) : el('span', { text: 'Defina o atalho do fluxo, lá em cima' })]),
      renderLane(flow, 'trunk'),
      renderDecisionArea(flow),
    ]);

    const library = renderLibrary(flow);
    const more = renderMoreOptions(flow);

    const summary = problems.length
      ? el('p', { class: 'fe-summary is-warn', role: 'status' }, [`${problems.length === 1 ? '1 ponto' : `${problems.length} pontos`} a revisar. Enquanto houver, o fluxo fica desligado.`])
      : el('p', { class: 'fe-summary', role: 'status', text: flow.etapas.length ? 'Tudo combina. Você confirma cada etapa; o fluxo só segue depois disso.' : 'Arraste uma ação da biblioteca para começar.' });

    const footer = el('div', { class: 'fe-footer' }, [
      summary,
      el('p', { class: 'helper form-message', role: 'status', 'aria-live': 'polite', 'data-error': String(editorMessage.error), text: editorMessage.text }),
      el('div', { class: 'actions actions-end' }, [
        el('button', { type: 'button', class: 'secondary', onclick: () => closeEditor() }, ['Cancelar']),
        el('button', { type: 'button', class: 'fe-primary', disabled: !flow.etapas.length, onclick: () => { void saveDraft(); } }, ['Salvar fluxo']),
      ]),
    ]);

    root.replaceChildren(head, el('div', { class: 'fe-editor-grid' }, [el('div', { class: 'fe-editor-main' }, [canvas, more]), library]), footer);
  }

  function tryLeave() {
    if (draft?.dirty) {
      editorMessage = { text: 'Há mudanças não salvas. Salve o fluxo ou clique em Cancelar para descartar.', error: true };
      render();
      return;
    }
    closeEditor();
  }

  function renderLane(flow, lane) {
    const steps = stepsOfLane(flow, lane);
    const problems = laneProblems(flow, lane);
    const children = [];
    steps.forEach((ref, index) => {
      children.push(renderDropZone(lane, index));
      children.push(renderStep(ref, lane, index, problems.get(index) || ''));
    });
    children.push(renderDropZone(lane, steps.length, true));
    return el('div', {
      class: `fe-lane${activeLane === lane ? ' is-active' : ''}`,
      dataset: { lane: String(lane) },
      onclick: (event) => {
        if (event.target.closest('button, input, .fe-step')) return;
        if (activeLane !== lane) { activeLane = lane; render(); }
      },
    }, children);
  }

  function renderStep(ref, lane, index, problem) {
    const info = describe(ref);
    const kind = visualKind(ref);
    const steps = stepsOfLane(draft.flow, lane);
    const parsed = prefsApi.parseActionRef(ref);
    const upReason = index > 0 ? dropProblem({ ref, lane, from: index }, lane, index - 1) : 'Já é a primeira.';
    const downReason = index < steps.length - 1 ? dropProblem({ ref, lane, from: index }, lane, index + 2) : 'Já é a última.';
    const canEditShortcut = parsed && parsed.kind !== 'command' && flowsApi.stepExists(ref, prefs);
    const rule = flowsApi.stepRule(ref);
    const step = el('div', {
      class: `fe-step${problem ? ' has-problem' : ''}`,
      draggable: 'true',
      dataset: { ref },
      tabindex: '0',
      'aria-label': `${info?.title || ref}${problem ? `. Problema: ${problem}` : ''}`,
      ondragstart: (event) => startDrag(event, { ref, lane, from: index }),
      ondragend: endDrag,
    }, [
      el('span', { class: 'fe-grip', 'aria-hidden': 'true' }, [icon('grip', 14)]),
      kindIcon(kind, 30),
      el('span', { class: 'fe-step-text' }, [
        el('span', { class: 'fe-step-title' }, [
          el('strong', { text: info?.title || ref }),
          info?.shortcut ? el('code', { text: info.shortcut }) : null,
        ]),
        el('small', { text: problem || info?.description || (rule && !rule.entrega ? 'Encerra o fluxo' : KIND_LABELS[kind] || '') }),
      ]),
      el('span', { class: 'fe-step-actions' }, [
        iconButton('up', 'Subir etapa', () => insertStep({ ref, lane, from: index }, lane, index - 1), { disabled: Boolean(upReason), title: upReason || 'Subir etapa' }),
        iconButton('down', 'Descer etapa', () => insertStep({ ref, lane, from: index }, lane, index + 2), { disabled: Boolean(downReason), title: downReason || 'Descer etapa' }),
        canEditShortcut ? iconButton('edit', 'Editar o atalho desta etapa', () => openShortcut(ref)) : null,
        iconButton('remove', 'Tirar do fluxo', () => removeStep(lane, index), { danger: true }),
      ]),
    ]);
    return step;
  }

  function renderDropZone(lane, pos, isEnd = false) {
    const zone = el('div', {
      class: `fe-drop${isEnd ? ' is-end' : ''}`,
      dataset: { lane: String(lane), pos: String(pos) },
      ondragover: (event) => {
        if (!dragPayload) return;
        const reason = dropProblem(dragPayload, lane, pos);
        zone.classList.toggle('is-over-ok', !reason);
        zone.classList.toggle('is-over-blocked', Boolean(reason));
        zone.querySelector('.fe-drop-label').textContent = reason || 'Solte aqui';
        if (!reason) {
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = dragPayload.from !== undefined ? 'move' : 'copy';
        }
      },
      ondragleave: () => {
        zone.classList.remove('is-over-ok', 'is-over-blocked');
        zone.querySelector('.fe-drop-label').textContent = isEnd ? endLabel(lane) : '';
      },
      ondrop: (event) => {
        event.preventDefault();
        const payload = dragPayload;
        endDrag();
        if (payload) insertStep(payload, lane, pos);
      },
      onclick: () => { if (isEnd && activeLane !== lane) { activeLane = lane; render(); } },
    }, [el('span', { class: 'fe-drop-label', text: isEnd ? endLabel(lane) : '' })]);
    return zone;
  }

  function endLabel(lane) {
    const steps = stepsOfLane(draft.flow, lane);
    if (lane !== 'trunk' && !steps.length) return 'Sem etapas: o fluxo encerra neste caminho. Arraste ações para cá.';
    if (!steps.length) return 'Arraste uma ação para cá ou clique numa ação da biblioteca.';
    const lastRule = flowsApi.stepRule(steps[steps.length - 1]);
    if (lastRule && !lastRule.entrega) return 'O fluxo termina aqui.';
    return activeLane === lane ? 'Próxima etapa: arraste ou clique na biblioteca' : 'Arraste para cá';
  }

  function startDrag(event, payload) {
    dragPayload = payload;
    try {
      event.dataTransfer.setData('text/plain', payload.ref);
      event.dataTransfer.effectAllowed = payload.from !== undefined ? 'move' : 'copy';
    } catch (_) {}
    root.classList.add('is-dragging');
    // Mostra de uma vez onde a ação pode entrar.
    root.querySelectorAll('.fe-drop').forEach((zone) => {
      const lane = zone.dataset.lane === 'trunk' ? 'trunk' : Number(zone.dataset.lane);
      const reason = dropProblem(payload, lane, Number(zone.dataset.pos));
      zone.classList.toggle('can-drop', !reason);
      zone.classList.toggle('cannot-drop', Boolean(reason));
      zone.title = reason || 'Pode entrar aqui';
    });
  }

  function endDrag() {
    dragPayload = null;
    root.classList.remove('is-dragging');
    root.querySelectorAll('.fe-drop').forEach((zone) => {
      zone.classList.remove('can-drop', 'cannot-drop', 'is-over-ok', 'is-over-blocked');
      zone.removeAttribute('title');
    });
  }

  function renderDecisionArea(flow) {
    if (!flow.decisao) {
      const reason = decisionProblem(flow);
      return el('div', { class: 'fe-add-decision' }, [
        el('button', {
          type: 'button',
          class: 'secondary',
          disabled: Boolean(reason),
          title: reason || 'A faixa vai perguntar e você escolhe por onde o fluxo segue',
          onclick: () => {
            flow.decisao = { pergunta: 'Qual caminho seguir?', opcoes: [{ rotulo: 'Sim', etapas: [] }, { rotulo: 'Não', etapas: [] }] };
            activeLane = 0;
            markDirty();
            render();
            root.querySelector('.fe-decision-question')?.select();
          },
        }, [icon('decisao', 15), 'Adicionar decisão']),
        reason && flow.etapas.length ? el('small', { class: 'helper', text: reason }) : null,
      ]);
    }
    const decisao = flow.decisao;
    const header = el('div', { class: 'fe-decision' }, [
      kindIcon('decisao', 34),
      el('input', {
        class: 'fe-decision-question',
        'aria-label': 'Pergunta da decisão',
        maxlength: '80',
        value: decisao.pergunta,
        oninput: (event) => { decisao.pergunta = event.target.value; draft.dirty = true; },
      }),
      el('button', { type: 'button', class: 'link-button', onclick: () => { delete flow.decisao; activeLane = 'trunk'; markDirty(); render(); } }, ['Remover decisão']),
    ]);
    const branches = el('div', { class: 'fe-branches', style: `--fe-cols:${decisao.opcoes.length}` }, decisao.opcoes.map((option, ramo) => el('div', { class: 'fe-branch' }, [
      el('div', { class: 'fe-branch-head' }, [
        el('input', {
          'aria-label': `Nome do caminho ${ramo + 1}`,
          maxlength: '30',
          value: option.rotulo,
          oninput: (event) => { option.rotulo = event.target.value; draft.dirty = true; },
        }),
        decisao.opcoes.length > 2
          ? iconButton('remove', `Remover o caminho ${option.rotulo}`, () => {
            decisao.opcoes.splice(ramo, 1);
            activeLane = 'trunk';
            markDirty();
            render();
          }, { danger: true })
          : null,
      ]),
      renderLane(flow, ramo),
    ])));
    const addBranch = decisao.opcoes.length < flowsApi.MAX_OPTIONS
      ? el('button', {
        type: 'button',
        class: 'link-button fe-add-branch',
        onclick: () => {
          decisao.opcoes.push({ rotulo: `Caminho ${decisao.opcoes.length + 1}`, etapas: [] });
          activeLane = decisao.opcoes.length - 1;
          markDirty();
          render();
        },
      }, ['+ Outro caminho'])
      : null;
    return el('div', { class: 'fe-decision-area' }, [header, branches, addBranch]);
  }

  function renderLibrary(flow) {
    const groups = flowsApi.listLibrary(prefs);
    const group = groups.find((item) => item.id === libraryTab) || groups[0];
    const query = libraryQuery.trim().toLowerCase();
    const items = (group?.items || []).filter((item) => !query || `${item.title} ${item.shortcut} ${item.description}`.toLowerCase().includes(query));
    const laneSteps = stepsOfLane(flow, activeLane);
    const laneName = activeLane === 'trunk' ? 'no fim do fluxo' : `no caminho "${flow.decisao?.opcoes?.[activeLane]?.rotulo || ''}"`;

    const tabs = el('div', { class: 'fe-tabs', role: 'tablist' }, LIBRARY_TABS.map((tab) => el('button', {
      type: 'button',
      role: 'tab',
      class: `fe-tab${tab.id === libraryTab ? ' is-active' : ''}`,
      'aria-selected': String(tab.id === libraryTab),
      onclick: () => { libraryTab = tab.id; render(); },
    }, [tab.label])));

    const search = el('input', {
      type: 'search',
      class: 'fe-search',
      placeholder: 'Buscar ação',
      'aria-label': 'Buscar ação na biblioteca',
      value: libraryQuery,
      oninput: (event) => {
        libraryQuery = event.target.value;
        const caret = event.target.selectionStart;
        render();
        const next = root.querySelector('.fe-search');
        if (next) { next.focus(); try { next.setSelectionRange(caret, caret); } catch (_) {} }
      },
    });

    const list = items.length
      ? items.map((item) => {
        const reason = dropProblem({ ref: item.ref }, activeLane, laneSteps.length);
        return el('div', {
          class: `fe-lib-item${reason ? ' is-blocked' : ''}`,
          draggable: 'true',
          role: 'button',
          tabindex: '0',
          title: reason ? `Não entra ${laneName}: ${reason}` : `Clique para pôr ${laneName} ou arraste para outra posição`,
          ondragstart: (event) => startDrag(event, { ref: item.ref }),
          ondragend: endDrag,
          onclick: () => insertStep({ ref: item.ref }, activeLane, stepsOfLane(draft.flow, activeLane).length),
          onkeydown: (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              insertStep({ ref: item.ref }, activeLane, stepsOfLane(draft.flow, activeLane).length);
            }
          },
        }, [
          kindIcon(item.kind, 26),
          el('span', { class: 'fe-lib-text' }, [
            el('strong', { text: item.title }),
            el('small', { text: item.shortcut ? item.shortcut : (item.description || '') }),
          ]),
        ]);
      })
      : (query ? [el('p', { class: 'helper', text: 'Nenhuma ação encontrada.' })] : renderEmptyTab(group?.id));

    const libActions = renderLibraryActions(group?.id);
    return el('aside', { class: 'fe-library', 'aria-label': 'Biblioteca de ações' }, [
      el('p', { class: 'fe-library-title', text: 'Biblioteca' }),
      tabs,
      search,
      el('div', { class: 'fe-lib-list' }, list),
      libActions,
      el('p', { class: 'helper fe-lib-hint', text: 'Ações apagadas não combinam com o fim do caminho selecionado.' }),
    ]);
  }

  // Ações rápidas da biblioteca: "+ Novo" fica sempre visível para criar peças sem sair do contexto do fluxo.
  const LIBRARY_ACTIONS = {
    fwd: {
      emptyText: 'Aqui entram os atalhos de encaminhamento.',
      buttons: [{ tab: 'forwards', button: 'btn-forward-new', label: '+ Novo encaminhamento' }],
    },
    doc: {
      emptyText: 'Aqui entram os atalhos de documento (ex.: despliq), os despachos de liquidação e os grupos de documentos.',
      buttons: [
        { tab: 'documents', button: 'btn-document-new', label: '+ Novo documento' },
        { tab: 'documents', button: 'btn-group-new', label: '+ Novo grupo' },
      ],
    },
    upload: {
      emptyText: 'Aqui entram os atalhos de upload.',
      buttons: [{ tab: 'uploads', button: 'btn-upload-new', label: '+ Novo upload' }],
    },
    cmd: {
      emptyText: 'Nenhuma ação nesta aba.',
      buttons: [{ tab: 'commands', button: null, label: 'Personalizar comandos' }],
    },
  };

  function openActionsFromFlow(tab, buttonId = null) {
    const flowLabel = draft?.flow?.nome
      ? `Editando ação para o fluxo "${draft.flow.nome}".`
      : 'Você veio do editor de Fluxos.';
    if (typeof globalThis.selectSection === 'function') {
      globalThis.selectSection('templates-actions', { actionTab: tab, fromFlow: true, flowLabel });
    }
    if (buttonId) requestAnimationFrame(() => document.getElementById(buttonId)?.click());
  }

  function renderEmptyTab(tabId) {
    const info = LIBRARY_ACTIONS[tabId];
    return [el('p', { class: 'helper', text: info?.emptyText || 'Nenhuma ação nesta aba.' })];
  }

  function renderLibraryActions(tabId) {
    const buttons = LIBRARY_ACTIONS[tabId]?.buttons || [];
    if (!buttons.length) return null;
    return el('div', { class: 'fe-lib-actions' }, buttons.map((action) => el('button', {
      type: 'button',
      class: 'link-button fe-lib-create',
      onclick: () => openActionsFromFlow(action.tab, action.button),
    }, [action.label])));
  }

  function renderMoreOptions(flow) {
    const active = el('input', {
      type: 'checkbox',
      ...(flow.ativo ? { checked: true } : {}),
      onchange: (event) => { flow.ativo = event.target.checked; draft.dirty = true; },
    });
    return el('details', { class: 'fe-more' }, [
      el('summary', { text: 'Mais opções' }),
      el('label', { class: 'sync-option' }, [active, 'Fluxo ligado']),
    ]);
  }

  async function saveDraft() {
    if (!draft) return;
    const flow = clone(draft.flow);
    flow.nome = String(flow.nome || '').trim() || flowsApi.flowName(flow.etapas, prefs);
    if (flow.decisao) {
      flow.decisao.pergunta = String(flow.decisao.pergunta || '').trim() || 'Qual caminho seguir?';
      flow.decisao.opcoes = flow.decisao.opcoes.map((option, index) => ({ ...option, rotulo: String(option.rotulo || '').trim() || `Caminho ${index + 1}` }));
    }
    const triggerError = flow.gatilho
      ? flowsApi.validateTrigger(flow.gatilho, draft.originalId, state, prefs)
      : 'Defina o atalho do fluxo: é ele que roda o fluxo na paleta.';
    if (triggerError) {
      editorMessage = { text: triggerError, error: true };
      render();
      return;
    }
    const problems = problemsOf(flow);
    let note = '';
    if (problems.length) {
      flow.ativo = false;
      flow.revisar = true;
      note = ` Ficou desligado até resolver: ${problems[0].message}`;
    } else {
      delete flow.revisar;
    }
    const next = clone(state);
    if (draft.originalId) {
      next.flows = next.flows.map((item) => (item.id === draft.originalId ? { ...flow, id: draft.originalId } : item));
    } else {
      flow.id = '';
      next.flows.push(flow);
    }
    try {
      await persist(next);
    } catch (error) {
      editorMessage = { text: error?.message || 'Não foi possível salvar o fluxo.', error: true };
      render();
      return;
    }
    setListMessage(`Fluxo "${flow.nome}" salvo.${note}`, Boolean(note));
    closeEditor();
  }

  // Abre o atalho da etapa na aba correspondente de Ações (Encaminhamentos, Documentos, Uploads, Comandos).
  function openShortcut(ref) {
    const parsed = prefsApi.parseActionRef(ref);
    if (!parsed) return;
    const tab = ACTION_TAB_BY_KIND[parsed.kind];
    if (!tab) return;
    openActionsFromFlow(tab);
    const shortcut = parsed.kind === 'command' ? prefsApi.commandShortcut(prefs, parsed.id) : parsed.id;
    requestAnimationFrame(() => {
      const row = document.querySelector(`#${LIST_BY_KIND[parsed.kind]} .shortcut-row[data-shortcut="${CSS.escape(shortcut)}"]`);
      row?.querySelector('.row-actions button')?.click();
    });
  }

  function render() {
    root.classList.toggle('is-editor', screen === 'editor');
    if (!ready) {
      root.replaceChildren(el('p', { class: 'helper', text: 'Carregando fluxos…' }));
      return;
    }
    if (screen === 'editor' && draft) renderEditor();
    else renderList();
  }

  // Mudanças vindas do SUAP, de outra janela ou da conta do SIAGES.
  globalThis.chrome?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'sync') return;
    let changed = false;
    if (changes[prefsApi.STORAGE_KEY]) {
      prefs = prefsApi.normalize(changes[prefsApi.STORAGE_KEY].newValue);
      changed = true;
      // Encadeamento novo nos atalhos (ou preferências que chegaram depois): vira fluxo.
      if (ready) {
        const result = flowsApi.ensureMigrated(state, prefs);
        if (result.migrated) void persist(result.state).then(() => render()).catch(() => undefined);
      }
    }
    if (changes[flowsApi.STORAGE_KEY]) {
      const incoming = changes[flowsApi.STORAGE_KEY].newValue;
      state = incoming ? flowsApi.normalizeState(incoming) : flowsApi.normalizeState(null);
      changed = true;
      notifyChanged();
    }
    if (changed && ready && !(screen === 'editor' && root.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT')) render();
  });

  /** Usado pelas listas de atalhos: em quais fluxos a ação aparece, e trocar/remover a ação nos fluxos. */
  globalThis.SiagesFlowEditor = Object.freeze({
    isReady: () => ready,
    flowsUsing: (ref) => (ready ? flowsApi.flowsUsing(state, ref) : []),
    async remapRef(oldRef, newRef) {
      if (!ready) await loadAll();
      const next = flowsApi.remapRef(state, oldRef, newRef);
      if (flowsApi.signature(next) === flowsApi.signature(state)) return state;
      return persist(next);
    },
    open(flowId = null) {
      if (typeof globalThis.selectSection === 'function') globalThis.selectSection('templates-flows');
      if (flowId) openEditor(flowId);
      else if (screen !== 'editor') render();
    },
  });

  render();
  void loadAll();
})();
