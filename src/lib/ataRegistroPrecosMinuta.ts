import * as CFB from 'cfb';

/**
 * Geração de minutas de Ata de Registro de Preços (ARP) a partir de um pregão SRP homologado.
 *
 * O texto vem do modelo oficial da AGU (Lei 14.133), guardado em public/modelos na atualização nov/2025.
 * As duas mudanças da atualização nov/2026 são aplicadas aqui: signatário identificado pelo CPF
 * descaracterizado (no lugar da matrícula, Parecer nº 00009/2026/CNLCA/CGU/AGU) e nova redação da
 * vigência (item 5.1). O gerador preenche o próprio .docx: mantém redação, numeração, estilos e brasão,
 * troca os campos do modelo pelos dados do pregão e marca o que ainda precisa ser preenchido.
 *
 * Convenção de revisão no documento gerado:
 * - azul: dado que veio do SIAGES (PNCP);
 * - [amarelo]: campo a preencher à mão;
 * - preto: texto do modelo AGU.
 */

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const COR_BANCO = '1F4E9A';
const COR_MODELO_VARIAVEL = 'FF0000';

export const MODELO_ATA_AGU_URL = '/modelos/modelo-ata-registro-precos-agu-nov25.docx';

export type MinutaAtaItem = {
  numeroItem: number;
  descricao: string;
  catmat: string | null;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
};

/** Dados da Receita Federal (via BrasilAPI) usados para qualificar o fornecedor na ata. */
export type MinutaAtaCadastroFornecedor = {
  endereco: string | null;
  telefone: string | null;
  email: string | null;
  /** Sugestão a partir do QSA (sócio-administrador); precisa ser conferida, pois pode assinar um procurador. */
  representante: string | null;
  situacaoCadastral: string | null;
};

export type MinutaAtaFornecedor = {
  ni: string;
  nome: string;
  porte: string | null;
  itens: MinutaAtaItem[];
  total: number;
  cadastro?: MinutaAtaCadastroFornecedor | null;
};

export type MinutaAtaPregao = {
  numeroControlePncp: string;
  numeroCompra: string;
  anoCompra: number;
  processo: string | null;
  objeto: string | null;
  uasgCodigo: string;
  campusNome: string;
  cidade: string;
  /** Do cadastro dos campi (`campi_cadastro`); sem ele, os campos ficam em amarelo. */
  campusCnpj?: string | null;
  campusEndereco?: string | null;
  /** Quem assina pelo campus (`campi_cadastro`): portaria já por extenso, CPF já descaracterizado. */
  signatario?: { nome?: string | null; cargo?: string | null; portaria?: string | null; cpf?: string | null } | null;
};

export type MinutaAtaDados = {
  pregao: MinutaAtaPregao;
  fornecedor: MinutaAtaFornecedor;
  numeroAta: string;
};

/** Item do pregão como a tela de pregões já carrega (licitacoes_pncp_itens + resultados). */
export type MinutaAtaItemFonte = {
  numeroItem: number;
  descricao: string | null;
  /** "Material" ou "Serviço" no PNCP; sugere o modelo de contrato da AGU. */
  materialOuServico?: string | null;
  unidadeMedida: string | null;
  quantidade: number | null;
  resultados: Array<{
    fornecedorNi: string | null;
    fornecedorNome: string | null;
    porteFornecedor: string | null;
    quantidadeHomologada: number | null;
    valorUnitarioHomologado: number | null;
    valorTotalHomologado: number | null;
  }>;
};

// ---------------------------------------------------------------- formatação

function soDigitos(value: string | null | undefined) {
  return (value ?? '').replace(/\D/g, '');
}

export function formatCnpjCpf(ni: string | null | undefined) {
  const d = soDigitos(ni);
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  return ni ?? '';
}

export function formatProcessoSei(processo: string | null | undefined) {
  const d = soDigitos(processo);
  if (d.length === 17) return `${d.slice(0, 5)}.${d.slice(5, 11)}/${d.slice(11, 15)}-${d.slice(15)}`;
  return processo ?? '';
}

