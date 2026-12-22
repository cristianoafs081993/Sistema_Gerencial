/**
 * Minuta de contrato por modelo de texto, no mesmo formato dos despachos do SIAGES:
 * `{variavel}`, `**negrito**` e `[[ trecho ]]` (some quando uma variável dentro dele está vazia).
 * Linhas que começam com `# ` viram título centralizado e `## `, subtítulo (cláusula).
 * Linhas que começam com `~ ` saem em itálico: nos modelos da AGU, redação opcional ou condicional.
 * `{itens}` sozinho numa linha vira a tabela de itens do fornecedor.
 *
 * Os modelos do servidor ficam em `extension_minuta_modelos` (editados nas configurações da extensão).
 * O texto padrão e a lista de variáveis são espelhados em SUAP-Atividades-Scraper-1.9/minuta-modelos.js
 * (um teste compara).
 */
import { formatCnpjCpf, formatProcessoSei, type MinutaAtaFornecedor } from '@/lib/ataRegistroPrecosMinuta';

export const MINUTA_CONTRATO_VARIABLES = {
  numero_contrato: 'Número do contrato',
  campus: 'Campus contratante',
  cidade: 'Cidade do campus',
  cnpj_campus: 'CNPJ do campus',
  endereco_campus: 'Endereço do campus',
  uasg: 'UASG',
  signatario_nome: 'Nome de quem assina pelo campus',
  signatario_cargo: 'Cargo de quem assina pelo campus',
  signatario_portaria: 'Portaria de nomeação de quem assina',
  signatario_cpf: 'CPF de quem assina, com dígitos ocultos',
  foro: 'Cidade da Justiça Federal do foro',
  processo: 'Número do processo',
  pregao: 'Número do pregão',
  objeto: 'Objeto do pregão',
  contratada: 'Razão social do fornecedor',
  cnpj: 'CNPJ do fornecedor',
  endereco: 'Endereço do fornecedor',
  telefone: 'Telefone do fornecedor',
  email: 'E-mail do fornecedor',
  representante: 'Representante do fornecedor',
  porte: 'Porte do fornecedor',
  valor_total: 'Valor total dos itens',
  valor_extenso: 'Valor total por extenso',
  itens: 'Tabela de itens do fornecedor',
  controle_pncp: 'Número de controle no PNCP',
  data: 'Data de hoje por extenso',
  ano: 'Ano corrente',
} as const;

export type MinutaContratoVariable = keyof typeof MINUTA_CONTRATO_VARIABLES;
export type MinutaContratoVariables = Partial<Record<MinutaContratoVariable, string>>;

export type MinutaContratoItem = MinutaAtaFornecedor['itens'][number];

export type MinutaContratoModelo = {
  /** `padrao` para o texto do SIAGES; nos do servidor, o id da linha. */
  id: string;
  nome: string;
  texto: string;
  /** Documento do SUAP clonado por "Criar no SUAP". */
  suapModeloId?: string | null;
  padrao?: boolean;
};

export const MINUTA_CONTRATO_PADRAO_ID = 'padrao';

