/**
 * Preferências do servidor para o que a extensão preenche no SUAP.
 *
 * Ficam em chrome.storage.sync (acompanham a conta Google do Chrome) e são lidas por:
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
  const VERSION = 2;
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
    'ne', 'empenho', 'condh', 'con', 'contrato', 'contratos',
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
    Object.freeze({ id: 'comprar', system: 'siages', shortcut: 'comprar', label: 'Comprar por ata', description: 'Atas do campus, do IFRN e opções de carona', example: 'comprar papel A4' }),
    Object.freeze({ id: 'credito', system: 'siages', shortcut: 'credito', label: 'Crédito disponível', description: 'Saldo por PTRES e PI do último relatório', example: 'credito 231796' }),
    Object.freeze({ id: 'desc', system: 'siages', shortcut: 'desc', label: 'Descentralizações', description: 'Notas de crédito recebidas pelo campus', example: 'desc 2026NC001226' }),
    Object.freeze({ id: 'atividade', system: 'siages', shortcut: 'atividade', label: 'Atividades do planejamento', description: 'Valor planejado e saldo de cada atividade', example: 'atividade manutenção' }),
    Object.freeze({ id: 'con', system: 'siages', shortcut: 'con', label: 'Buscar contrato', description: 'Contratos e dossiê', example: 'con 12/2026' }),
    Object.freeze({ id: 'tela', system: 'siages', shortcut: 'tela', label: 'Buscar tela do SIAGES', description: 'Módulos do SIAGES', example: 'tela empenhos' }),
  ]);
  const PALETTE_COMMAND_DEFAULTS = PALETTE_COMMANDS.map((command) => command.shortcut);
  const isReservedShortcut = (shortcut) => RESERVED_SHORTCUTS.includes(shortcut) || PALETTE_COMMAND_DEFAULTS.includes(shortcut);

  // 'despacho' é o despacho de liquidação do SIAGES (id = finalidade): só origem, nunca destino do encadeamento.
  const CHAIN_KINDS = Object.freeze(['forward', 'upload', 'document', 'command', 'despacho']);
  // Apenas comandos operacionais com ponto claro de conclusão participam do encadeamento automático.
  // Pesquisas (ne, condh, proc, alu, doc, con, tela, dedcod, comprar, credito, desc, atividade) ficam de fora.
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
    corpo: { multiline: true, max: 2000 },
    encaminhamento: { multiline: true, max: 1500 },
    fecho: { multiline: true, max: 300 },
  });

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
    if (rawKind === 'despacho') {
      const id = String(rawId ?? '').trim().toLowerCase();
      return DESPACHO_MODELO_IDS.includes(id) ? { kind: rawKind, id } : null;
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
    if (rawKind === 'despacho') return { fromScope: 'suap', toScope: '' };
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

  function normalizeDocumentShortcut(raw) {
    const nextAction = normalizeNextAction(raw?.nextAction);
    return {
      shortcut: normalizeShortcut(raw?.shortcut),
      title: singleLine(raw?.title, 120),
      templateId: normalizeTemplateId(raw?.templateId),
      assunto: singleLine(raw?.assunto, 200),
      texto: multiLine(raw?.texto, DOCUMENT_TEXT_MAX),
      ...(nextAction ? { nextAction } : {}),
    };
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
    if (parsed.kind === 'despacho') return DESPACHO_MODELO_IDS.includes(parsed.id);
    return false;
  }

  function getNextAction(preferences, ref) {
    const parsed = parseActionRef(ref);
    if (!parsed || !preferences) return '';
    if (parsed.kind === 'command') return normalizeNextAction(preferences.commandNextActions?.[parsed.id]);
    if (parsed.kind === 'despacho') return normalizeNextAction(preferences.despachoNextActions?.[parsed.id]);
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
      const modelo = DESPACHO_MODELOS.find((item) => item.id === parsed.id);
      if (!modelo) return null;
      shortcut = modelo.code;
      title = `Despacho de liquidação — ${modelo.label}`;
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
    const nextDespachoActions = { ...(preferences.despachoNextActions || {}) };
    for (const [finalidade, target] of Object.entries(nextDespachoActions)) {
      if (normalizeNextAction(target) === oldKey) {
        if (newKey) nextDespachoActions[finalidade] = newKey;
        else delete nextDespachoActions[finalidade];
      }
    }
    return {
      ...preferences,
      despachoNextActions: nextDespachoActions,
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

  /** Texto do modelo em HTML simples para o editor do SUAP: um parágrafo por bloco, quebras viram <br>. */
  function documentContentHtml(text) {
    const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return multiLine(text, DOCUMENT_TEXT_MAX)
      .split(/\n{2,}/)
      .filter(Boolean)
      .map((paragraph) => `<p>${escape(paragraph).split('\n').join('<br>')}</p>`)
      .join('');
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

    // Próxima ação depois de salvar no SUAP o despacho de liquidação gerado pelo SIAGES, por finalidade.
    const despachoNextActions = {};
    if (source.despachoNextActions && typeof source.despachoNextActions === 'object') {
      for (const id of DESPACHO_MODELO_IDS) {
        const nextAction = normalizeNextAction(source.despachoNextActions[id]);
        if (nextAction) despachoNextActions[id] = nextAction;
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
      despachoNextActions,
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
    for (const id of DESPACHO_MODELO_IDS) {
      if (draft.despachoNextActions[id] && validateNextAction({ kind: 'despacho', id }, draft.despachoNextActions[id], draft)) {
        delete draft.despachoNextActions[id];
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

  // Só os campos que diferem do texto padrão (campo vazio volta ao padrão).
  function normalizeDespachoTemplate(raw, finalidade, legacyCommon) {
    const base = defaultDespachoTemplate(finalidade, legacyCommon);
    const custom = {};
    if (!raw || typeof raw !== 'object') return custom;
    for (const [field, rule] of Object.entries(DESPACHO_TEMPLATE_FIELDS)) {
      const text = templateText(raw[field], rule);
      if (text && text !== base[field]) custom[field] = text;
    }
    return custom;
  }

  /** Texto completo do modelo da finalidade, como o servidor vê e edita no popup. */
  function despachoTemplate(preferences, finalidade) {
    const prefs = normalize(preferences);
    return { ...defaultDespachoTemplate(finalidade, prefs.despacho), ...(prefs.despachoModelos[finalidade] || {}) };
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