function moeda(value: number) {
  return `R$\u00a0${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function quantidade(value: number) {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
}

function numeroComZeros(numero: string | number, ano: number) {
  const n = String(numero).replace(/\D/g, '') || '0';
  return `${n.padStart(5, '0')}/${ano}`;
}

// ---------------------------------------------------------------- dados

/** Agrupa os itens homologados pelo fornecedor vencedor (primeiro resultado de cada item). */
export function agruparItensPorFornecedor(
  itens: MinutaAtaItemFonte[],
  catmatPorItem: Record<number, string | null> = {},
): MinutaAtaFornecedor[] {
  const porFornecedor = new Map<string, MinutaAtaFornecedor>();
  for (const item of [...itens].sort((a, b) => a.numeroItem - b.numeroItem)) {
    const vencedor = item.resultados[0];
    if (!vencedor?.fornecedorNi) continue;
    const ni = soDigitos(vencedor.fornecedorNi);
    const qtd = vencedor.quantidadeHomologada ?? item.quantidade ?? 0;
    const unitario = vencedor.valorUnitarioHomologado ?? 0;
    const total = vencedor.valorTotalHomologado ?? Math.round(qtd * unitario * 100) / 100;
    const atual = porFornecedor.get(ni) ?? {
      ni,
      nome: vencedor.fornecedorNome ?? ni,
      porte: vencedor.porteFornecedor,
      itens: [],
      total: 0,
    };
    atual.itens.push({
      numeroItem: item.numeroItem,
      descricao: (item.descricao ?? '').replace(/\s+/g, ' ').trim(),
      catmat: catmatPorItem[item.numeroItem] ?? null,
      unidade: item.unidadeMedida ?? '',
      quantidade: qtd,
      valorUnitario: unitario,
      valorTotal: total,
    });
    atual.total = Math.round((atual.total + total) * 100) / 100;
    porFornecedor.set(ni, atual);
  }
  return [...porFornecedor.values()];
}

function texto(value: unknown) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : typeof value === 'number' ? String(value) : '';
}

function formatTelefone(value: unknown) {
  const d = soDigitos(texto(value));
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  return d || null;
}

/** Converte a resposta de `brasilapi.com.br/api/cnpj/v1/{cnpj}` nos campos que a ata usa. */
export function mapCadastroBrasilApi(data: Record<string, unknown> | null | undefined): MinutaAtaCadastroFornecedor | null {
  if (!data || typeof data !== 'object') return null;
  const logradouro = [texto(data.descricao_tipo_de_logradouro), texto(data.logradouro)].filter(Boolean).join(' ');
  const numero = texto(data.numero);
  const cep = soDigitos(texto(data.cep));
  const partes = [
    [logradouro, numero ? `nº ${numero}` : ''].filter(Boolean).join(', '),
    texto(data.complemento),
    texto(data.bairro),
    [texto(data.municipio), texto(data.uf)].filter(Boolean).join('/'),
    cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : '',
  ].filter(Boolean);
  const telefones = [formatTelefone(data.ddd_telefone_1), formatTelefone(data.ddd_telefone_2)].filter(Boolean);
  const qsa = Array.isArray(data.qsa) ? (data.qsa as Array<Record<string, unknown>>) : [];
  const socio = qsa.find((s) => /administrador|diretor|presidente|titular/i.test(texto(s.qualificacao_socio))) ?? qsa[0];
  const representante = socio
    ? [texto(socio.nome_socio), texto(socio.qualificacao_socio)].filter(Boolean).join(' — ')
    : null;
  const email = texto(data.email).toLowerCase();
  return {
    endereco: partes.length ? partes.join(', ') : null,
    telefone: telefones.length ? telefones.join(' / ') : null,
    email: email || null,
    representante: representante || null,
    situacaoCadastral: texto(data.descricao_situacao_cadastral) || null,
  };
}

/** Lê o código CATMAT/CATSER de cada item no payload PNCP do pregão (raw_data.itens). */
export function extrairCatmatPorItem(rawData: Record<string, unknown> | null | undefined) {
  const out: Record<number, string | null> = {};
  const itens = rawData && Array.isArray(rawData.itens) ? rawData.itens : [];
  for (const item of itens) {
    if (!item || typeof item !== 'object') continue;
    const registro = item as Record<string, unknown>;
    const numero = Number(registro.numeroItem);
    const codigo = registro.catalogoCodigoItem;
    if (Number.isFinite(numero)) out[numero] = codigo === null || codigo === undefined || codigo === '' ? null : String(codigo);
  }
  return out;
}

/** Próximos números de ata da UASG no ano, a partir das atas já registradas (ex.: 00002/2026 -> 00003/2026). */
export function sugerirNumerosAta(numerosExistentes: string[], ano: number, quantidadeNecessaria: number) {
  let maior = 0;
  for (const numero of numerosExistentes) {
    const match = /^(\d+)\/(\d{4})$/.exec(numero.trim());
    if (match && Number(match[2]) === ano) maior = Math.max(maior, Number(match[1]));
  }
  return Array.from({ length: quantidadeNecessaria }, (_, i) => numeroComZeros(maior + 1 + i, ano));
}

export function nomeArquivoMinuta(dados: MinutaAtaDados) {
  const primeiraPalavra = dados.fornecedor.nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z]+/)
    .find(Boolean) ?? 'fornecedor';
  const ata = dados.numeroAta.replace('/', '-');
  const pregao = numeroComZeros(dados.pregao.numeroCompra, dados.pregao.anoCompra).replace('/', '-');
  return `Minuta_ARP_${ata}_Pregao_${pregao}_${primeiraPalavra.toUpperCase()}.docx`;
}

// ---------------------------------------------------------------- XML helpers

type Parte = string | { banco: string } | { manual: string };

const banco = (texto: string | number): Parte => ({ banco: String(texto) });
const manual = (texto: string): Parte => ({ manual: `[${texto}]` });

function el(doc: Document, nome: string) {
  return doc.createElementNS(W_NS, `w:${nome}`);
}

function filhos(node: Element, localName: string) {
  return Array.from(node.childNodes).filter(
    (n): n is Element => n.nodeType === 1 && (n as Element).localName === localName && (n as Element).namespaceURI === W_NS,
  );
}

function descendentes(node: Element | Document, localName: string) {
  return Array.from(node.getElementsByTagNameNS(W_NS, localName));
}

function textoDe(node: Element) {
  return descendentes(node, 't').map((t) => t.textContent ?? '').join('');
}

function remover(node: Element | null | undefined) {
  node?.parentNode?.removeChild(node);
}

function proximoBloco(node: Element) {
  let atual = node.nextSibling;
  while (atual && !(atual.nodeType === 1 && ['p', 'tbl'].includes((atual as Element).localName))) atual = atual.nextSibling;
  return (atual as Element | null) ?? null;
}

// Ordem dos filhos de w:rPr exigida pelo schema OOXML (Word recusa arquivos fora de ordem).
const ORDEM_RPR = [
  'rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss',
  'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs',
  'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout',
  'specVanish', 'oMath',
];

function definirNoRpr(doc: Document, rPr: Element, nome: string, attrs: Record<string, string> = {}) {
  filhos(rPr, nome).forEach(remover);
  const novo = el(doc, nome);
  Object.entries(attrs).forEach(([k, v]) => novo.setAttributeNS(W_NS, `w:${k}`, v));
  const posicao = ORDEM_RPR.indexOf(nome);
  const depois = Array.from(rPr.childNodes).find(
    (n) => n.nodeType === 1 && ORDEM_RPR.indexOf((n as Element).localName) > posicao,
  );
  rPr.insertBefore(novo, depois ?? null);
}

function rprBase(p: Element) {
  const run = filhos(p, 'r').find((r) => descendentes(r, 't').length > 0);
  const rPr = run ? filhos(run, 'rPr')[0] : undefined;
  const copia = rPr ? (rPr.cloneNode(true) as Element) : el(p.ownerDocument, 'rPr');
  ['color', 'highlight', 'shd', 'i', 'iCs'].forEach((nome) => filhos(copia, nome).forEach(remover));
  return copia;
}

function adicionarRun(p: Element, parte: Parte, rPrBase: Element, negrito?: boolean) {
  const doc = p.ownerDocument;
  const texto = typeof parte === 'string' ? parte : 'banco' in parte ? parte.banco : parte.manual;
  const run = el(doc, 'r');
  const rPr = rPrBase.cloneNode(true) as Element;
  if (negrito) definirNoRpr(doc, rPr, 'b');
  if (typeof parte !== 'string' && 'banco' in parte) definirNoRpr(doc, rPr, 'color', { val: COR_BANCO });
  if (typeof parte !== 'string' && 'manual' in parte) definirNoRpr(doc, rPr, 'highlight', { val: 'yellow' });
  if (rPr.childNodes.length) run.appendChild(rPr);
  texto.split('\n').forEach((linha, i) => {
    if (i > 0) run.appendChild(el(doc, 'br'));
    const t = el(doc, 't');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = linha;
    run.appendChild(t);
  });
  p.appendChild(run);
}

/** Troca o texto do parágrafo mantendo estilo, numeração e desenhos (o brasão fica no cabeçalho). */
function reescrever(p: Element, partes: Parte[], opcoes: { negrito?: boolean; rPr?: Element } = {}) {
  const rPr = opcoes.rPr ?? rprBase(p);
  for (const filho of Array.from(p.childNodes)) {
    if (filho.nodeType !== 1) continue;
    const nome = (filho as Element).localName;
    if (nome === 'pPr') continue;
    if (nome === 'r' && descendentes(filho as Element, 'drawing').length > 0) continue;
    remover(filho as Element);
  }
  partes.forEach((parte) => adicionarRun(p, parte, rPr, opcoes.negrito));
}

function paragrafos(body: Element) {
  return descendentes(body, 'p');
}

function achar(body: Element, inicio: string) {
  const p = paragrafos(body).find((par) => textoDe(par).trim().startsWith(inicio));
  if (!p) throw new Error(`Modelo de ata diferente do esperado: não encontrei o trecho "${inicio}".`);
  return p;
}

function textoCelula(tc: Element, partes: Parte[], molde?: Element, alinharEsquerda = false) {
  const ps = filhos(tc, 'p');
  ps.slice(1).forEach(remover);
  const p = ps[0] ?? tc.appendChild(el(tc.ownerDocument, 'p'));
  if (molde) {
    filhos(p, 'pPr').forEach(remover);
    const pPrMolde = filhos(molde, 'pPr')[0];
    if (pPrMolde) p.insertBefore(pPrMolde.cloneNode(true), p.firstChild);
    if (alinharEsquerda) {
      const pPr = filhos(p, 'pPr')[0];
      const jc = pPr ? filhos(pPr, 'jc')[0] : undefined;
      jc?.setAttributeNS(W_NS, 'w:val', 'left');
    }
    reescrever(p, partes, { rPr: rprBase(molde) });
    return;
  }
  reescrever(p, partes);
}

// ---------------------------------------------------------------- preenchimento

/** "Diretor-Geral, Maria da Silva" do cadastro do campus; o que faltar fica em amarelo. */
function cargoENome(sig: MinutaAtaPregao['signatario']): Parte[] {
  const cargo = sig?.cargo?.trim();
  const nome = sig?.nome?.trim();
  if (cargo && nome) return [banco(`${cargo}, ${nome}`)];
  if (nome) return [manual('cargo'), ', ', banco(nome)];
  if (cargo) return [banco(cargo), ', ', manual('nome')];
  return [manual('cargo e nome, ex.: Diretor(a)-Geral')];
}

/** Endereço, contatos e representante: da Receita (azul) quando houver; senão, campo a preencher. */
function qualificacaoFornecedor(cadastro: MinutaAtaCadastroFornecedor | null | undefined): Parte[] {
  const contatos = [cadastro?.email, cadastro?.telefone].filter(Boolean).join(' / ');
  const partes: Parte[] = [
    '\nEndereço: ', cadastro?.endereco ? banco(cadastro.endereco) : manual('SICAF'),
    '  Contatos: ', contatos ? banco(contatos) : manual('e-mail/telefone'),
    '  Representante: ',
  ];
  if (cadastro?.representante) partes.push(banco(cadastro.representante), ' ', manual('conferir no SICAF/procuração e informar CPF com dígitos ocultos'));
  else partes.push(manual('nome e CPF com dígitos ocultos'));
  if (cadastro?.situacaoCadastral && !/ativa/i.test(cadastro.situacaoCadastral)) {
    partes.push('  Situação na Receita: ', banco(cadastro.situacaoCadastral), ' ', manual('verificar antes de assinar'));
  }
  return partes;
}

function preencherDocumento(doc: Document, dados: MinutaAtaDados) {
  const body = descendentes(doc, 'body')[0];
  if (!body) throw new Error('O modelo de ata não possui word/document.xml válido.');
  const { pregao, fornecedor } = dados;
  const numeroPregao = numeroComZeros(pregao.numeroCompra, pregao.anoCompra);
  const processo = formatProcessoSei(pregao.processo);
  const gerenciador = `IFRN — ${pregao.campusNome} (UASG ${pregao.uasgCodigo})`;

  // Comentários explicativos da AGU não vão para a minuta.
  ['commentRangeStart', 'commentRangeEnd'].forEach((nome) => descendentes(doc, nome).forEach(remover));
  descendentes(doc, 'commentReference').forEach((ref) => remover(ref.parentNode as Element));

  // Cabeçalho
  remover(achar(body, 'MODELO DE ATA DE REGISTRO'));
  reescrever(achar(body, 'ÓRGÃO OU ENTIDADE PÚBLICA'), [
    '\nMINISTÉRIO DA EDUCAÇÃO\nINSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DO RIO GRANDE DO NORTE\n',
    banco(pregao.campusNome.toUpperCase()),
  ], { negrito: true });
  reescrever(achar(body, 'Processo Administrativo n'), ['Processo Administrativo nº ', processo ? banco(processo) : manual('nº do processo')]);
  reescrever(achar(body, 'Ata de Registro de Preços nº'), [
    'Ata de Registro de Preços nº ', banco(dados.numeroAta), ' (número sugerido pelo SIAGES)',
  ], { negrito: true });

  // Preâmbulo (redação nov/2026: CPF descaracterizado no lugar da matrícula)
  const sig = pregao.signatario;
  reescrever(achar(body, 'O(A) [órgão'), [
    'O ', banco(`INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DO RIO GRANDE DO NORTE — ${pregao.campusNome} (UASG ${pregao.uasgCodigo})`),
    ', com sede no(a) ', pregao.campusEndereco ? banco(pregao.campusEndereco) : manual('endereço do campus'), ', na cidade de ', banco(pregao.cidade),
    ', inscrito(a) no CNPJ sob o nº ', pregao.campusCnpj ? banco(formatCnpjCpf(pregao.campusCnpj)) : manual('CNPJ da filial do campus'),
    ', neste ato representado(a) pelo(a) ', ...cargoENome(pregao.signatario),
    ', nomeado(a) pela ', ...(sig?.portaria ? [banco(sig.portaria)] : ['Portaria nº ', manual('nº'), ', de ', manual('data'), ', publicada no DOU de ', manual('data')]),
    ', inscrito no CPF sob o n.º ', sig?.cpf ? banco(sig.cpf) : manual('CPF com dígitos ocultos, ex.: XXX.456.789-XX'),
    ', considerando o julgamento da licitação na modalidade de pregão, na forma eletrônica, para REGISTRO DE PREÇOS nº ',
    banco(numeroPregao), ', publicada no ', banco(`Portal Nacional de Contratações Públicas (controle ${pregao.numeroControlePncp})`),
    ' de ', manual('data de publicação do edital'), ', processo administrativo n.º ', processo ? banco(processo) : manual('nº do processo'),
    ', RESOLVE registrar os preços da(s) empresa(s) indicada(s) e qualificada(s) nesta ATA, de acordo com a classificação por ela(s) '
      + 'alcançada(s) e na(s) quantidade(s) cotada(s), atendendo as condições previstas no Edital de licitação, sujeitando-se as partes '
      + 'às normas constantes na Lei nº 14.133, de 1º de abril de 2021, no Decreto n.º 11.462, de 31 de março de 2023, e em conformidade '
      + 'com as disposições a seguir:',
  ]);

  // 1. Objeto
  let objeto = (pregao.objeto ?? '').trim().replace(/\.$/, '');
  objeto = objeto.replace(/,?\s*conforme condições e exigências estabelecidas no termo de referência$/i, '');
  objeto = objeto ? objeto.charAt(0).toLowerCase() + objeto.slice(1) : '';
  reescrever(achar(body, 'A presente Ata tem por objeto'), [
    'A presente Ata tem por objeto o registro de preços para a eventual ', objeto ? banco(objeto) : manual('objeto'),
    ', especificado(s) no(s) item(ns) ', banco(fornecedor.itens.map((i) => i.numeroItem).join(', ')),
    ' do Termo de Referência, anexo ', manual('I'), ' do edital de licitação n.º ', banco(numeroPregao),
    ', que é parte integrante desta Ata, assim como as propostas cujos preços tenham sido registrados, independentemente de transcrição.',
  ]);

  // 2. Tabela de preços (primeira tabela do modelo)
  const tabelas = filhos(body, 'tbl');
  const tabelaPrecos = tabelas[0];
  const linhas = filhos(tabelaPrecos, 'tr');
  textoCelula(filhos(linhas[0], 'tc')[1], [
    'Fornecedor: ', banco(fornecedor.nome), ' — CNPJ ', banco(formatCnpjCpf(fornecedor.ni)),
    ...(fornecedor.porte ? [' — porte ', banco(fornecedor.porte)] : []),
    ...qualificacaoFornecedor(fornecedor.cadastro),
  ]);
  // Especificação mais larga (o modelo divide a largura igualmente entre as colunas).
  const larguras = [497, 2800, 1000, 1000, 800, 800, 700, 1000, 795];
  const grid = filhos(tabelaPrecos, 'tblGrid')[0];
  if (grid) filhos(grid, 'gridCol').forEach((col, i) => larguras[i] && col.setAttributeNS(W_NS, 'w:w', String(larguras[i])));
  linhas.slice(1).forEach((tr) => filhos(tr, 'tc').forEach((tc, i) => {
    const tcW = descendentes(tc, 'tcW')[0];
    if (tcW && larguras[i]) tcW.setAttributeNS(W_NS, 'w:w', String(larguras[i]));
  }));
  const moldes = filhos(linhas[1], 'tc').map((tc) => filhos(tc, 'p')[0]);
  const linhaModelo = linhas[2];
  for (const item of fornecedor.itens) {
    const tr = linhaModelo.cloneNode(true) as Element;
    tabelaPrecos.insertBefore(tr, linhaModelo);
    const valores: Parte[][] = [
      [banco(item.numeroItem)],
      [banco(item.descricao || '-'), ...(item.catmat ? [' (CATMAT/CATSER ', banco(item.catmat), ')'] : [])],
      [manual('marca')],
      [manual('modelo')],
      [banco(item.unidade || '-')],
      [banco(quantidade(item.quantidade))],
      [manual('mín.')],
      [banco(moeda(item.valorUnitario))],
      [manual('prazo')],
    ];
    filhos(tr, 'tc').forEach((tc, i) => textoCelula(tc, valores[i] ?? [''], moldes[i], i === 1));
  }
  remover(linhaModelo);
  const aposTabela = proximoBloco(tabelaPrecos);
  if (aposTabela?.localName === 'p') {
    reescrever(aposTabela, ['Valor total registrado para este fornecedor: ', banco(moeda(fornecedor.total))], { negrito: true });
  }

  // 3. Órgãos: gerenciador e participantes (a IRP não está no SIAGES; fica "não há" para conferir)
  reescrever(achar(body, 'O órgão gerenciador será'), ['O órgão gerenciador será o(a) ', banco(gerenciador), '.']);
  const naoHa = achar(body, 'Além do gerenciador, não há');
  const ou = proximoBloco(naoHa);
  const sao = ou ? proximoBloco(ou) : null;
  const tabelaParticipantes = sao ? proximoBloco(sao) : null;
  reescrever(naoHa, [
    'Além do gerenciador, não há órgãos e entidades públicas participantes do registro de preços. ',
    manual('confirmar na IRP; se houver participantes, incluir a tabela de órgãos participantes'),
  ]);
  [ou, sao, tabelaParticipantes?.localName === 'tbl' ? tabelaParticipantes : null].forEach(remover);

  // 4. Adesão: mantém a versão que admite adesão (padrão das ARPs do IFRN)
  reescrever(achar(body, 'DA ADESÃO À ATA'), ['DA ADESÃO À ATA DE REGISTRO DE PREÇOS']);
  const naoAdmitida = achar(body, 'Não será admitida a adesão');
  const ouAdesao = proximoBloco(naoAdmitida);
  remover(naoAdmitida);
  if (ouAdesao && textoDe(ouAdesao).trim() === 'OU') remover(ouAdesao);

  // 5. Vigência: redação da atualização nov/2026 (Orientação Normativa AGU nº 89/2024).
  reescrever(achar(body, 'A validade da Ata de Registro de Preços'), [
    'A vigência da Ata de Registro de Preços será de 1 (um) ano, contado a partir do primeiro dia útil subsequente à data de '
      + 'divulgação no PNCP, podendo ocorrer a sua prorrogação por igual período, mediante a anuência do fornecedor, desde que '
      + 'formalizada na vigência inicial da ata, por meio de termo aditivo, e comprovada a vantajosidade do preço registrado.',
  ]);

  // 5. Renovação do quantitativo na prorrogação: decisão do edital
  reescrever(achar(body, 'Em caso de prorrogação da ata'), [
    'Em caso de prorrogação da ata, ', manual('poderá OU não poderá — conforme o edital'),
    ' ser renovado o quantitativo originalmente registrado.',
  ]);

  for (const p of paragrafos(body)) {
    const texto = textoDe(p);
    if (texto.includes('[edital] OU [aviso de contratação direta]')) {
      reescrever(p, [texto.split('[edital] OU [aviso de contratação direta]').join('edital')]);
    }
  }

  // Fecho e assinaturas
  reescrever(achar(body, 'Para firmeza e validade'), [
    'Para firmeza e validade do pactuado, a presente Ata foi lavrada em ', manual('meio eletrônico OU nº de vias'),
    ', que, depois de lida e achada em ordem, vai assinada pelas partes e encaminhada cópia aos demais órgãos participantes (se houver).',
  ]);
  reescrever(achar(body, 'Local e data'), [banco(pregao.cidade), ', ', manual('data'), '.']);
  reescrever(achar(body, 'Representante legal do órgão gerenciador'), [
    sig?.nome?.trim() ? banco(sig.nome.trim()) : manual('nome do(a) Diretor(a)-Geral'), ' — representante legal do órgão gerenciador\n\n',
    fornecedor.cadastro?.representante
      ? banco(fornecedor.cadastro.representante.split(' — ')[0])
      : manual('nome do representante legal'),
    fornecedor.cadastro?.representante ? ' ' : '', fornecedor.cadastro?.representante ? manual('confirmar quem assina') : '',
    ' — ', banco(fornecedor.nome), ', fornecedor registrado',
  ]);

  // Anexo: cadastro de reserva. O PNCP traz só o vencedor de cada item.
  filhos(body, 'tbl').slice(1, 3).forEach((tbl) => {
    const trs = filhos(tbl, 'tr');
    const celula = filhos(trs[0], 'tc')[1];
    if (celula) {
      textoCelula(celula, [
        'Não há fornecedores nesta condição para os itens desta Ata. ', manual('confirmar na ata da sessão do Compras.gov.br'),
      ]);
    }
    remover(trs[2]);
  });

  // Estilos "vermelhos" do modelo (texto opcional) passam para o estilo do mesmo nível.
  const trocaEstilo: Record<string, string> = { 'Nvel2-Red': 'Nivel2', 'Nvel3-R': 'Nvel3' };
  descendentes(body, 'pStyle').forEach((estilo) => {
    const atual = estilo.getAttributeNS(W_NS, 'val') ?? '';
    if (trocaEstilo[atual]) estilo.setAttributeNS(W_NS, 'w:val', trocaEstilo[atual]);
  });

  normalizarCores(doc);
}

/** Texto vermelho do modelo que sobrou: o que ainda é campo vira amarelo; o resto fica preto. */
function normalizarCores(doc: Document) {
  // Marca de parágrafo (w:pPr/w:rPr) vermelha também volta ao preto.
  for (const pPr of descendentes(doc, 'pPr')) {
    for (const rPr of filhos(pPr, 'rPr')) {
      filhos(rPr, 'color').filter((c) => c.getAttributeNS(W_NS, 'val')?.toUpperCase() === COR_MODELO_VARIAVEL).forEach(remover);
      filhos(rPr, 'highlight').forEach(remover);
    }
  }
  for (const run of descendentes(doc, 'r')) {
    const rPr = filhos(run, 'rPr')[0];
    if (!rPr) continue;
    const texto = textoDe(run);
    const cor = filhos(rPr, 'color')[0];
    const vermelho = cor?.getAttributeNS(W_NS, 'val')?.toUpperCase() === COR_MODELO_VARIAVEL;
    const destaque = filhos(rPr, 'highlight')[0];
    if (destaque && !texto.startsWith('[')) remover(destaque);
    if (vermelho) {
      remover(cor);
      if (/\[|xx|XX|\.\.\.\./.test(texto)) definirNoRpr(doc, rPr, 'highlight', { val: 'yellow' });
    }
  }
}

// ---------------------------------------------------------------- pacote DOCX

function lerEntrada(cfb: CFB.CFB$Container, caminho: string) {
  const alvo = caminho.toLowerCase();
  const completo = cfb.FullPaths.find((p) => p.replace(/^Root Entry\//, '').toLowerCase() === alvo);
  return completo ? CFB.find(cfb, completo) : null;
}

function bytesDe(content: CFB.CFB$Blob | undefined) {
  return content instanceof Uint8Array ? content : Uint8Array.from((content as number[] | undefined) ?? []);
}

function editarXml(cfb: CFB.CFB$Container, caminho: string, editar: (doc: Document) => void) {
  const entrada = lerEntrada(cfb, caminho);
  if (!entrada?.content) return;
  const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytesDe(entrada.content)), 'application/xml');
  editar(doc);
  entrada.content = new TextEncoder().encode(new XMLSerializer().serializeToString(doc)) as unknown as CFB.CFB$Blob;
}

const PARTES_DE_COMENTARIO = ['word/comments.xml', 'word/commentsExtended.xml', 'word/commentsIds.xml', 'word/people.xml'];

function retirarPartesDeComentario(cfb: CFB.CFB$Container) {
  for (const caminho of PARTES_DE_COMENTARIO) {
    const completo = cfb.FullPaths.find((p) => p.replace(/^Root Entry\//, '').toLowerCase() === caminho.toLowerCase());
    if (completo) CFB.utils.cfb_del(cfb, completo);
  }
  editarXml(cfb, 'word/_rels/document.xml.rels', (doc) => {
    Array.from(doc.getElementsByTagNameNS(REL_NS, 'Relationship'))
      .filter((rel) => PARTES_DE_COMENTARIO.some((p) => p.endsWith(`/${rel.getAttribute('Target') ?? ''}`)))
      .forEach(remover);
  });
  editarXml(cfb, '[Content_Types].xml', (doc) => {
    Array.from(doc.getElementsByTagNameNS(CT_NS, 'Override'))
      .filter((ov) => PARTES_DE_COMENTARIO.some((p) => `/${p}` === ov.getAttribute('PartName')))
      .forEach(remover);
  });
}

function limparRodape(cfb: CFB.CFB$Container) {
  const rodapes = cfb.FullPaths
    .map((p) => p.replace(/^Root Entry\//, ''))
    .filter((p) => /^word\/footer\d*\.xml$/i.test(p));
  for (const caminho of rodapes) {
    editarXml(cfb, caminho, (doc) => {
      descendentes(doc, 'p')
        .filter((p) => /Câmara Nacional|Modelo de|Aprovado pela|Identidade visual|Atualização/.test(textoDe(p)))
        .forEach(remover);
    });
  }
}

/** Gera o .docx da minuta de um fornecedor a partir dos bytes do modelo AGU. */
export function gerarMinutaAtaDocx(modelo: Uint8Array, dados: MinutaAtaDados): Uint8Array {
  const cfb = CFB.read(modelo, { type: 'array' });
  if (!lerEntrada(cfb, 'word/document.xml')) throw new Error('O modelo de ata não possui word/document.xml.');
  editarXml(cfb, 'word/document.xml', (doc) => preencherDocumento(doc, dados));
  retirarPartesDeComentario(cfb);
  limparRodape(cfb);
  return Uint8Array.from(CFB.write(cfb, { type: 'array', fileType: 'zip', compression: true }) as ArrayLike<number>);
}

/** Junta várias minutas num .zip (um arquivo por fornecedor). */
export function empacotarMinutasZip(arquivos: Array<{ nome: string; bytes: Uint8Array }>): Uint8Array {
  const cfb = CFB.utils.cfb_new();
  arquivos.forEach(({ nome, bytes }) => CFB.utils.cfb_add(cfb, nome, bytes));
  const lixo = cfb.FullPaths.find((p) => p.includes('\u0001Sh33tJ5'));
  if (lixo) CFB.utils.cfb_del(cfb, lixo);
  return Uint8Array.from(CFB.write(cfb, { type: 'array', fileType: 'zip', compression: true }) as ArrayLike<number>);
}