export const MINUTA_CONTRATO_PADRAO_TEXTO = `# TERMO DE CONTRATO Nº {numero_contrato}

# CONTRATO ADMINISTRATIVO DE FORNECIMENTO QUE CELEBRAM ENTRE SI O INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DO RIO GRANDE DO NORTE – {campus} E A EMPRESA {contratada}

O **INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DO RIO GRANDE DO NORTE – {campus}**, UASG {uasg}, com sede em {endereco_campus}, inscrito no CNPJ sob o nº {cnpj_campus}, neste ato representado por [nome e cargo da autoridade], nomeado(a) pela Portaria nº [número/ano], doravante denominado CONTRATANTE, e a empresa **{contratada}**, inscrita no CNPJ sob o nº {cnpj}, com sede em {endereco}[[, telefone {telefone}]][[, e-mail {email}]], neste ato representada por {representante}, doravante denominada CONTRATADA, tendo em vista o que consta no Processo nº {processo} e em observância às disposições da Lei nº 14.133, de 1º de abril de 2021, e demais legislação aplicável, resolvem celebrar o presente Termo de Contrato, decorrente do Pregão Eletrônico nº {pregao}, mediante as cláusulas e condições a seguir enunciadas.

## CLÁUSULA PRIMEIRA – OBJETO

1.1. O objeto do presente instrumento é a aquisição de {objeto}, nas condições estabelecidas no Termo de Referência.

1.2. Objeto da contratação:

{itens}

1.3. Vinculam esta contratação, independentemente de transcrição: o Termo de Referência; o Edital da licitação; a proposta da CONTRATADA; e eventuais anexos dos documentos supracitados.

## CLÁUSULA SEGUNDA – VIGÊNCIA E PRORROGAÇÃO

2.1. O prazo de vigência da contratação é de [prazo de vigência], contados da [assinatura do contrato / data de publicação no PNCP], na forma do artigo 105 da Lei nº 14.133, de 2021.

## CLÁUSULA TERCEIRA – MODELOS DE EXECUÇÃO E GESTÃO CONTRATUAIS

3.1. O regime de execução contratual, os modelos de gestão e de execução, assim como os prazos e condições de conclusão, entrega, observação e recebimento do objeto constam no Termo de Referência, anexo a este Contrato.

## CLÁUSULA QUARTA – SUBCONTRATAÇÃO

4.1. Não será admitida a subcontratação do objeto contratual.

## CLÁUSULA QUINTA – PREÇO

5.1. O valor total da contratação é de {valor_total} ({valor_extenso}).

5.2. No valor acima estão incluídas todas as despesas ordinárias diretas e indiretas decorrentes da execução do objeto, inclusive tributos e/ou impostos, encargos sociais, trabalhistas, previdenciários, fiscais e comerciais incidentes, taxa de administração, frete, seguro e outros necessários ao cumprimento integral do objeto da contratação.

## CLÁUSULA SEXTA – PAGAMENTO

6.1. O prazo para pagamento à CONTRATADA e demais condições a ele referentes encontram-se definidos no Termo de Referência, anexo a este Contrato.

## CLÁUSULA SÉTIMA – REAJUSTE

7.1. Os preços inicialmente contratados são fixos e irreajustáveis no prazo de um ano contado da data do orçamento estimado.

7.2. Após o interregno de um ano, e independentemente de pedido da CONTRATADA, os preços iniciais serão reajustados, mediante a aplicação, pelo CONTRATANTE, do índice [IPCA/IBGE], exclusivamente para as obrigações iniciadas e concluídas após a ocorrência da anualidade.

## CLÁUSULA OITAVA – OBRIGAÇÕES DO CONTRATANTE

8.1. São obrigações do CONTRATANTE exigir o cumprimento de todas as obrigações assumidas pela CONTRATADA, receber o objeto no prazo e condições estabelecidas no Termo de Referência, notificar a CONTRATADA por escrito sobre vícios, defeitos ou incorreções verificadas no objeto, acompanhar e fiscalizar a execução do contrato e efetuar o pagamento no prazo e forma previstos.

## CLÁUSULA NONA – OBRIGAÇÕES DA CONTRATADA

9.1. A CONTRATADA deve cumprir todas as obrigações constantes deste Contrato, do Termo de Referência e de sua proposta, assumindo exclusivamente seus riscos e as despesas decorrentes da boa e perfeita execução do objeto, e manter, durante toda a vigência do contrato, as condições de habilitação e qualificação exigidas na licitação.

## CLÁUSULA DÉCIMA – GARANTIA DE EXECUÇÃO

10.1. [Não haverá exigência de garantia contratual da execução. / A garantia de execução será de [percentual]% do valor do contrato, nos termos do Termo de Referência.]

## CLÁUSULA DÉCIMA PRIMEIRA – INFRAÇÕES E SANÇÕES ADMINISTRATIVAS

11.1. Comete infração administrativa, nos termos da Lei nº 14.133, de 2021, a CONTRATADA que incorrer nas condutas previstas no artigo 155 da referida Lei, sujeitando-se às sanções do artigo 156, conforme detalhado no Termo de Referência.

## CLÁUSULA DÉCIMA SEGUNDA – EXTINÇÃO CONTRATUAL

12.1. O contrato poderá ser extinto antes do prazo nele fixado, sem ônus para o CONTRATANTE, nas hipóteses previstas nos artigos 137 a 139 da Lei nº 14.133, de 2021, assegurados o contraditório e a ampla defesa.

## CLÁUSULA DÉCIMA TERCEIRA – DOTAÇÃO ORÇAMENTÁRIA

13.1. As despesas decorrentes da presente contratação correrão à conta de recursos específicos consignados no Orçamento Geral da União deste exercício, na dotação abaixo discriminada: Gestão/Unidade: {uasg}; Fonte de Recursos: [fonte]; Programa de Trabalho: [PTRES]; Elemento de Despesa: [natureza da despesa]; Nota de Empenho: [número].

## CLÁUSULA DÉCIMA QUARTA – CASOS OMISSOS

14.1. Os casos omissos serão decididos pelo CONTRATANTE, segundo as disposições contidas na Lei nº 14.133, de 2021, e demais normas federais aplicáveis e, subsidiariamente, segundo as disposições contidas na Lei nº 8.078, de 1990 – Código de Defesa do Consumidor – e normas e princípios gerais dos contratos.

## CLÁUSULA DÉCIMA QUINTA – ALTERAÇÕES

15.1. Eventuais alterações contratuais reger-se-ão pela disciplina dos artigos 124 e seguintes da Lei nº 14.133, de 2021.

## CLÁUSULA DÉCIMA SEXTA – PUBLICAÇÃO

16.1. Incumbirá ao CONTRATANTE divulgar o presente instrumento no Portal Nacional de Contratações Públicas (PNCP), na forma prevista no artigo 94 da Lei nº 14.133, de 2021.

## CLÁUSULA DÉCIMA SÉTIMA – FORO

17.1. Fica eleito o Foro da Justiça Federal na Seção Judiciária do Rio Grande do Norte para dirimir os litígios que decorrerem da execução deste Termo de Contrato que não puderem ser compostos pela conciliação, conforme artigo 92, § 1º, da Lei nº 14.133, de 2021.

{cidade}, {data}.

[Nome da autoridade]
Representante legal do CONTRATANTE

{representante}
Representante legal da CONTRATADA`;

