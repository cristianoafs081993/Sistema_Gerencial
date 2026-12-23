/**
 * Decide se um processo do SUAP deve ser lido automaticamente (PDF, IA, financeiro e caminho do processo).
 * Só entram os processos de liquidação e pagamento; o restante é lido apenas por "Refazer extração".
 *
 * Ordem: tipo de empenho espera o documento de pagamento; tipo de pagamento lê; tipo que nunca é pagamento
 * só lê com sinal forte; os demais (o tipo depende de quem abriu o processo) leem com qualquer sinal.
 */
(function (root) {
  const normalize = (value) => String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();

  // Tipos do SUAP (lista de 23/12/2026) que tratam de outros assuntos, pelo começo do nome.
  const OTHER_TYPES = [
    'acesso a informacao', 'acompanhamento diario', 'acompanhamento legislativo', 'alteracao de carga horaria',
    'analise da potabilidade', 'arrecadacao', 'auto de infracao', 'avaliacao da capacidade', 'calendario academico',
    'cessao de', 'comissao de', 'comunicacao', 'comunica viagem', 'consulta a proju', 'contabilidade', 'convite de',
    'convocacao para', 'corregedoria', 'declaracao de', 'defesa escrita', 'demanda externa', 'designacao de',
    'dispensa de comissao', 'doacao de', 'eleicao', 'emissao de portaria', 'ensino ajuste', 'ensino aprovacao',
    'ensino emissao de diploma', 'ensino medidas', 'ensino processo seletivo', 'ensino transferencia', 'etica',
    'extensao submissao', 'financas normatizacao', 'funcao de apoio', 'gestao da informacao', 'gestao de contrato acrescimo',
    'gestao de contrato alteracoes', 'gestao de contrato aplicacao', 'gestao de contrato consulta',
    'gestao de contrato execucao de garantia', 'gestao de contrato outras', 'gestao de contrato prorrogacao',
    'gestao de contrato reajuste', 'gestao de contrato rescisao', 'gestao de contrato revisao',
    'gestao de contrato supressao', 'gestao de processos', 'gestao de projetos', 'gestao de ti', 'gestao e controle',
    'inclusao de retribuicao', 'indicacao de', 'inquerito civil', 'interrupcao de ferias', 'jornada de',
    'justificativa de', 'licitacao', 'localizacao de', 'material', 'nomeacao de', 'orcamento', 'ouvidoria',
    'patrimonio', 'pesquisa grupos', 'pesquisa pos graduacao', 'pesquisa requerimento', 'pesquisa solicitacao de apoio',
    'pesquisa submissao', 'pessoal', 'planejamento estrategico', 'processo administrativo', 'processo reservado',
    'programa de gestao', 'prorrogacao de prazo', 'prorrogar', 'qualidade de vida', 'recurso administrativo',
    'regimento', 'relatorio de atividades', 'requisita informacao', 'seguranca do trabalho', 'seguranca institucional automacao',
    'seguranca institucional controle', 'seguranca institucional prevencao', 'seguranca institucional projeto',
    'solicita autorizacao', 'solicita cessao', 'solicita documentacao', 'solicita informacao', 'solicita substituto',
    'solicitacao de equipamentos', 'solicitacao de veiculo', 'substituicao', 'sugestao', 'suspensao de pensao', 'trilhas de', 'viagem publicacao',
  ];
  // Tipos de pagamento cujo nome não traz a palavra "pagamento" nem outro sinal.
  const PAYMENT_TYPES = ['financas execucao financeira', 'infraestrutura abastecimento de agua', 'infraestrutura fornecimento de energia'];

  const PAYMENT = /\b(pagamentos?|pagar|liquida(cao|coes|r))\b/;
  const PAYROLL = /\bfolhas? de pagamento\b/g;
  const COMMITMENT = /\bempenhos?\b/;
  // "Autorização de empenho para pagamento de bolsas" é pedido de empenho; "Pagamento da NF 10, empenho 2026NE..." não.
  const COMMITMENT_REQUEST = /\b(autoriza\w*|emissao|emitir|solicita\w*|reforc\w*|anula\w*|cancela\w*)( (de|do|da|dos|no|na|o|a|para|nota|novo))* empenhos?\b/;
  const INVOICE = /\b(notas? fisca(l|is)|nf(s|e|se)?|danfes?|faturas?)\b/;
  const PAYMENT_DOCUMENT = /\b(notas? fisca(l|is)|nf(s|e|se)?|danfes?|faturas?|termos? de recebimento|liquidacao)\b/;
  const WEAK = /\b(notas? fisca(l|is)|nf(s|e|se)?|danfes?|faturas?|instrumentos? de cobranca|bols(a|as|ista|istas)|auxilios?|diarias?|suprimentos? de fundos|prestac(ao|oes) de servicos?|fornecimento|frequencias?|abastecimento|termos? de recebimento|reembolsos?|ressarcimentos?)\b/;
  const SCHOLARSHIP_PAYMENT = /\bpagamentos? d(e|a|as) bols(a|as|istas)\b/;

  const startsWithAny = (text, prefixes) => prefixes.some((prefix) => text === prefix || text.startsWith(`${prefix} `));

  function classifyType(tipo) {
    const type = normalize(tipo);
    if (!type) return '';
    if (COMMITMENT.test(type)) return 'empenho';
    if (startsWithAny(type, OTHER_TYPES)) return 'outros';
    if (PAYMENT.test(type) || startsWithAny(type, PAYMENT_TYPES)) return 'pagamento';
    return 'depende';
  }

  /** @returns {{ run: boolean, kind: 'pagamento'|'empenho'|'outros'|'desconhecido' }} */
  function classify({ tipo = '', assunto = '', documentos = [] } = {}) {
    const type = classifyType(tipo);
    const subject = normalize(assunto).replace(PAYROLL, ' ');
    if (!type && !subject.trim()) return { run: true, kind: 'desconhecido' };

    const titles = documentos.map(normalize);
    const hasPaymentDocument = titles.some((title) => PAYMENT_DOCUMENT.test(title));
    const payment = { run: true, kind: 'pagamento' };
    const commitment = { run: hasPaymentDocument, kind: 'empenho' };
    const other = { run: false, kind: 'outros' };

    if (type === 'empenho') return commitment;
    if (type === 'pagamento') return payment;
    if (COMMITMENT_REQUEST.test(subject)) return commitment;
    if (type === 'outros') {
      // "Pagamento de substituição de chefia" e afins são da folha: em Pessoal, só nota, liquidação ou bolsa contam.
      const strongSubject = normalize(tipo).startsWith('pessoal')
        ? INVOICE.test(subject) || /\bliquidacao\b/.test(subject) || SCHOLARSHIP_PAYMENT.test(subject)
        : PAYMENT.test(subject) || INVOICE.test(subject);
      // Termo de recebimento não conta aqui: também aparece em doação e movimentação de material.
      const strongDocument = titles.some((title) => INVOICE.test(title) || /\bliquidacao\b/.test(title));
      return strongSubject || strongDocument ? payment : other;
    }
    if (PAYMENT.test(subject)) return payment;
    if (COMMITMENT.test(subject)) return commitment;
    return [normalize(tipo), subject, ...titles].some((text) => WEAK.test(text)) ? payment : other;
  }

  root.SiagesProcessClassifier = { classify, classifyType, normalize };
})(globalThis);
