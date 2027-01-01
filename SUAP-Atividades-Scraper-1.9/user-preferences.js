/**
 * Preferências do servidor para o que a extensão preenche no SUAP.
 *
 * Ficam em chrome.storage.sync como cópia local instantânea e são sincronizadas na conta do SIAGES
 * (tabela extension_user_preferences, isolada por tenant_id = auth.uid() via preferences-sync.js), sendo lidas por:
 * - command-palette.js: atalhos de encaminhamento ("encdg 498930"), de upload ("up 498930")
 *   e de documento ("despliq"), que clona um documento modelo do SUAP com assunto e texto;
 * - process-document.js: textos do modelo do despacho de liquidação enviados ao SIAGES
 *   e blocos ocultos da aba "Resumo" do painel do processo;
 * - popup.js: submenus de "Modelos e preenchimentos".
 *
 * Valores ausentes ou inválidos voltam ao padrão; o encaminhamento à DG/CN e o upload de liquidação
 * ("up") são os atalhos iniciais. Um atalho vale para uma só lista: não se repete entre as três.
 */
(function (scope) {
  'use strict';

  const STORAGE_KEY = 'siages-user-preferences';
  const VERSION = 3;
  const MAX_FORWARD_SHORTCUTS = 15;
  const MAX_UPLOAD_SHORTCUTS = 15;
  const MAX_DOCUMENT_SHORTCUTS = 15;
  // chrome.storage.sync aceita até 8 KB por item.
  const MAX_STORED_BYTES = 8000;
  const SHORTCUT_PATTERN = /^[a-z]{2,15}$/;

  // Atalhos nativos de processo e prefixos de busca da paleta: não podem ser reaproveitados.
  // "up" é o atalho inicial da lista de uploads e pode ser renomeado ou excluído.
  const RESERVED_SHORTCUTS = Object.freeze([
    'upload', 'doc', 'upld', 'anexar',
    'enc', 'encaminhar', 'despacho', 'tramitar',
    'proc', 'processo', 'processos',
    'vis', 'docs', 'arvore', 'timeline',
    'cie', 'ciencia', 'notificar',
    'ne', 'empenho', 'condh', 'conns', 'conob', 'con', 'contrato', 'contratos',
    'alu', 'aluno', 'alunos', 'mat', 'matricula',
    'docto', 'documento', 'documentos', 'tela', 'modulo',
    'dedcod', 'codded', 'deducao', 'ddf', 'print', 'printup', 'prints', 'solrecfin', 'sincronizar',
  ]);

  const PALETTE_COMMAND_SYSTEMS = Object.freeze([
    Object.freeze({ id: 'suap', label: 'SUAP', description: 'Processos, buscas e sincronização' }),
    Object.freeze({ id: 'siafi', label: 'SIAFI', description: 'Deduções, capturas e solicitação financeira' }),
    Object.freeze({ id: 'siages', label: 'SIAGES', description: 'Empenhos, RP/NP, contratos, atas, planejamento e módulos' }),
  ]);

  // Comandos fixos da paleta (command-palette.js). Só o atalho é configurável: a paleta troca o atalho
  // do servidor pelo atalho padrão antes de ler o texto, então o padrão continua funcionando.
  const PALETTE_COMMANDS = Object.freeze([
    Object.freeze({ id: 'enc', system: 'suap', shortcut: 'enc', label: 'Encaminhar processo', description: 'Encaminhamento com despacho', example: 'enc 498930' }),
    Object.freeze({ id: 'vis', system: 'suap', shortcut: 'vis', label: 'Árvore de documentos', description: 'Documentos e linha do tempo', example: 'vis 498930' }),
    Object.freeze({ id: 'cie', system: 'suap', shortcut: 'cie', label: 'Solicitar ciência', description: 'Notifica os interessados', example: 'cie 498930' }),
    Object.freeze({ id: 'upload', system: 'suap', shortcut: 'upload', label: 'Upload padrão', description: 'Upload com o primeiro atalho de Uploads', example: 'upload 498930' }),
    Object.freeze({ id: 'proc', system: 'suap', shortcut: 'proc', label: 'Buscar processo', description: 'Consulta de processos no SUAP', example: 'proc 23035.000123/2026-11' }),
    Object.freeze({ id: 'alu', system: 'suap', shortcut: 'alu', label: 'Buscar aluno', description: 'Registro acadêmico no SUAP', example: 'alu maria' }),
    Object.freeze({ id: 'doc', system: 'suap', shortcut: 'doc', label: 'Buscar documento', description: 'Documentos eletrônicos no SUAP', example: 'doc despacho' }),
    Object.freeze({ id: 'sincronizar', system: 'suap', shortcut: 'sincronizar', label: 'Sincronizar processos agora', description: 'No SUAP, lê as caixas configuradas', example: 'sincronizar' }),
    Object.freeze({ id: 'dedcod', system: 'siafi', shortcut: 'dedcod', label: 'Códigos históricos de dedução', description: 'Situações, DARF e natureza por CNPJ', example: 'dedcod' }),
    Object.freeze({ id: 'deducao', system: 'siafi', shortcut: 'deducao', label: 'Preencher dedução DOB035', description: 'No SIAFI, item aberto (também dob035)', example: 'deducao' }),
    Object.freeze({ id: 'ddf055', system: 'siafi', shortcut: 'ddf055', label: 'Preencher dedução DDF055', description: 'No SIAFI, código DARF, natureza, vencimento e valor', example: 'ddf055' }),
    Object.freeze({ id: 'print', system: 'siafi', shortcut: 'print', label: 'Capturar liquidação', description: 'No SIAFI, PDF e JSON', example: 'print' }),
    Object.freeze({ id: 'printup', system: 'siafi', shortcut: 'printup', label: 'Capturar e anexar no SUAP', description: 'No SIAFI, abre o upload do processo', example: 'printup' }),
    Object.freeze({ id: 'prints', system: 'siafi', shortcut: 'prints', label: 'Capturar liquidações em lote', description: 'No SIAFI, do primeiro ao último DH da lista', example: 'prints 2026RP000261 2026RP000268' }),
    Object.freeze({ id: 'solrecfin', system: 'siafi', shortcut: 'solrecfin', label: 'Solicitar financeiro', description: 'Soma das capturas por código e fonte e relatório mensal', example: 'solrecfin' }),
    Object.freeze({ id: 'ne', system: 'siages', shortcut: 'ne', label: 'Buscar empenho', description: 'Saldo e dados da nota de empenho', example: 'ne 2026NE000123' }),
    Object.freeze({ id: 'condh', system: 'siages', shortcut: 'condh', label: 'Consultar RP/NP', description: 'Documentos hábeis por CPF/CNPJ ou número', example: 'condh 12345678000190' }),
    Object.freeze({ id: 'conns', system: 'siages', shortcut: 'conns', label: 'Consultar NS', description: 'Liquidações do Portal por número, empenho ou favorecido', example: 'conns 2026NS001905' }),
    Object.freeze({ id: 'conob', system: 'siages', shortcut: 'conob', label: 'Consultar OB', description: 'Pagamentos do Portal por número, empenho ou favorecido', example: 'conob 2026OB000418' }),
    Object.freeze({ id: 'comprar', system: 'siages', shortcut: 'comprar', label: 'Comprar por ata', description: 'Atas do campus, do IFRN e opções de carona', example: 'comprar papel A4' }),
    Object.freeze({ id: 'credito', system: 'siages', shortcut: 'credito', label: 'Crédito disponível', description: 'Saldo por PTRES e PI do último relatório', example: 'credito 231796' }),
    Object.freeze({ id: 'desc', system: 'siages', shortcut: 'desc', label: 'Descentralizações', description: 'Notas de crédito recebidas pelo campus', example: 'desc 2026NC001226' }),
    Object.freeze({ id: 'atividade', system: 'siages', shortcut: 'atividade', label: 'Atividades do planejamento', description: 'Valor planejado e saldo de cada atividade', example: 'atividade manutenção' }),
    Object.freeze({ id: 'con', system: 'siages', shortcut: 'con', label: 'Buscar contrato', description: 'Contratos e dossiê', example: 'con 12/2026' }),
    Object.freeze({ id: 'tela', system: 'siages', shortcut: 'tela', label: 'Buscar tela do SIAGES', description: 'Módulos do SIAGES', example: 'tela empenhos' }),
  ]);
  const PALETTE_COMMAND_DEFAULTS = PALETTE_COMMANDS.map((command) => command.shortcut);
  const isReservedShortcut = (shortcut) => RESERVED_SHORTCUTS.includes(shortcut) || PALETTE_COMMAND_DEFAULTS.includes(shortcut);

  const CHAIN_KINDS = Object.freeze(['forward', 'upload', 'document', 'command', 'despacho', 'grupo']);
  // Apenas comandos operacionais com ponto claro de conclusão participam do encadeamento automático.
  // Pesquisas (ne, condh, conns, conob, proc, alu, doc, con, tela, dedcod, comprar, credito, desc, atividade) ficam de fora.
  const COMMAND_CHAIN_RULES = Object.freeze({
    enc: Object.freeze({ fromScope: 'suap', toScope: 'suap' }),
    cie: Object.freeze({ fromScope: 'suap', toScope: 'suap' }),
    upload: Object.freeze({ fromScope: 'suap', toScope: 'suap' }),
    vis: Object.freeze({ fromScope: '', toScope: 'suap' }),
    sincronizar: Object.freeze({ fromScope: '', toScope: 'suap' }),
    deducao: Object.freeze({ fromScope: 'siafi', toScope: 'siafi' }),
    ddf055: Object.freeze({ fromScope: 'siafi', toScope: 'siafi' }),
    print: Object.freeze({ fromScope: 'siafi', toScope: 'siafi' }),
    printup: Object.freeze({ fromScope: 'suap', toScope: 'siafi' }),
    solrecfin: Object.freeze({ fromScope: '', toScope: 'siafi' }),
  });

  const DEFAULT_FORWARD_SHORTCUT = Object.freeze({
    shortcut: 'encdg',
    title: 'Encaminhar à DG para Autorização de Pagamento',
    semDespacho: false,
    despacho: 'Ao Diretor geral para autorização de pagamento',
    campus: Object.freeze({ id: '3', text: 'CN' }),
    setor: Object.freeze({ id: '841', text: 'DG/CN' }),
    papel: '',
  });
  const DEFAULT_SEM_DESPACHO_SHORTCUT = Object.freeze({
    shortcut: 'encs',
    title: 'Encaminhar sem despacho',
    semDespacho: true,
    despacho: '',
    campus: null,
    setor: null,
    papel: '',
  });
  const MAX_PAPEL_ORDER = 10;

  // UASG do campus vinculado em "Sua conta" → sigla do campus no SUAP. O encdg inicial vai para a
  // Direção-Geral desse campus (setor DG/<sigla>). A Reitoria não tem DG e fica sem destino automático.
  const CAMPUS_SIGLA_BY_UASG = Object.freeze({
    '158366': 'CN', '158371': 'AP', '158370': 'CA', '154839': 'CANG', '154838': 'CM',
    '158367': 'IP', '158373': 'JC', '158887': 'LAJ', '158375': 'MC', '158365': 'MO',
    '158369': 'CNAT', '152711': 'CH', '158368': 'ZN', '152757': 'NC', '158882': 'PAAS',
    '152756': 'PAR', '158374': 'PF', '158372': 'SC', '154582': 'SGA', '158897': 'SM',
    '154840': 'SPP', '158896': 'TOU', '158898': 'UMZ',
  });

  const DEFAULT_UPLOAD = Object.freeze({
    tipoConferencia: 'Cópia Simples',
    tipoDocumento: 'Liquidação',
    assunto: 'Liquidação',
  });

  const DEFAULT_UPLOAD_SHORTCUT = Object.freeze({
    shortcut: 'up',
    title: 'Upload de liquidação',
    ...DEFAULT_UPLOAD,
  });

  // Atalho de documento: clona no SUAP o documento modelo (ID do documento) e preenche assunto e texto.
  const DOCUMENT_TEXT_MAX = 3000;

  // Em branco, o SIAGES usa o texto padrão. {campus} vira o nome do campus vinculado à conta.
  const DESPACHO_FIELDS = Object.freeze({
    destinatario: { multiline: false, max: 300 },
    assunto: { multiline: false, max: 200 },
    encaminhamento: { multiline: true, max: 1500 },
    fecho: { multiline: true, max: 300 },
  });

  // Modelos do despacho de liquidação gerado pelo SIAGES, um por finalidade. O texto padrão é o mesmo de
  // src/lib/despachoModelo.ts (DESPACHO_TEMPLATE_DEFAULTS; um teste compara). A preferência guarda só o que
  // o servidor mudou, em despachoModelos[finalidade][campo].
  const DESPACHO_TEMPLATE_FIELDS = Object.freeze({
    destinatario: { multiline: false, max: 300 },
    assunto: { multiline: false, max: 200 },
    texto: { multiline: true, max: 3800 },
  });
  const DESPACHO_CORPO_MAX = 2000;

  const DESPACHO_VARIABLES = Object.freeze([
    Object.freeze({ name: 'processo', description: 'Número do processo' }),
    Object.freeze({ name: 'favorecido', description: 'Favorecido (em maiúsculas)' }),
    Object.freeze({ name: 'valor', description: 'Valor da liquidação' }),
    Object.freeze({ name: 'empenho', description: 'Empenho(s)' }),
    Object.freeze({ name: 'objeto', description: 'Objeto do serviço ou da aquisição' }),
    Object.freeze({ name: 'contrato', description: 'Número do contrato' }),
    Object.freeze({ name: 'projeto', description: 'Nome do projeto' }),
    Object.freeze({ name: 'edital', description: 'Número do edital' }),
    Object.freeze({ name: 'campus', description: 'Campus vinculado à conta' }),
  ]);

  const DESPACHO_COMMON_DEFAULTS = Object.freeze({
    destinatario: 'À Coordenação de Finanças e Contratos do Campus {campus}',
    assunto: 'Autorização para a Liquidação da Despesa',
    encaminhamento: 'Na sequência, encaminhe-se o processo à Direção-Geral para análise e posterior autorização do pagamento, em conformidade com o cronograma e a disponibilidade orçamentária desta unidade.',
    fecho: 'Atenciosamente,',
  });

  const auxilioCorpo = (programa) =>
    `Considerando a regularidade dos documentos apresentados e o acompanhamento do ${programa}[[ (Processo nº {processo})]], **AUTORIZO** a liquidação da despesa no valor de {valor}, referente ao empenho {empenho}.`;

  const DESPACHO_MODELOS = Object.freeze([
    Object.freeze({ id: 'servico', code: 'servico', label: 'Serviço', corpo: 'Considerando a regularidade da documentação apresentada e o ateste da prestação de serviços de {objeto}[[, referente ao contrato {contrato}]], no âmbito do Campus {campus}[[ (Processo nº {processo})]], **AUTORIZO** a liquidação da despesa no valor de {valor}, referente ao empenho {empenho}, em favor de {favorecido}.' }),
    Object.freeze({ id: 'aquisicao', code: 'aquisicao', label: 'Aquisição', corpo: 'Considerando a regularidade da documentação apresentada e o ateste do fornecimento de {objeto}[[, referente ao contrato {contrato}]], no âmbito do Campus {campus}[[ (Processo nº {processo})]], **AUTORIZO** a liquidação da despesa no valor de {valor}, referente ao empenho {empenho}, em favor de {favorecido}.' }),
    Object.freeze({ id: 'projeto', code: 'projeto', label: 'Projeto (bolsas)', corpo: 'Considerando a regularidade da documentação apresentada e o ateste da execução das atividades pelo(s) bolsista(s) {favorecido}, no âmbito do projeto "{projeto}", aprovado no Edital nº {edital}[[ (Processo nº {processo})]], **AUTORIZO** a liquidação da despesa no valor de {valor}, referente ao empenho {empenho}.' }),
    Object.freeze({ id: 'bolsa-sem-projeto', code: 'bolsa', label: 'Bolsa sem projeto', corpo: 'Considerando a regularidade da documentação apresentada e o ateste da execução das atividades pelo(s) bolsista(s) {favorecido}[[ (Processo nº {processo})]], **AUTORIZO** a liquidação da despesa no valor de {valor}, referente ao empenho {empenho}.' }),
    Object.freeze({ id: 'auxilio-transporte', code: 'transporte', label: 'Auxílio-transporte', corpo: auxilioCorpo('Programa de Auxílio-Transporte') }),
    Object.freeze({ id: 'pafe', code: 'pafe', label: 'PAFE', corpo: auxilioCorpo('Programa de Apoio à Formação Estudantil (PAFE)') }),
    Object.freeze({ id: 'auxilio-moradia', code: 'moradia', label: 'Auxílio-moradia', corpo: auxilioCorpo('Programa de Auxílio-Moradia') }),
  ]);
  const DESPACHO_MODELO_IDS = DESPACHO_MODELOS.map((modelo) => modelo.id);
  // Grupos de documentos montados pelo servidor (Automações > Modelos de documentos > Grupos). Cada grupo é
  // uma etapa de fluxo "grupo:<id>": só despachos abrem o gerador do SIAGES como hoje (o servidor escolhe o
  // modelo ali); com atalhos de documento, a faixa do fluxo mostra um botão por documento do grupo.
  const MAX_DOCUMENT_GROUPS = 10;
  const MAX_GROUP_MEMBERS = 15;

  // Grupo inicial de toda conta: é um grupo como os outros (muda de nome, de membros ou é excluído).
  const DEFAULT_DOCUMENT_GROUP = Object.freeze({
    nome: 'Despachos de liquidação',
    membros: Object.freeze(DESPACHO_MODELOS.map((modelo) => `despacho:${modelo.code}`)),
  });

  const DESPACHO_PLACEHOLDERS = Object.freeze({
    destinatario: 'À Coordenação de Finanças e Contratos do Campus {campus}',
    assunto: 'Autorização para a Liquidação da Despesa',
    encaminhamento: 'Na sequência, encaminhe-se o processo à Direção-Geral para análise e posterior autorização do pagamento, em conformidade com o cronograma e a disponibilidade orçamentária desta unidade.',
    fecho: 'Atenciosamente,',
  });

  // Blocos da aba "Resumo" do painel SIAGES nas páginas de processo do SUAP (process-document.js).
  // A preferência guarda só os ocultos: um bloco novo aparece por padrão.
  const SUMMARY_BLOCKS = Object.freeze([
    Object.freeze({ id: 'beneficiario', label: 'Beneficiário', description: 'Nome e CPF/CNPJ' }),
    Object.freeze({ id: 'orcamentario', label: 'Orçamentário', description: 'Empenhos com saldo e liquidações' }),
    Object.freeze({ id: 'rps-nps', label: 'RPs / NPs', description: 'Documentos hábeis do beneficiário' }),
    Object.freeze({ id: 'documento-pagamento', label: 'Documento e pagamento', description: 'Valor, NS, contrato e notas fiscais' }),
    Object.freeze({ id: 'dados-bancarios', label: 'Dados bancários', description: 'Banco, agência e conta' }),
    Object.freeze({ id: 'retencoes-empenhos', label: 'Retenções e empenhos', description: 'Tributos retidos e empenhos' }),
    Object.freeze({ id: 'conclusao', label: 'Conclusão', description: 'NS registrada e análise, após a conclusão' }),
    Object.freeze({ id: 'caminho-processo', label: 'Caminho do processo', description: 'Etapas do mapeamento e etapa atual' }),
    Object.freeze({ id: 'lista-credores', label: 'Lista de credores', description: 'Situação da LC do processo' }),
  ]);
  const SUMMARY_BLOCK_IDS = SUMMARY_BLOCKS.map((block) => block.id);
  const SUMMARY_BLOCKS_POLICY_KEY = 'siages-summary-blocks-policy';
  const SUMMARY_BLOCKS_POLICY_SETTING_KEY = 'extension_summary_blocks_policy';

  function normalizeSummaryBlocksPolicy(raw) {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) && raw.value && typeof raw.value === 'object'
      ? raw.value
      : raw;
    const list = Array.isArray(source)
      ? source
      : Array.isArray(source?.hiddenBlocks)
        ? source.hiddenBlocks
        : [];
    return SUMMARY_BLOCK_IDS.filter((id) => list.includes(id));
  }

  const singleLine = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const multiLine = (value, max) => String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);

  function normalizeShortcut(value) {
    return String(value ?? '').trim().toLowerCase().replace(/\s+/g, '');
  }

  function normalizeOption(value) {
    const id = singleLine(value?.id, 20);
    if (!/^\d+$/.test(id)) return null;
    return { id, text: singleLine(value?.text, 200) || id };
  }

  function normalizeTemplateId(value) {
    const id = singleLine(value, 20);
    return /^\d+$/.test(id) ? id : '';
  }

  /** Posição 1-based do perfil na lista do SUAP ("#1", "#2"…), ou 0 quando for nome ou vazio. */
  function parsePapelOrder(value) {
    const match = singleLine(value, 20).match(/^#([1-9]\d*)$/);
    return match ? Number(match[1]) : 0;
  }

  function formatPapelOrder(order) {
    const num = Number(order);
    return Number.isInteger(num) && num >= 1 ? `#${num}` : '';
  }

  function describePapel(value) {
    const clean = singleLine(value, 120);
    if (!clean) return '';
    const order = parsePapelOrder(clean);
    return order > 0 ? `${order}º perfil` : `perfil ${clean}`;
  }

  function parseActionRef(raw) {
    let rawKind = '';
    let rawId = '';
    if (typeof raw === 'string') {
      const match = raw.trim().match(/^([a-z]+):(.*)$/i);
      if (!match) return null;
      rawKind = match[1].toLowerCase();
      rawId = match[2];
    } else if (raw && typeof raw === 'object') {
      rawKind = String(raw.kind || '').trim().toLowerCase();
      rawId = raw.id;
    } else {
      return null;
    }
    if (!CHAIN_KINDS.includes(rawKind)) return null;
    if (rawKind === 'command') {
      const id = String(rawId ?? '').trim().toLowerCase().replace(/\s+/g, '');
      if (!/^[a-z0-9]{2,20}$/.test(id)) return null;
      return { kind: rawKind, id };
    }
    const id = normalizeShortcut(rawId);
    if (!SHORTCUT_PATTERN.test(id)) return null;
    return { kind: rawKind, id };
  }

  function formatActionRef(kind, id) {
    const parsed = parseActionRef(kind && typeof kind === 'object' ? kind : { kind, id });
    return parsed ? `${parsed.kind}:${parsed.id}` : '';
  }

  function normalizeNextAction(raw) {
    const parsed = parseActionRef(raw);
    return parsed ? `${parsed.kind}:${parsed.id}` : '';
  }

  function actionChainScopes(ref) {
    const rawKind = typeof ref === 'string'
      ? ref.trim().split(':', 1)[0]?.toLowerCase()
      : String(ref?.kind || '').trim().toLowerCase();
    if (rawKind === 'forward' || rawKind === 'upload' || rawKind === 'document') {
      return { fromScope: 'suap', toScope: 'suap' };
    }
    if (rawKind === 'command') {
      const rawId = typeof ref === 'string'
        ? ref.trim().slice(rawKind.length + 1).trim().toLowerCase()
        : String(ref?.id || '').trim().toLowerCase();
      return COMMAND_CHAIN_RULES[rawId] || { fromScope: '', toScope: '' };
    }
    return { fromScope: '', toScope: '' };
  }

  const canCommandChainFrom = (commandId) => Boolean(COMMAND_CHAIN_RULES[commandId]?.fromScope);
  const canCommandChainTo = (commandId) => Boolean(COMMAND_CHAIN_RULES[commandId]?.toScope);
  const canActionChainFrom = (ref) => Boolean(actionChainScopes(ref).fromScope);
  const canActionChainTo = (ref) => Boolean(actionChainScopes(ref).toScope);

  function isChainCompatible(sourceRef, targetRef) {
    const fromScope = actionChainScopes(sourceRef).fromScope;
    const toScope = actionChainScopes(targetRef).toScope;
    return Boolean(fromScope && toScope && fromScope === toScope);
  }

  function normalizeForwardShortcut(raw) {
    const semDespacho = Boolean(raw?.semDespacho);
    const nextAction = normalizeNextAction(raw?.nextAction);
    return {
      shortcut: normalizeShortcut(raw?.shortcut),
      title: singleLine(raw?.title, 120),
      semDespacho,
      despacho: semDespacho ? '' : multiLine(raw?.despacho, 2000),
      campus: normalizeOption(raw?.campus),
      setor: normalizeOption(raw?.setor),
      papel: singleLine(raw?.papel, 120),
      ...(nextAction ? { nextAction } : {}),
    };
  }

  function normalizeUploadShortcut(raw) {
    const nextAction = normalizeNextAction(raw?.nextAction);
    return {
      shortcut: normalizeShortcut(raw?.shortcut),
      title: singleLine(raw?.title, 120),
      tipoConferencia: singleLine(raw?.tipoConferencia, 120),
      tipoDocumento: singleLine(raw?.tipoDocumento, 120),
      assunto: singleLine(raw?.assunto, 120),
      ...(nextAction ? { nextAction } : {}),
    };
  }

  // Campos do formulário de clonagem do SUAP guardados no modelo: só o escolhido (nome do campo, rótulo,
  // valor e o texto da opção). As opções vêm do próprio SUAP na hora de editar (parseSuapCloneForm).
  const MAX_DOCUMENT_FIELDS = 12;
  // Campos que a extensão já preenche (assunto, texto) ou que não são escolha do usuário.
  const SUAP_FIELD_IGNORED = new Set(['csrfmiddlewaretoken', 'assunto', 'texto', 'corpo', 'conteudo', 'next', '_save', '_continue', '_addanother']);
  const FIELD_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_\-]{0,59}$/;

  function normalizeDocumentFields(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const field of raw) {
      const name = String(field?.name || '').trim();
      if (!FIELD_NAME_PATTERN.test(name) || seen.has(name) || SUAP_FIELD_IGNORED.has(name)) continue;
      const value = singleLine(field?.value, 200);
      seen.add(name);
      out.push({
        name,
        label: singleLine(field?.label, 80) || name,
        value,
        text: singleLine(field?.text, 120) || value,
      });
      if (out.length >= MAX_DOCUMENT_FIELDS) break;
    }
    return out;
  }

  function normalizeDocumentShortcut(raw) {
    const nextAction = normalizeNextAction(raw?.nextAction);
    const campos = normalizeDocumentFields(raw?.campos);
    return {
      shortcut: normalizeShortcut(raw?.shortcut),
      title: singleLine(raw?.title, 120),
      templateId: normalizeTemplateId(raw?.templateId),
      assunto: singleLine(raw?.assunto, 200),
      texto: multiLine(raw?.texto, DOCUMENT_TEXT_MAX),
      ...(campos.length ? { campos } : {}),
      ...(nextAction ? { nextAction } : {}),
    };
  }


  function suapFieldLabel(doc, element) {
    const clean = (text) => singleLine(String(text || '').replace(/[:*]+\s*$/, ''), 80);
    if (element.id && element.type !== 'radio') {
      const label = doc.querySelector(`label[for="${element.id.replace(/"/g, '')}"]`);
      if (label && clean(label.textContent)) return clean(label.textContent);
    }
    const legend = element.closest('fieldset')?.querySelector('legend');
    const row = element.closest('.form-row, .field-box, .form-group, tr, p, div');
    const rowLabel = row?.querySelector('label, th, dt');
    if (element.type === 'radio' && rowLabel && rowLabel.getAttribute('for') !== element.id && clean(rowLabel.textContent)) return clean(rowLabel.textContent);
    if (legend && clean(legend.textContent)) return clean(legend.textContent);
    if (rowLabel && clean(rowLabel.textContent)) return clean(rowLabel.textContent);
    return element.name;
  }

  /**
   * Lê o formulário de clonagem de documento do SUAP (HTML ou Document) e devolve os campos com as opções
   * que o próprio SUAP oferece: [{name, label, type: 'select'|'radio'|'checkbox'|'text', options, value, text, required}].
   * Listas carregadas por busca (sem opções no HTML) voltam com remote: true, para o usuário preencher no SUAP.
   */
  function parseSuapCloneForm(source) {
    let doc = source;
    if (typeof source === 'string') {
      if (typeof DOMParser !== 'function') return [];
      doc = new DOMParser().parseFromString(source, 'text/html');
    }
    if (!doc?.querySelector) return [];
    const subject = doc.querySelector('#id_assunto, [name="assunto"]');
    const form = subject?.closest('form')
      || Array.from(doc.querySelectorAll('form')).find((item) => String(item.getAttribute('method') || '').toLowerCase() === 'post' && !/logout/.test(item.getAttribute('action') || ''));
    if (!form) return [];
    const fields = [];
    const byName = new Map();
    for (const element of Array.from(form.querySelectorAll('select, input, textarea'))) {
      const name = String(element.getAttribute('name') || '').trim();
      if (!FIELD_NAME_PATTERN.test(name) || SUAP_FIELD_IGNORED.has(name)) continue;
      const tag = element.tagName.toLowerCase();
      const type = String(element.getAttribute('type') || (tag === 'input' ? 'text' : tag)).toLowerCase();
      if (['hidden', 'submit', 'button', 'reset', 'file', 'password', 'image'].includes(type)) continue;
      if (element.closest('[hidden]') || /display\s*:\s*none/i.test(element.closest('.form-row')?.getAttribute('style') || '')) continue;
      const required = element.hasAttribute('required') || Boolean(element.closest('.required, .form-row.required'));
      if (tag === 'select') {
        if (element.multiple) continue;
        const options = Array.from(element.options).filter((opt) => String(opt.value) !== '').map((opt) => ({ value: String(opt.value), text: singleLine(opt.textContent, 120) }));
        const selected = Array.from(element.options).find((opt) => opt.selected && String(opt.value) !== '');
        const field = {
          name, label: suapFieldLabel(doc, element), type: 'select', options,
          value: selected ? String(selected.value) : '', text: selected ? singleLine(selected.textContent, 120) : '', required,
          ...(options.length ? {} : { remote: true }),
        };
        byName.set(name, field);
        fields.push(field);
      } else if (type === 'radio') {
        let field = byName.get(name);
        if (!field) {
          field = { name, label: suapFieldLabel(doc, element), type: 'radio', options: [], value: '', text: '', required };
          byName.set(name, field);
          fields.push(field);
        }
        const optionLabel = (element.id && doc.querySelector(`label[for="${element.id.replace(/"/g, '')}"]`)?.textContent) || element.closest('label')?.textContent || element.value;
        field.options.push({ value: String(element.value), text: singleLine(optionLabel, 120) });
        if (element.checked) { field.value = String(element.value); field.text = singleLine(optionLabel, 120); }
      } else if (type === 'checkbox') {
        if (byName.has(name)) continue;
        const field = { name, label: suapFieldLabel(doc, element), type: 'checkbox', options: [{ value: 'on', text: 'Sim' }, { value: '', text: 'Não' }], value: element.checked ? 'on' : '', text: element.checked ? 'Sim' : 'Não', required: false };
        byName.set(name, field);
        fields.push(field);
      } else if (!byName.has(name)) {
        const value = singleLine(element.value || element.textContent || '', 200);
        const field = { name, label: suapFieldLabel(doc, element), type: 'text', options: [], value, text: value, required };
        byName.set(name, field);
        fields.push(field);
      }
    }
    return fields.slice(0, 30);
  }

  // Regras do atalho comuns às três listas; others traz os atalhos de todas as listas, menos o editado.
  function validateShortcutName(item, others) {
    if (!SHORTCUT_PATTERN.test(item?.shortcut || '')) return 'O atalho deve ter de 2 a 15 letras, sem números, acentos ou espaços.';
    if (isReservedShortcut(item.shortcut)) return `"${item.shortcut}" já é um comando da paleta. Escolha outro atalho.`;
    if (others.some((other) => other.shortcut === item.shortcut)) return `O atalho "${item.shortcut}" já está em uso.`;
    return '';
  }

  /** Atalho de comando fixo: o padrão do próprio comando é aceito (volta ao padrão); os demais seguem as regras. */
  function validateCommandShortcut(commandId, shortcut, others = []) {
    const command = PALETTE_COMMANDS.find((item) => item.id === commandId);
    if (!command) return 'Comando desconhecido.';
    if (shortcut === command.shortcut) return '';
    return validateShortcutName({ shortcut }, others);
  }

  function commandShortcut(preferences, commandId) {
    const command = PALETTE_COMMANDS.find((item) => item.id === commandId);
    return preferences?.commandShortcuts?.[commandId] || command?.shortcut || '';
  }

  /** Mensagem de erro em português, ou '' quando o atalho é válido diante dos demais. */
  function validateForwardShortcut(item, others = []) {
    const nameError = validateShortcutName(item, others);
    if (nameError) return nameError;
    if (item.semDespacho) {
      if (item.campus && !item.setor) return 'Escolha o setor de destino na lista do SUAP (ou deixe o campus em branco).';
      if (item.setor && !item.campus) return 'Escolha o campus de destino na lista do SUAP.';
      return '';
    }
    if (!item.campus) return 'Escolha o campus de destino na lista do SUAP.';
    if (!item.setor) return 'Escolha o setor de destino na lista do SUAP.';
    return '';
  }

  function validateUploadShortcut(item, others = []) {
    const nameError = validateShortcutName(item, others);
    if (nameError) return nameError;
    if (!item.tipoDocumento) return 'Informe o tipo de documento do upload.';
    return '';
  }

  function validateDocumentShortcut(item, others = []) {
    const nameError = validateShortcutName(item, others);
    if (nameError) return nameError;
    if (!item.templateId) return 'Informe o ID do documento modelo no SUAP (só números).';
    if (!item.assunto) return 'Informe o assunto do documento.';
    return '';
  }

  function forwardTitle(item) {
    if (item?.title) return item.title;
    if (item?.semDespacho) {
      return item?.setor?.text ? `Encaminhar sem despacho para ${item.setor.text}` : 'Encaminhar sem despacho';
    }
    return `Encaminhar para ${item?.setor?.text || 'o setor configurado'}`;
  }

  function uploadTitle(item) {
    return item?.title || `Upload: ${item?.tipoDocumento || 'documento'}`;
  }

  function documentTitle(item) {
    return item?.title || `Documento: ${item?.assunto || 'modelo do SUAP'}`;
  }

  /** Atalhos configurados nas três listas, com a lista de origem e a posição. */
  function allShortcuts(preferences) {
    const prefs = preferences || {};
    return [
      ...Object.entries(prefs.commandShortcuts || {}).map(([id, shortcut]) => ({ shortcut, kind: 'command', index: id })),
      ...(prefs.forwardShortcuts || []).map((item, index) => ({ shortcut: item.shortcut, kind: 'forward', index })),
      ...(prefs.uploadShortcuts || []).map((item, index) => ({ shortcut: item.shortcut, kind: 'upload', index })),
      ...(prefs.documentShortcuts || []).map((item, index) => ({ shortcut: item.shortcut, kind: 'document', index })),
    ];
  }

  function actionExists(ref, preferences) {
    const parsed = parseActionRef(ref);
    if (!parsed) return false;
    const prefs = preferences || {};
    if (parsed.kind === 'command') return PALETTE_COMMANDS.some((item) => item.id === parsed.id);
    if (parsed.kind === 'forward') return (prefs.forwardShortcuts || []).some((item) => item.shortcut === parsed.id);
    if (parsed.kind === 'upload') return (prefs.uploadShortcuts || []).some((item) => item.shortcut === parsed.id);
    if (parsed.kind === 'document') return (prefs.documentShortcuts || []).some((item) => item.shortcut === parsed.id);
    return false;
  }

  function getNextAction(preferences, ref) {
    const parsed = parseActionRef(ref);
    if (!parsed || !preferences) return '';
    if (parsed.kind === 'command') return normalizeNextAction(preferences.commandNextActions?.[parsed.id]);
    const listKey = parsed.kind === 'forward' ? 'forwardShortcuts'
      : (parsed.kind === 'upload' ? 'uploadShortcuts' : 'documentShortcuts');
    const item = (preferences[listKey] || []).find((entry) => entry.shortcut === parsed.id);
    return normalizeNextAction(item?.nextAction);
  }

  function describeActionRef(ref, preferences) {
    const parsed = parseActionRef(ref);
    if (!parsed) return null;
    const key = `${parsed.kind}:${parsed.id}`;
    const prefs = preferences || {};
    let shortcut = '';
    let title = '';
    if (parsed.kind === 'command') {
      const command = PALETTE_COMMANDS.find((item) => item.id === parsed.id);
      if (!command) return null;
      shortcut = commandShortcut(prefs, command.id);
      title = command.label;
    } else if (parsed.kind === 'forward') {
      const item = (prefs.forwardShortcuts || []).find((entry) => entry.shortcut === parsed.id);
      if (!item) return null;
      shortcut = item.shortcut;
      title = forwardTitle(item);
    } else if (parsed.kind === 'upload') {
      const item = (prefs.uploadShortcuts || []).find((entry) => entry.shortcut === parsed.id);
      if (!item) return null;
      shortcut = item.shortcut;
      title = uploadTitle(item);
    } else if (parsed.kind === 'document') {
      const item = (prefs.documentShortcuts || []).find((entry) => entry.shortcut === parsed.id);
      if (!item) return null;
      shortcut = item.shortcut;
      title = documentTitle(item);
    } else if (parsed.kind === 'despacho') {
      // Despacho de liquidação do SIAGES: o id é o código do modelo (servico, aquisicao, bolsa...).
      const modelo = DESPACHO_MODELOS.find((entry) => entry.code === parsed.id);
      if (!modelo) return null;
      shortcut = modelo.code;
      title = `Despacho de liquidação: ${modelo.label}`;
    } else if (parsed.kind === 'grupo') {
      const group = (prefs.documentGroups || []).find((entry) => entry.id === parsed.id);
      if (!group) return null;
      shortcut = group.id;
      title = `Grupo: ${group.nome}`;
    }
    return {
      ref: key,
      kind: parsed.kind,
      id: parsed.id,
      shortcut,
      title,
      label: `${shortcut} — ${title}`,
      shortLabel: shortcut,
    };
  }

  function findNextActionCycle(sourceRef, targetRef, preferences) {
    const startKey = normalizeNextAction(sourceRef);
    const firstTarget = normalizeNextAction(targetRef);
    if (!firstTarget) return null;
    const path = startKey ? [startKey] : [];
    const visited = new Set(path);
    let current = firstTarget;
    let guard = 0;
    while (current && guard < 100) {
      guard += 1;
      if (visited.has(current)) {
        const startIdx = path.indexOf(current);
        return startIdx >= 0 ? [...path.slice(startIdx), current] : [...path, current];
      }
      path.push(current);
      visited.add(current);
      current = getNextAction(preferences, current);
    }
    return null;
  }

  function validateNextAction(sourceRef, targetRef, preferences) {
    const rawTarget = String(targetRef ?? '').trim();
    if (!rawTarget) return '';
    const targetKey = normalizeNextAction(rawTarget);
    if (!targetKey) return 'Próxima automação inválida.';
    if (!canActionChainFrom(sourceRef)) {
      return 'Esta automação não suporta executar uma próxima ação automaticamente.';
    }
    const sourceKey = normalizeNextAction(sourceRef);
    if (sourceKey && sourceKey === targetKey) {
      return 'Um atalho não pode executar a si mesmo na próxima ação.';
    }
    if (!actionExists(targetKey, preferences)) {
      return 'A próxima automação escolhida não existe mais.';
    }
    if (!canActionChainTo(targetKey)) {
      return 'A próxima automação escolhida não pode ser executada automaticamente.';
    }
    if (!isChainCompatible(sourceRef, targetKey)) {
      return 'A próxima ação escolhida não é compatível com esta automação.';
    }
    const cycle = findNextActionCycle(sourceKey || sourceRef, targetKey, preferences);
    if (cycle) {
      const labels = cycle.map((ref) => describeActionRef(ref, preferences)?.shortLabel || ref.split(':')[1] || ref).join(' → ');
      return `Esse encadeamento cria um ciclo (${labels}).`;
    }
    return '';
  }

  function listChainTargetGroups(sourceRef, preferences) {
    if (!canActionChainFrom(sourceRef)) return [];
    const prefs = preferences || {};
    const groupDefs = [
      { id: 'forward', label: 'Encaminhamentos', refs: (prefs.forwardShortcuts || []).map((item) => `forward:${item.shortcut}`) },
      { id: 'upload', label: 'Uploads', refs: (prefs.uploadShortcuts || []).map((item) => `upload:${item.shortcut}`) },
      { id: 'document', label: 'Modelos de documentos', refs: (prefs.documentShortcuts || []).map((item) => `document:${item.shortcut}`) },
      { id: 'command', label: 'Comandos da paleta', refs: PALETTE_COMMANDS.map((cmd) => `command:${cmd.id}`) },
    ];
    return groupDefs
      .map((group) => ({
        id: group.id,
        label: group.label,
        items: group.refs
          .filter((ref) => !validateNextAction(sourceRef, ref, prefs))
          .map((ref) => describeActionRef(ref, prefs))
          .filter(Boolean),
      }))
      .filter((group) => group.items.length > 0);
  }

  function remapNextActionRefs(preferences, oldRef, newRef) {
    const oldKey = normalizeNextAction(oldRef);
    const newKey = normalizeNextAction(newRef);
    if (!oldKey || !preferences || oldKey === newKey) return preferences;
    const rewriteItem = (item) => {
      if (normalizeNextAction(item?.nextAction) !== oldKey) return item;
      const { nextAction: _removed, ...rest } = item;
      return newKey ? { ...rest, nextAction: newKey } : rest;
    };
    const nextCommandActions = { ...(preferences.commandNextActions || {}) };
    for (const [cmdId, target] of Object.entries(nextCommandActions)) {
      if (normalizeNextAction(target) === oldKey) {
        if (newKey) nextCommandActions[cmdId] = newKey;
        else delete nextCommandActions[cmdId];
      }
    }
    return {
      ...preferences,
      forwardShortcuts: (preferences.forwardShortcuts || []).map(rewriteItem),
      uploadShortcuts: (preferences.uploadShortcuts || []).map(rewriteItem),
      documentShortcuts: (preferences.documentShortcuts || []).map(rewriteItem),
      commandNextActions: nextCommandActions,
    };
  }

  function findDependentNextActions(preferences, targetRef) {
    const targetKey = normalizeNextAction(targetRef);
    if (!targetKey || !preferences) return [];
    const dependents = [];
    for (const [kind, listKey] of [['forward', 'forwardShortcuts'], ['upload', 'uploadShortcuts'], ['document', 'documentShortcuts']]) {
      for (const item of preferences[listKey] || []) {
        if (normalizeNextAction(item?.nextAction) === targetKey) {
          const info = describeActionRef({ kind, id: item.shortcut }, preferences);
          if (info) dependents.push(info);
        }
      }
    }
    for (const [cmdId, nextRef] of Object.entries(preferences.commandNextActions || {})) {
      if (normalizeNextAction(nextRef) === targetKey) {
        const info = describeActionRef({ kind: 'command', id: cmdId }, preferences);
        if (info) dependents.push(info);
      }
    }
    return dependents;
  }

  /**
   * Grupos de documentos: [{ id, nome, membros: ['document:<atalho>' | 'despacho:<código>'] }]. O id segue a
   * regra dos atalhos (vem do nome quando falta); membros que não existem mais saem; grupo vazio sai.
   */
  function normalizeDocumentGroups(raw, documentShortcuts = []) {
    if (!Array.isArray(raw)) return [];
    const documents = new Set((documentShortcuts || []).map((item) => item.shortcut));
    const despachos = new Set(DESPACHO_MODELOS.map((modelo) => modelo.code));
    const groups = [];
    const ids = new Set();
    for (const item of raw) {
      if (groups.length >= MAX_DOCUMENT_GROUPS) break;
      const nome = singleLine(item?.nome, 60);
      if (!nome) continue;
      // id: só letras (regra dos atalhos), do nome quando falta; repetido ganha uma letra no fim.
      const fromName = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '').slice(0, 12);
      const given = normalizeShortcut(item?.id);
      const base = SHORTCUT_PATTERN.test(given) ? given.slice(0, 12) : (SHORTCUT_PATTERN.test(fromName) ? fromName : 'grupo');
      let id = base;
      for (let n = 1; ids.has(id) && n < 26; n += 1) id = `${base.slice(0, 12)}${String.fromCharCode(97 + n)}`;
      const membros = [];
      for (const ref of Array.isArray(item?.membros) ? item.membros : []) {
        const parsed = parseActionRef(ref);
        if (!parsed || membros.length >= MAX_GROUP_MEMBERS) continue;
        const ok = (parsed.kind === 'document' && documents.has(parsed.id)) || (parsed.kind === 'despacho' && despachos.has(parsed.id));
        const key = `${parsed.kind}:${parsed.id}`;
        if (ok && !membros.includes(key)) membros.push(key);
      }
      if (!membros.length) continue;
      ids.add(id);
      groups.push({ id, nome, membros });
    }
    return groups;
  }

  /** Membros do grupo "grupo:<id>" (refs), ou [] quando o grupo não existe. */
  function groupMembers(preferences, groupId) {
    return ((preferences?.documentGroups || []).find((group) => group.id === groupId)?.membros || []).slice();
  }

  /** Texto do modelo em HTML simples para o editor do SUAP: um parágrafo por bloco, quebras viram <br>, **x** vira negrito. */
  function documentContentHtml(text) {
    const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return multiLine(text, DOCUMENT_TEXT_MAX)
      .split(/\n{2,}/)
      .filter(Boolean)
      .map((paragraph) => `<p>${escape(paragraph).replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>').split('\n').join('<br>')}</p>`)
      .join('');
  }

  // Variáveis dos atalhos de documento: vêm do processo em que o documento é gerado ou, fora de um
  // processo, do último processo aberto no SUAP (registro suape_recent_processes do background.js).
  const DOCUMENT_VARIABLES = Object.freeze([
    Object.freeze({ name: 'processo', description: 'Número do processo' }),
    Object.freeze({ name: 'favorecido', description: 'Favorecido (em maiúsculas)' }),
    Object.freeze({ name: 'cpfcnpj', description: 'CPF ou CNPJ do favorecido' }),
    Object.freeze({ name: 'valor', description: 'Valor da nota fiscal' }),
    Object.freeze({ name: 'empenho', description: 'Empenho(s)' }),
    Object.freeze({ name: 'contrato', description: 'Número do contrato' }),
    Object.freeze({ name: 'assunto', description: 'Assunto do processo' }),
    Object.freeze({ name: 'campus', description: 'Campus vinculado à conta' }),
  ]);
  const DOCUMENT_VARIABLE_NAMES = new Set(DOCUMENT_VARIABLES.map((item) => item.name));

  function hasDocumentVariables(text) {
    return /\{(\w+)\}/.test(String(text || '')) && Array.from(String(text).matchAll(/\{(\w+)\}/g)).some((match) => DOCUMENT_VARIABLE_NAMES.has(match[1]));
  }

  function formatDocumentValor(raw) {
    if (raw == null || raw === '') return '';
    const money = (value) => `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (typeof raw === 'number') return Number.isFinite(raw) ? money(raw) : '';
    const text = String(raw).trim();
    if (/^R\$/i.test(text)) return text;
    if (/^-?\d+(\.\d+)?$/.test(text)) return money(Number(text));
    if (/^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(text) || /^-?\d+,\d{1,2}$/.test(text)) return `R$ ${text}`;
    return text;
  }

  /** Valores das variáveis a partir de um registro de processo ({ suapId, processNumber, process }). */
  function documentVariablesFromProcess(record, { campus = '' } = {}) {
    const process = record?.process && typeof record.process === 'object' ? record.process : {};
    const full = process.dadosCompletos && typeof process.dadosCompletos === 'object' ? process.dadosCompletos : {};
    const numberCandidates = [process.numProcesso, record?.processNumber].map((value) => singleLine(value, 60));
    const processo = numberCandidates.find((value) => value && !/^Processo #/i.test(value)) || '';
    const empenhos = [];
    let empenhoSource = '';
    try { empenhoSource = JSON.stringify(full.empenhos ?? ''); } catch { empenhoSource = ''; }
    for (const match of empenhoSource.matchAll(/(\d{4})\s*NE\s*(\d{6})/gi)) {
      const number = `${match[1]}NE${match[2]}`.toUpperCase();
      if (!empenhos.includes(number)) empenhos.push(number);
    }
    return {
      processo,
      favorecido: singleLine(process.beneficiario, 200).toUpperCase(),
      cpfcnpj: singleLine(process.cpfCnpj, 30),
      valor: formatDocumentValor(full.val_nf ?? process.valor),
      empenho: empenhos.join(', '),
      contrato: singleLine(process.contrato || full.contrato_numero, 60),
      assunto: singleLine(process.assunto, 300),
      campus: singleLine(campus, 120),
    };
  }

  /**
   * Troca {variável} pelo valor do processo. [[trecho]] some quando falta alguma variável de dentro;
   * variável sem valor fora de [[ ]] vira "[descrição]" para o servidor ver o que completar. **negrito** fica
   * no texto (documentContentHtml o converte; tirar com stripBold no assunto).
   */
  function renderDocumentText(text, variables = {}) {
    const value = (name) => String(variables?.[name] ?? '').trim();
    const withOptional = String(text || '').replace(/\[\[([\s\S]*?)\]\]/g, (_match, inner) => {
      const names = Array.from(inner.matchAll(/\{(\w+)\}/g), (item) => item[1]).filter((name) => DOCUMENT_VARIABLE_NAMES.has(name));
      return names.every((name) => value(name)) ? inner : '';
    });
    return withOptional.replace(/\{(\w+)\}/g, (match, name) => {
      if (!DOCUMENT_VARIABLE_NAMES.has(name)) return match;
      const current = value(name);
      if (current) return current;
      const info = DOCUMENT_VARIABLES.find((item) => item.name === name);
      return `[${info.description}]`;
    });
  }

  function stripBold(text) {
    return String(text || '').replace(/\*\*([\s\S]+?)\*\*/g, '$1');
  }

  function cloneDefaultForward() {
    return normalizeForwardShortcut(DEFAULT_FORWARD_SHORTCUT);
  }

  function cloneDefaultSemDespacho() {
    return normalizeForwardShortcut(DEFAULT_SEM_DESPACHO_SHORTCUT);
  }

  function campusSiglaForUasg(uasg) {
    return CAMPUS_SIGLA_BY_UASG[String(uasg ?? '').trim()] || '';
  }

  /** encdg ainda como veio de fábrica (nome e despacho padrão, destino na DG de algum campus). */
  function isCampusDefaultForward(item) {
    return !item?.semDespacho
      && item?.shortcut === DEFAULT_FORWARD_SHORTCUT.shortcut
      && item.title === DEFAULT_FORWARD_SHORTCUT.title
      && item.despacho === DEFAULT_FORWARD_SHORTCUT.despacho
      && Boolean(item.campus?.text)
      && item.setor?.text === `DG/${item.campus.text}`;
  }

  /** encdg padrão com campus e setor (IDs do SUAP) da DG do campus configurado. */
  function campusDefaultForward(campus, setor) {
    return normalizeForwardShortcut({ ...DEFAULT_FORWARD_SHORTCUT, campus, setor });
  }

  function cloneDefaultUpload() {
    return normalizeUploadShortcut(DEFAULT_UPLOAD_SHORTCUT);
  }

  // Lê uma lista descartando itens inválidos ou com atalho já usado em qualquer lista lida antes.
  function normalizeList(list, max, normalizeItem, validate, taken) {
    const result = [];
    for (const entry of list) {
      if (result.length >= max) break;
      const item = normalizeItem(entry);
      if (!validate(item, taken)) {
        result.push(item);
        taken.push(item);
      }
    }
    return result;
  }

  function normalize(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const taken = [];
    // Atalhos personalizados dos comandos fixos vêm primeiro: as listas não podem repeti-los.
    const commandShortcuts = {};
    for (const command of PALETTE_COMMANDS) {
      const shortcut = normalizeShortcut(source.commandShortcuts?.[command.id]);
      if (!shortcut || shortcut === command.shortcut || validateCommandShortcut(command.id, shortcut, taken)) continue;
      commandShortcuts[command.id] = shortcut;
      taken.push({ shortcut });
    }
    let rawForwards = Array.isArray(source.forwardShortcuts)
      ? source.forwardShortcuts
      : [DEFAULT_FORWARD_SHORTCUT, DEFAULT_SEM_DESPACHO_SHORTCUT];
    // Migração v1 → v2: traz "encs" para Encaminhamentos, preservando o atalho personalizado se existir.
    if (source.version === 1 && Array.isArray(source.forwardShortcuts)) {
      const legacyShortcut = normalizeShortcut(source.commandShortcuts?.encs) || DEFAULT_SEM_DESPACHO_SHORTCUT.shortcut;
      const hasSemDespacho = source.forwardShortcuts.some((entry) => Boolean(entry?.semDespacho) || normalizeShortcut(entry?.shortcut) === legacyShortcut);
      if (!hasSemDespacho) {
        rawForwards = [...source.forwardShortcuts, { ...DEFAULT_SEM_DESPACHO_SHORTCUT, shortcut: legacyShortcut }];
      }
    }
    const forwardShortcuts = normalizeList(
      rawForwards,
      MAX_FORWARD_SHORTCUTS, normalizeForwardShortcut, validateForwardShortcut, taken,
    );

    // Sem a lista, o upload único da versão anterior ("upload") vira o atalho "up".
    const legacyUpload = Object.fromEntries(Object.entries(DEFAULT_UPLOAD)
      .map(([key, fallback]) => [key, singleLine(source.upload?.[key], 120) || fallback]));
    const uploadShortcuts = normalizeList(
      Array.isArray(source.uploadShortcuts) ? source.uploadShortcuts : [{ ...DEFAULT_UPLOAD_SHORTCUT, ...legacyUpload }],
      MAX_UPLOAD_SHORTCUTS, normalizeUploadShortcut, validateUploadShortcut, taken,
    );
    const documentShortcuts = normalizeList(
      Array.isArray(source.documentShortcuts) ? source.documentShortcuts : [],
      MAX_DOCUMENT_SHORTCUTS, normalizeDocumentShortcut, validateDocumentShortcut, taken,
    );

    // Upload padrão (primeiro da lista): usado por "upload"/"doc" na paleta e pelo Alt + clique no processo.
    const first = uploadShortcuts[0];
    const upload = first
      ? { tipoConferencia: first.tipoConferencia, tipoDocumento: first.tipoDocumento, assunto: first.assunto }
      : { ...DEFAULT_UPLOAD };

    const despacho = {};
    for (const [key, rule] of Object.entries(DESPACHO_FIELDS)) {
      const value = source.despacho?.[key];
      despacho[key] = rule.multiline ? multiLine(value, rule.max) : singleLine(value, rule.max);
    }

    const despachoModelos = {};
    for (const modelo of DESPACHO_MODELOS) {
      const custom = normalizeDespachoTemplate(source.despachoModelos?.[modelo.id], modelo.id, despacho);
      if (Object.keys(custom).length) despachoModelos[modelo.id] = custom;
    }

    // Documento modelo do SUAP e campos da clonagem por despacho (etapa de fluxo "despacho:<código>").
    const despachoDocumentos = {};
    for (const modelo of DESPACHO_MODELOS) {
      const raw = source.despachoDocumentos?.[modelo.id];
      const templateId = normalizeTemplateId(raw?.templateId);
      const campos = normalizeDocumentFields(raw?.campos);
      if (templateId || campos.length) {
        despachoDocumentos[modelo.id] = { ...(templateId ? { templateId } : {}), ...(campos.length ? { campos } : {}) };
      }
    }

    // Sem a lista, ou vindo da versão 2 (despachos num bloco fixo da tela), entra o grupo inicial, a não ser
    // que um grupo do servidor já reúna todos os despachos. Depois disso vale a lista gravada, mesmo vazia.
    let documentGroups = normalizeDocumentGroups(source.documentGroups, documentShortcuts);
    if (!Array.isArray(source.documentGroups) || source.version < 3) {
      const covered = documentGroups.some((group) => DEFAULT_DOCUMENT_GROUP.membros.every((ref) => group.membros.includes(ref)));
      if (!covered) documentGroups = normalizeDocumentGroups([...documentGroups, DEFAULT_DOCUMENT_GROUP], documentShortcuts);
    }

    const hiddenSummaryBlocks = Array.isArray(source.hiddenSummaryBlocks)
      ? SUMMARY_BLOCK_IDS.filter((id) => source.hiddenSummaryBlocks.includes(id))
      : [];

    const commandNextActions = {};
    if (source.commandNextActions && typeof source.commandNextActions === 'object') {
      for (const command of PALETTE_COMMANDS) {
        const nextAction = normalizeNextAction(source.commandNextActions[command.id]);
        if (nextAction) commandNextActions[command.id] = nextAction;
      }
    }

    const draft = {
      version: VERSION,
      forwardShortcuts,
      uploadShortcuts,
      documentShortcuts,
      commandShortcuts,
      commandNextActions,
      upload,
      despacho,
      despachoModelos,
      despachoDocumentos,
      documentGroups,
      hiddenSummaryBlocks,
    };

    // Segunda passagem: remove encadeamentos inválidos, órfãos, incompatíveis ou cíclicos.
    for (const [kind, list] of [['forward', draft.forwardShortcuts], ['upload', draft.uploadShortcuts], ['document', draft.documentShortcuts]]) {
      for (const item of list) {
        if (item.nextAction && validateNextAction({ kind, id: item.shortcut }, item.nextAction, draft)) {
          delete item.nextAction;
        }
      }
    }
    for (const command of PALETTE_COMMANDS) {
      if (draft.commandNextActions[command.id] && validateNextAction({ kind: 'command', id: command.id }, draft.commandNextActions[command.id], draft)) {
        delete draft.commandNextActions[command.id];
      }
    }

    return draft;
  }

  const templateText = (value, rule) => (rule.multiline ? multiLine(value, rule.max) : singleLine(value, rule.max));

  /** Texto padrão do modelo: corpo da finalidade e partes comuns (ou o texto comum do formato anterior). */
  function defaultDespachoTemplate(finalidade, legacyCommon = {}) {
    const modelo = DESPACHO_MODELOS.find((item) => item.id === finalidade) || DESPACHO_MODELOS[0];
    return {
      destinatario: legacyCommon.destinatario || DESPACHO_COMMON_DEFAULTS.destinatario,
      assunto: legacyCommon.assunto || DESPACHO_COMMON_DEFAULTS.assunto,
      corpo: modelo.corpo,
      encaminhamento: legacyCommon.encaminhamento || DESPACHO_COMMON_DEFAULTS.encaminhamento,
      fecho: legacyCommon.fecho || DESPACHO_COMMON_DEFAULTS.fecho,
    };
  }

  // O servidor edita um texto só: corpo, encaminhamento à Direção-Geral e fecho são parágrafos dele.
  const despachoTexto = (parts) => [parts.corpo, parts.encaminhamento, parts.fecho].filter(Boolean).join('\n\n');

  // Só os campos que diferem do texto padrão (campo vazio volta ao padrão). Quando só o começo do texto mudou,
  // guarda "corpo" (menor, e o SIAGES completa com o final padrão); senão, guarda o "texto" inteiro.
  // As versões até a 1.9.157 guardavam corpo, encaminhamento e fecho separados: viram um texto só aqui.
  function normalizeDespachoTemplate(raw, finalidade, legacyCommon) {
    const base = defaultDespachoTemplate(finalidade, legacyCommon);
    const custom = {};
    if (!raw || typeof raw !== 'object') return custom;
    for (const [field, rule] of Object.entries(DESPACHO_TEMPLATE_FIELDS)) {
      if (field === 'texto') continue;
      const text = templateText(raw[field], rule);
      if (text && text !== base[field]) custom[field] = text;
    }
    const rule = DESPACHO_TEMPLATE_FIELDS.texto;
    const parts = Object.fromEntries(['corpo', 'encaminhamento', 'fecho']
      .map((field) => [field, templateText(raw[field], rule) || base[field]]));
    const texto = templateText(raw.texto, rule) || templateText(despachoTexto(parts), rule);
    if (texto !== despachoTexto(base)) {
      const tail = `\n\n${despachoTexto({ ...base, corpo: '' })}`;
      const corpo = texto.endsWith(tail) ? texto.slice(0, -tail.length).trim() : '';
      if (corpo && corpo.length <= DESPACHO_CORPO_MAX) custom.corpo = corpo;
      else custom.texto = texto;
    }
    return custom;
  }

  /** Texto completo do modelo da finalidade, como o servidor vê e edita no popup. */
  function despachoTemplate(preferences, finalidade) {
    const prefs = normalize(preferences);
    const parts = { ...defaultDespachoTemplate(finalidade, prefs.despacho), ...(prefs.despachoModelos[finalidade] || {}) };
    return { destinatario: parts.destinatario, assunto: parts.assunto, texto: parts.texto || despachoTexto(parts) };
  }

  function isDespachoCustomized(preferences, finalidade) {
    const prefs = normalize(preferences);
    return Boolean(prefs.despachoModelos[finalidade]) || Object.values(prefs.despacho).some(Boolean);
  }

  /** O que vai ao SIAGES: textos comuns do formato anterior e modelos por finalidade; null sem personalização. */
  function despachoModelo(preferences) {
    const prefs = normalize(preferences);
    const custom = Object.fromEntries(Object.entries(prefs.despacho).filter(([, value]) => value));
    if (Object.keys(prefs.despachoModelos).length) custom.modelos = prefs.despachoModelos;
    return Object.keys(custom).length ? custom : null;
  }

  function storedBytes(value) {
    const json = JSON.stringify(value);
    return STORAGE_KEY.length + (typeof TextEncoder === 'function' ? new TextEncoder().encode(json).length : json.length * 2);
  }

  async function load(storage) {
    if (!storage?.get) return normalize(null);
    try {
      const stored = await storage.get(STORAGE_KEY);
      return normalize(stored?.[STORAGE_KEY]);
    } catch (_) {
      return normalize(null);
    }
  }

  async function save(preferences, storage) {
    if (!storage?.set) throw new Error('O armazenamento da extensão não está disponível.');
    const next = normalize(preferences);
    if (storedBytes(next) > MAX_STORED_BYTES) {
      throw new Error('Os modelos passaram do limite de 8 KB do Chrome. Encurte os textos ou remova atalhos.');
    }
    await storage.set({ [STORAGE_KEY]: next });
    return next;
  }

  scope.SiagesUserPreferences = Object.freeze({
    STORAGE_KEY,
    MAX_FORWARD_SHORTCUTS,
    MAX_UPLOAD_SHORTCUTS,
    MAX_DOCUMENT_SHORTCUTS,
    MAX_PAPEL_ORDER,
    RESERVED_SHORTCUTS,
    DEFAULT_UPLOAD,
    DESPACHO_PLACEHOLDERS,
    DESPACHO_MODELOS,
    DESPACHO_MODELO_IDS,
    MAX_DOCUMENT_GROUPS,
    MAX_GROUP_MEMBERS,
    normalizeDocumentGroups,
    groupMembers,
    DESPACHO_TEMPLATE_FIELDS,
    DESPACHO_VARIABLES,
    SUMMARY_BLOCKS,
    SUMMARY_BLOCKS_POLICY_KEY,
    SUMMARY_BLOCKS_POLICY_SETTING_KEY,
    normalizeSummaryBlocksPolicy,
    normalize,
    normalizeShortcut,
    normalizeForwardShortcut,
    normalizeUploadShortcut,
    normalizeDocumentShortcut,
    validateForwardShortcut,
    validateUploadShortcut,
    validateDocumentShortcut,
    forwardTitle,
    uploadTitle,
    documentTitle,
    parsePapelOrder,
    formatPapelOrder,
    describePapel,
    allShortcuts,
    PALETTE_COMMAND_SYSTEMS,
    PALETTE_COMMANDS,
    COMMAND_CHAIN_RULES,
    validateCommandShortcut,
    commandShortcut,
    parseActionRef,
    formatActionRef,
    normalizeNextAction,
    canCommandChainFrom,
    canCommandChainTo,
    canActionChainFrom,
    canActionChainTo,
    isChainCompatible,
    getNextAction,
    describeActionRef,
    findNextActionCycle,
    validateNextAction,
    listChainTargetGroups,
    remapNextActionRefs,
    findDependentNextActions,
    documentContentHtml,
    DOCUMENT_VARIABLES,
    hasDocumentVariables,
    formatDocumentValor,
    documentVariablesFromProcess,
    renderDocumentText,
    stripBold,
    normalizeDocumentFields,
    parseSuapCloneForm,
    MAX_DOCUMENT_FIELDS,
    cloneDefaultForward,
    cloneDefaultSemDespacho,
    cloneDefaultUpload,
    campusSiglaForUasg,
    isCampusDefaultForward,
    campusDefaultForward,
    despachoModelo,
    despachoTemplate,
    defaultDespachoTemplate,
    isDespachoCustomized,
    load,
    save,
  });
})(globalThis);

/**
 * Fluxos da extensão (1.9.144): cada fluxo é uma sequência própria de ações, guardada à parte das
 * preferências (chave "siages-flows" do chrome.storage.sync e tabela extension_flows na conta do
 * SIAGES). Um mesmo atalho pode estar em vários fluxos. Os encadeamentos antigos ("próxima automação"
 * de cada atalho) são convertidos em fluxos na primeira leitura, sem apagar nada.
 *
 * Cada ação declara do que precisa para rodar e o que entrega para a próxima; o editor e a paleta só
 * aceitam uma etapa depois da outra quando a anterior entrega o que a seguinte precisa.
 */
(function (scope) {
  'use strict';

  const prefsApi = scope.SiagesUserPreferences;
  const STORAGE_KEY = 'siages-flows';
  const VERSION = 1;
  const MAX_STEPS = 5;
  const MAX_FLOWS = 30;
  const MAX_OPTIONS = 3;
  const MAX_IMPORTED = 60;
  const DECISION_REF = 'command:decisao';
  const MAX_STORED_BYTES = 8000;
  const PRINTUP_FLOW_ID = 'printup';
  const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

  // O que cada ação precisa e entrega. "suap" = processo aberto no SUAP; "siafi" = documento hábil
  // aberto no SIAFI; "captura" = PDF da liquidação capturado na etapa anterior. entrega null = encerra.
  const CONTEXT_LABELS = Object.freeze({
    suap: 'um processo aberto no SUAP',
    siafi: 'um documento hábil aberto no SIAFI',
    captura: 'a captura da liquidação no SIAFI',
  });
  const SUAP_STEP = Object.freeze({ onde: 'suap', precisa: Object.freeze(['suap']), entrega: 'suap' });
  const SUAP_END = Object.freeze({ onde: 'suap', precisa: Object.freeze(['suap']), entrega: null });
  const COMMAND_FLOW_RULES = Object.freeze({
    enc: SUAP_END,
    vis: SUAP_END,
    cie: SUAP_STEP,
    upload: SUAP_STEP,
    deducao: Object.freeze({ onde: 'siafi', precisa: Object.freeze(['siafi']), entrega: 'siafi' }),
    ddf055: Object.freeze({ onde: 'siafi', precisa: Object.freeze(['siafi']), entrega: 'siafi' }),
    print: Object.freeze({ onde: 'siafi', precisa: Object.freeze(['siafi']), entrega: 'captura' }),
    anexarcaptura: Object.freeze({ onde: 'suap', precisa: Object.freeze(['captura']), entrega: 'suap' }),
    solrecfin: Object.freeze({ onde: 'siafi', precisa: Object.freeze(['siafi', 'captura']), entrega: null }),
  });

  // Etapas que só existem dentro de fluxos (não são comandos da paleta).
  const FLOW_ONLY_ACTIONS = Object.freeze({
    anexarcaptura: Object.freeze({ label: 'Anexar a captura no SUAP', description: 'Abre o upload do processo com o PDF da etapa anterior' }),
    decisao: Object.freeze({ label: 'a escolha do caminho', description: 'A faixa pergunta e você escolhe por onde o fluxo segue' }),
  });

  const parseRef = (ref) => prefsApi?.parseActionRef?.(ref) || null;
  const refKey = (ref) => {
    const parsed = parseRef(ref);
    return parsed ? `${parsed.kind}:${parsed.id}` : '';
  };

  function stepRule(ref) {
    const parsed = parseRef(ref);
    if (!parsed) return null;
    if (parsed.kind === 'forward') return SUAP_END;
    if (parsed.kind === 'upload' || parsed.kind === 'document' || parsed.kind === 'despacho' || parsed.kind === 'grupo') return SUAP_STEP;
    if (parsed.kind === 'command') return COMMAND_FLOW_RULES[parsed.id] || null;
    return null;
  }

  function stepExists(ref, preferences) {
    const parsed = parseRef(ref);
    if (!parsed) return false;
    if (parsed.kind === 'command') return Boolean(COMMAND_FLOW_RULES[parsed.id]);
    if (parsed.kind === 'despacho') return (prefsApi?.DESPACHO_MODELOS || []).some((modelo) => modelo.code === parsed.id);
    if (parsed.kind === 'grupo') return (preferences?.documentGroups || []).some((group) => group.id === parsed.id && group.membros.length);
    const prefs = preferences || {};
    const listKey = parsed.kind === 'forward' ? 'forwardShortcuts' : (parsed.kind === 'upload' ? 'uploadShortcuts' : 'documentShortcuts');
    return (prefs[listKey] || []).some((item) => item.shortcut === parsed.id);
  }

  function describeStep(ref, preferences) {
    const parsed = parseRef(ref);
    if (!parsed) return null;
    const key = `${parsed.kind}:${parsed.id}`;
    if (parsed.kind === 'command' && FLOW_ONLY_ACTIONS[parsed.id]) {
      const info = FLOW_ONLY_ACTIONS[parsed.id];
      return { ref: key, kind: parsed.kind, id: parsed.id, shortcut: '', title: info.label, description: info.description, label: info.label, shortLabel: info.label };
    }
    const info = prefsApi?.describeActionRef?.(key, preferences);
    if (!info) return null;
    const command = parsed.kind === 'command' ? (prefsApi.PALETTE_COMMANDS || []).find((item) => item.id === parsed.id) : null;
    return { ...info, description: command?.description || '' };
  }

  /** Tipo visual da etapa: doc, fwd, fwdd (sem despacho), upload, suap (comando) ou siafi (comando). */
  function stepVisualKind(ref, preferences) {
    const parsed = parseRef(ref);
    if (!parsed) return 'suap';
    if (parsed.kind === 'document' || parsed.kind === 'despacho' || parsed.kind === 'grupo') return 'doc';
    if (parsed.kind === 'upload') return 'upload';
    if (parsed.kind === 'forward') {
      const item = (preferences?.forwardShortcuts || []).find((entry) => entry.shortcut === parsed.id);
      return item?.semDespacho ? 'fwdd' : 'fwd';
    }
    if (parsed.id === 'anexarcaptura' || parsed.id === 'upload') return 'upload';
    if (parsed.id === 'enc') return 'fwd';
    return stepRule(ref)?.onde === 'siafi' ? 'siafi' : 'suap';
  }

  /** Motivo em português para a etapa da posição index não poder ficar onde está; '' quando pode. */
  function stepProblem(steps, index, preferences) {
    const ref = steps[index];
    const rule = stepRule(ref);
    if (!rule) return 'Esta ação não pode fazer parte de um fluxo.';
    if (!stepExists(ref, preferences)) return 'O atalho desta etapa não existe mais.';
    const prev = index > 0 ? stepRule(steps[index - 1]) : null;
    if (index === 0) {
      if (!rule.precisa.includes('suap') && !rule.precisa.includes('siafi')) {
        return `Não pode começar o fluxo: precisa de ${CONTEXT_LABELS[rule.precisa[0]]}.`;
      }
      return '';
    }
    if (!prev) return '';
    if (!prev.entrega) {
      const prevInfo = describeStep(steps[index - 1], preferences);
      return `Depois de "${prevInfo?.title || steps[index - 1]}" o fluxo termina.`;
    }
    if (!rule.precisa.includes(prev.entrega)) {
      return `Precisa de ${CONTEXT_LABELS[rule.precisa[0]]}; aqui o fluxo tem ${CONTEXT_LABELS[prev.entrega]}.`;
    }
    return '';
  }

  /** Lista de problemas do fluxo: [{ index, message }]. Vazia quando o fluxo pode rodar. */
  function validateSteps(steps, preferences) {
    const list = Array.isArray(steps) ? steps : [];
    const problems = [];
    if (!list.length) problems.push({ index: -1, message: 'O fluxo não tem etapas.' });
    if (list.length > MAX_STEPS) problems.push({ index: MAX_STEPS, message: `Um fluxo tem no máximo ${MAX_STEPS} etapas.` });
    list.forEach((_, index) => {
      const message = stepProblem(list, index, preferences);
      if (message) problems.push({ index, message });
    });
    return problems;
  }

  /**
   * Problemas do fluxo inteiro, com a decisão: [{ index, ramo?, message }]. No ramo, index conta a
   * partir da primeira etapa do ramo. Vazia quando o fluxo pode rodar.
   */
  function validateFlow(flow, preferences) {
    const trunk = Array.isArray(flow?.etapas) ? flow.etapas : [];
    const problems = validateSteps(trunk, preferences);
    if (!flow?.gatilho) problems.push({ index: -1, message: 'Defina o atalho do fluxo: é ele que roda o fluxo na paleta.' });
    const decisao = flow?.decisao;
    if (!decisao) return problems;
    const last = trunk.length ? stepRule(trunk[trunk.length - 1]) : null;
    if (trunk.length && last && !last.entrega) {
      problems.push({ index: trunk.length - 1, message: 'A decisão precisa vir depois de uma etapa que não encerra o fluxo.' });
    }
    decisao.opcoes.forEach((option, ramo) => {
      const path = trunk.concat(option.etapas);
      if (path.length > MAX_STEPS) {
        problems.push({ ramo, index: MAX_STEPS - trunk.length, message: `Tronco e caminho somam no máximo ${MAX_STEPS} etapas.` });
      }
      option.etapas.forEach((_, offset) => {
        const message = stepProblem(path, trunk.length + offset, preferences);
        if (message) problems.push({ ramo, index: offset, message });
      });
    });
    return problems;
  }

  /** Motivo para não inserir ref na posição pos do ramo (as etapas do tronco vêm antes); '' quando pode. */
  function branchPlacementProblem(flow, ramo, pos, ref, preferences, { from = null } = {}) {
    const trunk = Array.isArray(flow?.etapas) ? flow.etapas : [];
    const option = flow?.decisao?.opcoes?.[ramo];
    if (!option) return 'Caminho inválido.';
    if (from === null && trunk.length + option.etapas.length >= MAX_STEPS) {
      return `Tronco e caminho já somam ${MAX_STEPS} etapas.`;
    }
    const fromIndex = from === null || from === undefined ? null : trunk.length + from;
    return placementProblem(trunk.concat(option.etapas), trunk.length + pos, ref, preferences, { from: fromIndex, maxSteps: MAX_STEPS });
  }

  /** Motivo para não inserir ref na posição pos (ou mover a etapa from para pos); '' quando pode. */
  function placementProblem(steps, pos, ref, preferences, { from = null, maxSteps = MAX_STEPS } = {}) {
    const base = Array.isArray(steps) ? steps.slice() : [];
    let target = pos;
    if (from !== null && from !== undefined) {
      base.splice(from, 1);
      if (pos > from) target -= 1;
    } else if (base.length >= maxSteps) {
      return `O fluxo já tem ${MAX_STEPS} etapas.`;
    }
    const key = refKey(ref);
    if (!key) return 'Ação inválida.';
    base.splice(target, 0, key);
    const here = stepProblem(base, target, preferences);
    if (here) return here;
    if (target + 1 < base.length) {
      const after = stepProblem(base, target + 1, preferences);
      if (after) {
        const rule = stepRule(key);
        return rule && !rule.entrega ? 'Esta ação encerra o fluxo; só pode ser a última.' : `A etapa seguinte não combina: ${after}`;
      }
    }
    return '';
  }

  /** Ações que podem entrar em fluxos, agrupadas para a biblioteca do editor. */
  function listLibrary(preferences) {
    const prefs = preferences || {};
    const toItems = (refs) => refs.map((ref) => {
      const info = describeStep(ref, prefs);
      return info ? { ref: refKey(ref), kind: stepVisualKind(ref, prefs), shortcut: info.shortcut, title: info.title, description: info.description || '' } : null;
    }).filter(Boolean);
    const commands = (prefsApi?.PALETTE_COMMANDS || []).filter((cmd) => COMMAND_FLOW_RULES[cmd.id]).map((cmd) => `command:${cmd.id}`);
    return [
      { id: 'fwd', label: 'Encaminhar', items: toItems((prefs.forwardShortcuts || []).map((item) => `forward:${item.shortcut}`)) },
      { id: 'doc', label: 'Documentos', items: toItems([
        ...(prefs.documentShortcuts || []).map((item) => `document:${item.shortcut}`),
        ...(prefs.documentGroups || []).map((group) => `grupo:${group.id}`),
        ...(prefsApi?.DESPACHO_MODELOS || []).map((modelo) => `despacho:${modelo.code}`),
      ]) },
      { id: 'upload', label: 'Uploads', items: toItems([...(prefs.uploadShortcuts || []).map((item) => `upload:${item.shortcut}`), 'command:anexarcaptura']) },
      { id: 'cmd', label: 'Comandos', items: toItems(commands) },
    ];
  }

  const singleLine = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

  function slugify(text) {
    const base = String(text || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      .slice(0, 32)
      .replace(/-+$/g, '');
    return base || 'fluxo';
  }

  function uniqueId(base, taken) {
    let id = slugify(base);
    if (!ID_PATTERN.test(id)) id = 'fluxo';
    let candidate = id;
    let n = 2;
    while (taken.has(candidate)) {
      candidate = `${id.slice(0, 34)}-${n}`;
      n += 1;
    }
    taken.add(candidate);
    return candidate;
  }

  /**
   * Decisão: depois das etapas do tronco, a faixa pergunta e o usuário escolhe um caminho.
   * { pergunta, opcoes: [{ rotulo, etapas }] }, de 2 a 3 opções. Opção sem etapas = encerrar ali.
   */
  function normalizeDecision(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const opcoes = (Array.isArray(raw.opcoes) ? raw.opcoes : [])
      .filter((item) => item && typeof item === 'object')
      .slice(0, MAX_OPTIONS)
      .map((item, index) => ({
        rotulo: singleLine(item.rotulo, 30) || `Caminho ${index + 1}`,
        etapas: (Array.isArray(item.etapas) ? item.etapas : []).map(refKey).filter(Boolean).slice(0, MAX_STEPS),
      }));
    if (opcoes.length < 2) return null;
    return { pergunta: singleLine(raw.pergunta, 80) || 'Qual caminho seguir?', opcoes };
  }

  /** Etapas percorridas no caminho: tronco, mais as do ramo escolhido (quando há). */
  function pathOf(flow, ramo = null) {
    const trunk = Array.isArray(flow?.etapas) ? flow.etapas : [];
    if (ramo === null || ramo === undefined || !flow?.decisao) return trunk;
    const option = flow.decisao.opcoes[Number(ramo)];
    return option ? trunk.concat(option.etapas) : trunk;
  }

  function normalizeFlow(raw, taken) {
    if (!raw || typeof raw !== 'object') return null;
    const etapas = (Array.isArray(raw.etapas) ? raw.etapas : []).map(refKey).filter(Boolean).slice(0, MAX_STEPS);
    const nome = singleLine(raw.nome, 80) || 'Fluxo sem nome';
    let id = String(raw.id || '').trim().toLowerCase();
    if (!ID_PATTERN.test(id) || taken.has(id)) id = uniqueId(nome, taken);
    else taken.add(id);
    const gatilho = prefsApi?.normalizeShortcut ? prefsApi.normalizeShortcut(raw.gatilho || '') : '';
    const decisao = normalizeDecision(raw.decisao);
    return {
      id,
      nome,
      ...(gatilho && /^[a-z]{2,15}$/.test(gatilho) ? { gatilho } : {}),
      etapas,
      ...(decisao ? { decisao } : {}),
      ativo: raw.ativo !== false,
      ...(raw.revisar ? { revisar: true } : {}),
      ...(raw.origem === 'migracao' || raw.origem === 'padrao' ? { origem: raw.origem } : {}),
    };
  }

  function normalizeState(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const taken = new Set();
    const flows = (Array.isArray(source.flows) ? source.flows : [])
      .map((item) => normalizeFlow(item, taken))
      .filter(Boolean)
      .slice(0, MAX_FLOWS);
    return {
      version: VERSION,
      flows,
      migratedAt: typeof source.migratedAt === 'string' ? source.migratedAt : '',
      importadas: (Array.isArray(source.importadas) ? source.importadas : [])
        .filter((key) => typeof key === 'string' && key && key.length <= 200)
        .slice(-MAX_IMPORTED),
    };
  }

  function flowName(steps, preferences) {
    const titles = steps.map((ref) => describeStep(ref, preferences)?.title || ref.split(':')[1] || ref);
    const name = titles.length > 2 ? `${titles[0]} → … → ${titles[titles.length - 1]}` : titles.join(' → ');
    return singleLine(name, 80) || 'Fluxo';
  }

  // Um "printup" numa cadeia antiga vira as duas etapas que ele faz: captura e anexo no SUAP.
  const expandLegacyStep = (ref) => (ref === 'command:printup' ? ['command:print', 'command:anexarcaptura'] : [ref]);

  /**
   * Converte os encadeamentos antigos em fluxos. Cada cadeia começa no atalho que tem próxima
   * automação e que nenhum outro aponta. Cadeias que quebrem as regras novas ficam desativadas e
   * marcadas para revisão, nunca descartadas. Inclui o fluxo pronto do printup.
   */
  function migrateChains(preferences) {
    const prefs = preferences || {};
    const edges = new Map();
    for (const [kind, listKey] of [['forward', 'forwardShortcuts'], ['upload', 'uploadShortcuts'], ['document', 'documentShortcuts']]) {
      for (const item of prefs[listKey] || []) {
        const next = refKey(item?.nextAction);
        if (next) edges.set(`${kind}:${item.shortcut}`, next);
      }
    }
    for (const [cmdId, next] of Object.entries(prefs.commandNextActions || {})) {
      const key = refKey(next);
      if (key) edges.set(`command:${cmdId}`, key);
    }
    const targets = new Set(edges.values());
    const starts = [...edges.keys()].filter((key) => !targets.has(key));
    const taken = new Set();
    const flows = [];
    for (const start of starts) {
      const chain = [];
      const seen = new Set();
      let current = start;
      while (current && !seen.has(current) && chain.length < MAX_STEPS + 2) {
        seen.add(current);
        chain.push(current);
        current = edges.get(current) || '';
      }
      const etapas = chain.flatMap(expandLegacyStep).slice(0, MAX_STEPS);
      const isPrintup = start === 'command:printup';
      const problems = validateSteps(etapas, prefs);
      const flow = normalizeFlow({
        id: isPrintup && !taken.has(PRINTUP_FLOW_ID) ? PRINTUP_FLOW_ID : slugify(flowName(etapas, prefs)),
        nome: isPrintup ? 'Capturar e anexar no SUAP' : flowName(etapas, prefs),
        ...(isPrintup ? { gatilho: 'printup' } : {}),
        etapas,
        ativo: problems.length === 0,
        revisar: problems.length > 0,
        origem: 'migracao',
      }, taken);
      if (flow) flows.push(flow);
    }
    if (!flows.some((flow) => flow.id === PRINTUP_FLOW_ID)) {
      flows.push(normalizeFlow({
        id: PRINTUP_FLOW_ID,
        nome: 'Capturar e anexar no SUAP',
        gatilho: 'printup',
        etapas: ['command:print', 'command:anexarcaptura'],
        ativo: true,
        origem: 'padrao',
      }, taken));
    }
    return flows;
  }

  /** Atalho sugerido para o fluxo: atalho da 1ª etapa + "f" (upf, encdgf...), sem repetir nenhum outro. */
  function suggestTrigger(flow, state, preferences) {
    const first = parseRef(flow?.etapas?.[0]);
    const info = first ? describeStep(`${first.kind}:${first.id}`, preferences) : null;
    const source = info?.shortcut || first?.id || slugify(flow?.nome || '');
    const base = `${String(source).toLowerCase().replace(/[^a-z]/g, '').slice(0, 12) || 'fluxo'}f`;
    const letters = 'abcdefghijklmnopqrstuvwxyz';
    for (const suffix of ['', ...letters]) {
      const candidate = `${base}${suffix}`.slice(0, 15);
      if (!validateTrigger(candidate, flow?.id || '', state, preferences)) return candidate;
    }
    return '';
  }

  // Fluxos sem atalho (criados antes desta regra) ganham um atalho sugerido.
  function assignMissingTriggers(state, preferences) {
    let changed = false;
    const next = { ...state, flows: state.flows.map((flow) => ({ ...flow })) };
    for (const flow of next.flows) {
      if (flow.gatilho || !flow.etapas.length) continue;
      const gatilho = suggestTrigger(flow, next, preferences);
      if (gatilho) { flow.gatilho = gatilho; changed = true; }
    }
    return { state: next, changed };
  }

  const importKey = (flow) => (flow.origem === 'padrao' ? `padrao:${flow.id}` : flow.etapas.join('>'));

  /**
   * Traz para os fluxos os encadeamentos dos atalhos que ainda não vieram. Cada encadeamento entra uma
   * vez só (fica anotado em importadas): um fluxo que o usuário apagou não volta. Roda a cada leitura,
   * porque as preferências podem chegar depois (sincronização do Chrome, outro perfil, edição antiga).
   * Com force, ignora as anotações e traz o que não existir como fluxo (botão "Buscar nos atalhos").
   */
  function importChains(state, preferences, { force = false } = {}) {
    const done = new Set(state.importadas || []);
    const flows = [...state.flows];
    const taken = new Set(flows.map((flow) => flow.id));
    const existing = new Set(flows.map((flow) => flow.etapas.join('>')));
    let added = 0;
    let changed = false;
    for (const flow of migrateChains(preferences)) {
      const key = importKey(flow);
      if (!done.has(key)) { done.add(key); changed = true; }
      else if (!force) continue;
      if (existing.has(flow.etapas.join('>'))) continue;
      if (flow.id === PRINTUP_FLOW_ID && taken.has(PRINTUP_FLOW_ID)) continue;
      if (flow.origem === 'padrao' && force) continue;
      if (flows.length >= MAX_FLOWS) continue;
      const fresh = normalizeFlow({ ...flow, id: taken.has(flow.id) ? '' : flow.id }, taken);
      if (!fresh) continue;
      flows.push(fresh);
      existing.add(fresh.etapas.join('>'));
      if (fresh.origem === 'migracao') added += 1;
      changed = true;
    }
    return { state: { ...state, flows, importadas: [...done].slice(-MAX_IMPORTED) }, changed, added };
  }

  /** Estado normalizado, já com os encadeamentos antigos dos atalhos convertidos em fluxos. */
  function ensureMigrated(rawState, preferences, now = () => new Date().toISOString()) {
    const base = normalizeState(rawState);
    const firstRun = !base.migratedAt;
    const imported = importChains(base, preferences);
    const { state, changed: triggersChanged } = assignMissingTriggers(imported.state, preferences);
    const { changed, added } = imported;
    return {
      state: firstRun ? { ...state, migratedAt: now() } : state,
      migrated: firstRun || changed || triggersChanged,
      count: added,
    };
  }

  function isRunnable(flow, preferences) {
    return Boolean(flow?.ativo) && validateFlow(flow, preferences).length === 0;
  }

  /** Fluxos ativos que começam por esta ação sem atalho próprio (disparados pelo atalho da 1ª etapa). */
  function flowsStartingWith(state, ref, preferences) {
    const key = refKey(ref);
    return (state?.flows || []).filter((flow) => !flow.gatilho && flow.etapas[0] === key && isRunnable(flow, preferences));
  }

  function findFlow(state, id) {
    return (state?.flows || []).find((flow) => flow.id === id) || null;
  }

  function findByTrigger(state, shortcut, preferences) {
    const key = String(shortcut || '').trim().toLowerCase();
    return (state?.flows || []).find((flow) => flow.gatilho === key && isRunnable(flow, preferences)) || null;
  }

  /** Próxima etapa depois de sourceRef no fluxo do cursor { id, pos, ramo? }. Devolve { next, cursor } ou null. */
  function resolveNext(state, preferences, sourceRef, cursor = null) {
    let flow = null;
    let pos = -1;
    const hasBranch = cursor?.ramo !== undefined && cursor?.ramo !== null;
    const ramo = hasBranch ? Number(cursor.ramo) : null;
    // Fluxo só roda pelo atalho próprio: sem cursor, o atalho de uma ação roda só a ação.
    if (!cursor?.id) return null;
    flow = findFlow(state, cursor.id);
    pos = Number(cursor.pos);
    if (!flow || !isRunnable(flow, preferences) || pathOf(flow, ramo)[pos] !== refKey(sourceRef)) return null;
    const path = pathOf(flow, ramo);
    const next = path[pos + 1];
    if (next) return { next, cursor: { id: flow.id, pos: pos + 1, ...(hasBranch ? { ramo } : {}) }, flow };
    if (!hasBranch && flow.decisao && pos === flow.etapas.length - 1) {
      return { next: DECISION_REF, cursor: { id: flow.id, pos: pos + 1 }, flow, decisao: flow.decisao };
    }
    return null;
  }

  /** Decisão pendente no cursor (quando a próxima etapa é escolher um caminho). */
  function decisionAt(state, preferences, cursor) {
    const flow = cursor?.id ? findFlow(state, cursor.id) : null;
    if (!flow?.decisao || !isRunnable(flow, preferences) || Number(cursor.pos) !== flow.etapas.length) return null;
    return { flow, decisao: flow.decisao };
  }

  /**
   * Caminho escolhido na decisão: { next, cursor, flow } com a 1ª etapa do ramo, ou { next: '' }
   * quando o caminho é "encerrar aqui". null se a decisão não vale mais.
   */
  function chooseBranch(state, preferences, cursor, ramo) {
    const found = decisionAt(state, preferences, cursor);
    const option = found?.decisao.opcoes[Number(ramo)];
    if (!option) return null;
    const pos = found.flow.etapas.length;
    return { next: option.etapas[0] || '', cursor: { id: found.flow.id, pos, ramo: Number(ramo) }, flow: found.flow, option };
  }

  /** Fluxo do printup (captura e anexo), com o cursor na etapa de anexar. */
  function printupCursor(state, preferences) {
    const flow = findFlow(state, PRINTUP_FLOW_ID) || findByTrigger(state, 'printup', preferences);
    if (!flow || !isRunnable(flow, preferences)) return null;
    const pos = flow.etapas.indexOf('command:anexarcaptura');
    return pos > 0 && flow.etapas[pos - 1] === 'command:print' ? { id: flow.id, pos } : null;
  }

  /** Em quantos e quais fluxos a ação aparece (para avisar ao editar ou excluir o atalho). */
  function flowsUsing(state, ref) {
    const key = refKey(ref);
    return (state?.flows || []).filter((flow) => allSteps(flow).includes(key));
  }

  const allSteps = (flow) => [...(flow?.etapas || []), ...((flow?.decisao?.opcoes || []).flatMap((option) => option.etapas))];

  /** Ao renomear ou excluir um atalho: troca a etapa nos fluxos ou marca o fluxo para revisão. */
  function remapRef(state, oldRef, newRef) {
    const oldKey = refKey(oldRef);
    const newKey = refKey(newRef);
    if (!oldKey || oldKey === newKey) return normalizeState(state);
    const next = normalizeState(state);
    const swap = (list) => list.map((ref) => (ref === oldKey ? newKey : ref));
    next.flows = next.flows.map((flow) => {
      if (!allSteps(flow).includes(oldKey)) return flow;
      if (!newKey) return { ...flow, ativo: false, revisar: true };
      return {
        ...flow,
        etapas: swap(flow.etapas),
        ...(flow.decisao ? { decisao: { ...flow.decisao, opcoes: flow.decisao.opcoes.map((option) => ({ ...option, etapas: swap(option.etapas) })) } } : {}),
      };
    });
    return next;
  }

  function storedBytes(value) {
    const json = JSON.stringify(value);
    return STORAGE_KEY.length + (typeof TextEncoder === 'function' ? new TextEncoder().encode(json).length : json.length * 2);
  }

  async function load(syncStorage, preferences) {
    let raw = null;
    try {
      raw = (await syncStorage?.get?.(STORAGE_KEY))?.[STORAGE_KEY] || null;
    } catch (_) {
      raw = null;
    }
    const { state, migrated } = ensureMigrated(raw, preferences);
    if (migrated && syncStorage?.set) {
      try { await syncStorage.set({ [STORAGE_KEY]: state }); } catch (_) {}
    }
    return state;
  }

  async function save(state, syncStorage) {
    if (!syncStorage?.set) throw new Error('O armazenamento da extensão não está disponível.');
    const next = normalizeState(state);
    if (!next.migratedAt) next.migratedAt = new Date().toISOString();
    if (storedBytes(next) > MAX_STORED_BYTES) {
      throw new Error('Os fluxos passaram do limite de 8 KB do Chrome. Remova fluxos que não usa.');
    }
    await syncStorage.set({ [STORAGE_KEY]: next });
    return next;
  }

  /** Atalho próprio do fluxo: mesmas regras dos atalhos e único entre atalhos e outros fluxos. */
  function validateTrigger(gatilho, flowId, state, preferences) {
    const value = String(gatilho || '').trim().toLowerCase();
    if (!value) return '';
    if (!/^[a-z]{2,15}$/.test(value)) return 'O atalho deve ter de 2 a 15 letras, sem números, acentos ou espaços.';
    const isPrintup = flowId === PRINTUP_FLOW_ID && value === 'printup';
    if (!isPrintup && (prefsApi?.RESERVED_SHORTCUTS || []).includes(value)) return `"${value}" já é um comando da paleta. Escolha outro atalho.`;
    const used = (prefsApi?.allShortcuts?.(preferences) || []).some((entry) => entry.shortcut === value);
    if (used) return `O atalho "${value}" já está em uso.`;
    const otherFlow = (state?.flows || []).find((flow) => flow.id !== flowId && flow.gatilho === value);
    if (otherFlow) return `O atalho "${value}" já abre o fluxo "${otherFlow.nome}".`;
    return '';
  }

  /** Assinatura estável para comparar cópias (local x conta do SIAGES). */
  function signature(state) {
    const normalized = normalizeState(state);
    return JSON.stringify(normalized.flows);
  }

  scope.SiagesFlows = Object.freeze({
    STORAGE_KEY,
    MAX_STEPS,
    MAX_FLOWS,
    MAX_OPTIONS,
    DECISION_REF,
    PRINTUP_FLOW_ID,
    CONTEXT_LABELS,
    COMMAND_FLOW_RULES,
    FLOW_ONLY_ACTIONS,
    stepRule,
    stepExists,
    describeStep,
    stepVisualKind,
    stepProblem,
    validateSteps,
    validateFlow,
    placementProblem,
    branchPlacementProblem,
    normalizeDecision,
    pathOf,
    decisionAt,
    chooseBranch,
    listLibrary,
    normalizeFlow: (raw) => normalizeFlow(raw, new Set()),
    normalizeState,
    flowName,
    migrateChains,
    ensureMigrated,
    importChains: (state, preferences, options) => {
      const result = importChains(normalizeState(state), preferences, options);
      const withTriggers = assignMissingTriggers(result.state, preferences);
      return { ...result, state: withTriggers.state, changed: result.changed || withTriggers.changed };
    },
    suggestTrigger,
    isRunnable,
    flowsStartingWith,
    findFlow,
    findByTrigger,
    resolveNext,
    printupCursor,
    flowsUsing,
    remapRef,
    validateTrigger,
    load,
    save,
    signature,
  });
})(globalThis);