/** Modelos oficiais da AGU (textos em `minutaContratoModelosAgu.ts`, carregados sob demanda). */
export const MINUTA_CONTRATO_AGU_IDS = {
  compras: 'agu-compras',
  servicosSemMaoDeObra: 'agu-servicos-sem-mao-de-obra',
  servicosComMaoDeObra: 'agu-servicos-com-mao-de-obra',
  engenharia: 'agu-obras-engenharia',
} as const;

export type MinutaContratoAguId = (typeof MINUTA_CONTRATO_AGU_IDS)[keyof typeof MINUTA_CONTRATO_AGU_IDS];

export const isModeloAgu = (id: string | null | undefined) => Boolean(id?.startsWith('agu-'));

export type SugestaoModeloContrato = { id: MinutaContratoAguId; motivo: string };

/** Escolhas que decidem as alternativas ("OU") dos modelos da AGU, como no gerador de minutas da AGU. */
export type MinutaContratoOpcoes = {
  natureza?: 'escopo' | 'continuo';
  preco?: 'total' | 'mensal';
  garantia?: 'sem' | 'com';
  sob_demanda?: 'sim' | 'nao';
  postos?: '25-ou-mais' | 'menos-de-25';
  vigilancia?: 'sim' | 'nao';
};

export type TipoContratacaoAgu = 'aquisicao' | 'servico' | 'obra' | 'engenharia';

/** Modelo da AGU para o tipo de contratação (obra e serviço de engenharia usam o mesmo). */
export function modeloAguDoTipo(tipo: TipoContratacaoAgu, dedicacaoExclusiva: boolean): MinutaContratoAguId {
  if (tipo === 'aquisicao') return MINUTA_CONTRATO_AGU_IDS.compras;
  if (tipo === 'servico') return dedicacaoExclusiva ? MINUTA_CONTRATO_AGU_IDS.servicosComMaoDeObra : MINUTA_CONTRATO_AGU_IDS.servicosSemMaoDeObra;
  return MINUTA_CONTRATO_AGU_IDS.engenharia;
}

/** Tipo de contratação e mão de obra que levam ao modelo sugerido. */
export function tipoDoModeloAgu(id: MinutaContratoAguId, objeto?: string | null): { tipo: TipoContratacaoAgu; dedicacaoExclusiva: boolean } {
  if (id === MINUTA_CONTRATO_AGU_IDS.compras) return { tipo: 'aquisicao', dedicacaoExclusiva: false };
  if (id === MINUTA_CONTRATO_AGU_IDS.servicosComMaoDeObra) return { tipo: 'servico', dedicacaoExclusiva: true };
  if (id === MINUTA_CONTRATO_AGU_IDS.servicosSemMaoDeObra) return { tipo: 'servico', dedicacaoExclusiva: false };
  return { tipo: /\b(obras?|construcao|edificac(ao|oes))\b/.test(semAcento(objeto ?? '')) ? 'obra' : 'engenharia', dedicacaoExclusiva: false };
}

const semAcento = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const TERMOS_ENGENHARIA = /\b(obras?|reformas?|construcao|ampliacao|engenharia|pavimentacao|edificac(ao|oes)|manutencao predial|impermeabilizacao)\b/;
const TERMOS_MAO_DE_OBRA = /(dedicacao exclusiva|mao de obra|terceiriza|\blimpeza\b|conservacao|vigilancia|\bportaria\b|recepcao|copeiragem|\bmotoristas?\b|apoio administrativo|jardinagem|brigad|postos? de trabalho)/;
const TERMOS_SERVICO = /^(contratacao|prestacao)( de)? (empresa|servico)|\bservicos?\b/;

/**
 * Modelo da AGU sugerido pelo objeto do pregão e pelo tipo dos itens no PNCP (material ou serviço).
 * Itens todos de material: Compras. Depois, pelo texto do objeto: obra/reforma/engenharia, serviços com
 * dedicação exclusiva de mão de obra (limpeza, vigilância, portaria...) e demais serviços.
 */
export function sugerirModeloContrato(objeto: string | null | undefined, tiposItens: Array<string | null | undefined> = []): SugestaoModeloContrato {
  const texto = semAcento(objeto ?? '');
  const tipos = tiposItens.map((tipo) => semAcento(tipo ?? '')).filter(Boolean);
  const soMaterial = tipos.length > 0 && tipos.every((tipo) => tipo.startsWith('material'));
  const temServico = tipos.some((tipo) => tipo.startsWith('servico'));
  if (soMaterial) return { id: MINUTA_CONTRATO_AGU_IDS.compras, motivo: 'os itens do pregão são materiais' };
  if (TERMOS_ENGENHARIA.test(texto)) return { id: MINUTA_CONTRATO_AGU_IDS.engenharia, motivo: 'o objeto fala em obra, reforma ou engenharia' };
  if (TERMOS_MAO_DE_OBRA.test(texto)) return { id: MINUTA_CONTRATO_AGU_IDS.servicosComMaoDeObra, motivo: 'o objeto parece serviço com mão de obra exclusiva' };
  if (temServico || TERMOS_SERVICO.test(texto)) return { id: MINUTA_CONTRATO_AGU_IDS.servicosSemMaoDeObra, motivo: 'os itens do pregão são serviços' };
  return { id: MINUTA_CONTRATO_AGU_IDS.compras, motivo: 'o objeto parece uma aquisição' };
}

export const MINUTA_CONTRATO_PADRAO: MinutaContratoModelo = {
  id: MINUTA_CONTRATO_PADRAO_ID,
  nome: 'Contrato de fornecimento (padrão do SIAGES)',
  texto: MINUTA_CONTRATO_PADRAO_TEXTO,
  padrao: true,
};

// ---------------------------------------------------------------- formatação

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const isKnownVariable = (name: string): name is MinutaContratoVariable =>
  Object.prototype.hasOwnProperty.call(MINUTA_CONTRATO_VARIABLES, name);

export function formatMoeda(value: number) {
  return `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const UNIDADES = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

function ateMil(n: number): string {
  if (n === 100) return 'cem';
  const partes: string[] = [];
  const c = Math.floor(n / 100);
  const resto = n % 100;
  if (c) partes.push(CENTENAS[c]);
  if (resto < 20) {
    if (resto) partes.push(UNIDADES[resto]);
  } else {
    const d = Math.floor(resto / 10);
    const u = resto % 10;
    partes.push(u ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d]);
  }
  return partes.join(' e ');
}

function inteiroPorExtenso(n: number): string {
  if (n === 0) return 'zero';
  const grupos: Array<[number, string, string]> = [
    [1_000_000_000, 'bilhão', 'bilhões'],
    [1_000_000, 'milhão', 'milhões'],
    [1_000, 'mil', 'mil'],
    [1, '', ''],
  ];
  const partes: Array<{ texto: string; q: number }> = [];
  let resto = n;
  for (const [base, singular, plural] of grupos) {
    const q = Math.floor(resto / base);
    if (!q) continue;
    resto %= base;
    const texto = base === 1 ? ateMil(q) : base === 1_000 && q === 1 ? 'mil' : `${ateMil(q)} ${q === 1 ? singular : plural}`;
    partes.push({ texto, q });
  }
  if (partes.length === 1) return partes[0].texto;
  // "e" antes do último grupo quando ele é menor que cem ou uma centena exata (mil e duzentos; mil, duzentos e dez).
  const ultimo = partes.pop() as { texto: string; q: number };
  const usaE = ultimo.q < 100 || ultimo.q % 100 === 0;
  return `${partes.map((p) => p.texto).join(', ')}${usaE ? ' e ' : ', '}${ultimo.texto}`;
}

/** Valor em reais por extenso ("mil, duzentos e trinta reais e quarenta e cinco centavos"). */
export function valorPorExtenso(valor: number) {
  const centavosTotais = Math.round(Math.abs(valor) * 100);
  const reais = Math.floor(centavosTotais / 100);
  const centavos = centavosTotais % 100;
  const partes: string[] = [];
  if (reais) {
    const milhaoExato = reais >= 1_000_000 && reais % 1_000_000 === 0;
    partes.push(`${inteiroPorExtenso(reais)}${milhaoExato ? ' de' : ''} ${reais === 1 ? 'real' : 'reais'}`);
  }
  if (centavos) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
  return partes.length ? partes.join(' e ') : 'zero real';
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function dataPorExtenso(data: Date) {
  const dia = data.getDate();
  return `${dia === 1 ? '1º' : dia} de ${MESES[data.getMonth()]} de ${data.getFullYear()}`;
}

function quantidade(value: number) {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
}

const CELULA = 'border:1px solid #000;padding:4px;';

/** Tabela de itens do fornecedor, em HTML, para a variável `{itens}`. */
export function tabelaItensHtml(itens: MinutaContratoItem[]) {
  if (!itens.length) return '<p>[tabela de itens]</p>';
  const cab = ['Item', 'Especificação', 'CATMAT', 'Unidade', 'Quantidade', 'Valor unitário', 'Valor total'];
  const linhas = itens.map((item) => [
    String(item.numeroItem),
    item.descricao,
    item.catmat ?? '',
    item.unidade,
    quantidade(item.quantidade),
    formatMoeda(item.valorUnitario),
    formatMoeda(item.valorTotal),
  ]);
  const total = itens.reduce((soma, item) => soma + item.valorTotal, 0);
  return [
    '<table style="border-collapse:collapse;width:100%;font-size:10pt"><thead><tr>',
    ...cab.map((c) => `<th style="${CELULA}text-align:center">${c}</th>`),
    '</tr></thead><tbody>',
    ...linhas.map((linha) => `<tr>${linha.map((c, i) => `<td style="${CELULA}${i >= 4 ? 'text-align:right' : i === 1 ? '' : 'text-align:center'}">${escapeHtml(c)}</td>`).join('')}</tr>`),
    `<tr><td colspan="6" style="${CELULA}text-align:right"><b>Total</b></td><td style="${CELULA}text-align:right"><b>${escapeHtml(formatMoeda(Math.round(total * 100) / 100))}</b></td></tr>`,
    '</tbody></table>',
  ].join('');
}

// ---------------------------------------------------------------- variáveis

export type MinutaContratoDados = {
  pregao: {
    numeroControlePncp: string;
    numeroCompra: string;
    anoCompra: number;
    processo: string | null;
    objeto: string | null;
    uasgCodigo: string;
    campusNome: string;
    cidade: string;
    /** Do cadastro dos campi (`campi_cadastro`); sem ele, os campos ficam para preencher. */
    campusCnpj?: string | null;
    campusEndereco?: string | null;
    /** Quem assina pelo campus e vara do foro (`campi_cadastro`); sem cadastro, ficam para preencher. */
    signatario?: { nome?: string | null; cargo?: string | null; portaria?: string | null; cpf?: string | null } | null;
    foro?: string | null;
  };
  fornecedor: MinutaAtaFornecedor;
  hoje?: Date;
};

function objetoSemPrefixo(objeto: string | null) {
  const limpo = (objeto ?? '').replace(/\s+/g, ' ').trim().replace(/[.;]+$/, '');
  if (!limpo) return '';
  return limpo.replace(/^(aquisi[çc][ãa]o|contrata[çc][ãa]o|registro de pre[çc]os)( de| para)?\s+/i, '');
}

/** Valores das variáveis a partir do pregão e do fornecedor vencedor. `{itens}` é preenchida no render. */
export function variaveisMinutaContrato({ pregao, fornecedor, hoje = new Date() }: MinutaContratoDados): MinutaContratoVariables {
  const cadastro = fornecedor.cadastro;
  return {
    numero_contrato: '',
    campus: pregao.campusNome,
    cidade: pregao.cidade,
    cnpj_campus: pregao.campusCnpj ? formatCnpjCpf(pregao.campusCnpj) : '',
    endereco_campus: pregao.campusEndereco ?? '',
    uasg: pregao.uasgCodigo,
    signatario_nome: pregao.signatario?.nome?.trim() ?? '',
    signatario_cargo: pregao.signatario?.cargo?.trim() ?? '',
    signatario_portaria: pregao.signatario?.portaria?.trim() ?? '',
    signatario_cpf: pregao.signatario?.cpf?.trim() ?? '',
    foro: pregao.foro?.trim() ?? '',
    processo: formatProcessoSei(pregao.processo),
    pregao: `${String(pregao.numeroCompra).replace(/\D/g, '').padStart(5, '0')}/${pregao.anoCompra}`,
    objeto: objetoSemPrefixo(pregao.objeto),
    contratada: fornecedor.nome.toUpperCase(),
    cnpj: formatCnpjCpf(fornecedor.ni),
    endereco: cadastro?.endereco ?? '',
    telefone: cadastro?.telefone ?? '',
    email: cadastro?.email ?? '',
    representante: cadastro?.representante ?? '',
    porte: fornecedor.porte ?? '',
    valor_total: formatMoeda(fornecedor.total),
    valor_extenso: valorPorExtenso(fornecedor.total),
    itens: fornecedor.itens.length ? 'itens' : '',
    controle_pncp: pregao.numeroControlePncp,
    data: dataPorExtenso(hoje),
    ano: String(hoje.getFullYear()),
  };
}

// ---------------------------------------------------------------- render

function inlineHtml(text: string, variables: MinutaContratoVariables) {
  const value = (name: MinutaContratoVariable) => (variables[name] ?? '').trim();
  return escapeHtml(text)
    .replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>')
    .replace(/\{(\w+)\}/g, (match, name: string) => {
      if (!isKnownVariable(name)) return match;
      const current = name === 'itens' ? '' : value(name);
      return current ? escapeHtml(current) : `[${escapeHtml(MINUTA_CONTRATO_VARIABLES[name])}]`;
    });
}

/**
 * Converte o texto do modelo em HTML para o editor (e para colar no SUAP ou baixar em Word).
 * Variável vazia vira `[rótulo]`, que o editor destaca em amarelo para preencher.
 * `{{se chave=valor}}` ... `{{fim}}` só entra quando `opcoes[chave]` é `valor` (sem a opção, entra tudo).
 * `+ `, `++ `, `+++ ` numeram o item (1.1., 1.1.1., ...) dentro da cláusula `## ` atual, depois dos cortes.
 */
export function renderMinutaContrato(
  text: string,
  variables: MinutaContratoVariables,
  itens: MinutaContratoItem[] = [],
  opcoes: MinutaContratoOpcoes = {},
) {
  const value = (name: MinutaContratoVariable) => (name === 'itens' ? (itens.length ? 'itens' : '') : (variables[name] ?? '').trim());
  const semOpcionais = text.replace(/\r\n?/g, '\n').replace(/\[\[([\s\S]*?)\]\]/g, (_match, inner: string) => {
    const names = Array.from(inner.matchAll(/\{(\w+)\}/g), (item) => item[1]).filter(isKnownVariable);
    return names.every((name) => value(name)) ? inner : '';
  });

  const blocos: string[] = [];
  const condicoes: boolean[] = [];
  const contadores = [0, 0, 0, 0, 0];
  let linhasEmBranco = 0;
  for (const linhaBruta of semOpcionais.split('\n')) {
    const linha = linhaBruta.trim();
    const condicao = /^\{\{se (\w+)=([\w-]+)\}\}$/.exec(linha);
    if (condicao) {
      const escolhido = opcoes[condicao[1] as keyof MinutaContratoOpcoes];
      condicoes.push(escolhido === undefined || escolhido === condicao[2]);
      linhasEmBranco = 0;
      continue;
    }
    if (linha === '{{fim}}') {
      condicoes.pop();
      linhasEmBranco = 0;
      continue;
    }
    if (!condicoes.every(Boolean)) {
      linhasEmBranco = 0;
      continue;
    }
    if (!linha) {
      linhasEmBranco += 1;
      continue;
    }
    // Duas ou mais linhas em branco seguidas viram um espaço extra (ex.: antes das assinaturas).
    if (linhasEmBranco > 1 && blocos.length) blocos.push('<p>&nbsp;</p>');
    linhasEmBranco = 0;
    if (linha === '{itens}') {
      blocos.push(tabelaItensHtml(itens));
    } else if (linha.startsWith('# ')) {
      blocos.push(`<p style="text-align:center"><b>${inlineHtml(linha.slice(2).trim(), variables)}</b></p>`);
    } else if (linha.startsWith('## ')) {
      contadores[1] += 1;
      contadores.fill(0, 2);
      blocos.push(`<p><b>${inlineHtml(linha.slice(3).trim(), variables)}</b></p>`);
    } else {
      const italico = linha.startsWith('~ ');
      let corpo = italico ? linha.slice(2).trim() : linha;
      const numerado = /^(\+{1,3}) /.exec(corpo);
      if (numerado) {
        const nivel = numerado[1].length + 1;
        contadores[nivel] += 1;
        contadores.fill(0, nivel + 1);
        corpo = `${contadores.slice(1, nivel + 1).join('.')}. ${corpo.slice(numerado[0].length).trim()}`;
      }
      const html = inlineHtml(corpo, variables);
      blocos.push(`<p style="text-align:justify">${italico ? `<i>${html}</i>` : html}</p>`);
    }
  }
  return blocos.join('\n');
}

export function nomeArquivoMinutaContrato(dados: Pick<MinutaContratoDados, 'pregao' | 'fornecedor'>) {
  const pregao = `${String(dados.pregao.numeroCompra).replace(/\D/g, '').padStart(5, '0')}-${dados.pregao.anoCompra}`;
  const fornecedor = dados.fornecedor.nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `Minuta_Contrato_Pregao_${pregao}_${fornecedor || 'fornecedor'}.docx`;
}
