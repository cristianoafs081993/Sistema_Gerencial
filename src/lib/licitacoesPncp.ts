export const IFRN_CNPJ = '10877412000168';
export const DEFAULT_PNCP_UASG = '158366';
export const PREGAO_ELETRONICO_MODALIDADE_ID = 6;
export const PNCP_MAX_WINDOW_DAYS = 365;
export const PNCP_PUBLICATION_ENDPOINT = 'https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao';
export const PNCP_ITEMS_ENDPOINT_BASE = 'https://pncp.gov.br/api/pncp/v1/orgaos';

export type PncpUasgCatalogItem = {
  codigo: string;
  nome: string;
  cnpj: string;
  codigoOrgao: string;
  aliases?: string[];
};

export const IFRN_UASG_CATALOG: PncpUasgCatalogItem[] = [
  { codigo: '152711', nome: 'Natal - Cidade Alta', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '152756', nome: 'Parnamirim', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '152757', nome: 'Nova Cruz', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '154582', nome: 'São Gonçalo do Amarante', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '154838', nome: 'Ceará-Mirim', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '154839', nome: 'Canguaretama', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '154840', nome: 'São Paulo do Potengi', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158155', nome: 'Reitoria', cnpj: IFRN_CNPJ, codigoOrgao: '26435', aliases: ['Lajes', 'Natal - Zona Leste (EAD)'] },
  { codigo: '158365', nome: 'Mossoró', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158366', nome: 'Currais Novos', cnpj: IFRN_CNPJ, codigoOrgao: '26435', aliases: ['Jucurutu', 'Parelhas'] },
  { codigo: '158367', nome: 'Ipanguaçu', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158368', nome: 'Natal - Zona Norte', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158369', nome: 'Natal - Central', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158370', nome: 'Caicó', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158371', nome: 'Apodi', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158372', nome: 'Santa Cruz', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158373', nome: 'João Câmara', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158374', nome: 'Pau dos Ferros', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
  { codigo: '158375', nome: 'Macau', cnpj: IFRN_CNPJ, codigoOrgao: '26435' },
];

export const DEFAULT_PNCP_UASGS = IFRN_UASG_CATALOG.map((item) => item.codigo);

export type PncpCompraRaw = Record<string, unknown>;
export type PncpItemRaw = Record<string, unknown>;

type UnidadeOrgao = {
  codigoUnidade?: unknown;
  nomeUnidade?: unknown;
  ufSigla?: unknown;
  municipioNome?: unknown;
  codigoIbge?: unknown;
};

type OrgaoEntidade = {
  cnpj?: unknown;
  razaoSocial?: unknown;
};

type AmparoLegal = {
  codigo?: unknown;
  nome?: unknown;
  descricao?: unknown;
};

export type LicitacaoPncpPayload = {
  numero_controle_pncp: string;
  cnpj_orgao: string;
  razao_social_orgao: string | null;
  ano_compra: number;
  sequencial_compra: number;
  numero_compra: string | null;
  processo: string | null;
  objeto_compra: string | null;
  modalidade_id: number | null;
  modalidade_nome: string | null;
  modo_disputa_id: number | null;
  modo_disputa_nome: string | null;
  situacao_compra_id: number | null;
  situacao_compra_nome: string | null;
  uasg_codigo: string | null;
  uasg_nome: string | null;
  unidade_uf: string | null;
  unidade_municipio: string | null;
  unidade_codigo_ibge: string | null;
  valor_total_estimado: number | null;
  valor_total_homologado: number | null;
  srp: boolean | null;
  data_publicacao_pncp: string | null;
  data_abertura_proposta: string | null;
  data_encerramento_proposta: string | null;
  data_inclusao: string | null;
  data_atualizacao: string | null;
  data_atualizacao_global: string | null;
  amparo_legal_codigo: number | null;
  amparo_legal_nome: string | null;
  amparo_legal_descricao: string | null;
  tipo_instrumento_convocatorio_codigo: number | null;
  tipo_instrumento_convocatorio_nome: string | null;
  usuario_nome: string | null;
  informacao_complementar: string | null;
  link_sistema_origem: string | null;
  link_processo_eletronico: string | null;
  raw_data: PncpCompraRaw;
};

export type DateWindow = {
  dataInicial: string;
  dataFinal: string;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function toStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  return normalized ? normalized : null;
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toBooleanOrNull(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === null || value === undefined) return null;
  if (String(value).toLowerCase() === 'true') return true;
  if (String(value).toLowerCase() === 'false') return false;
  return null;
}

function toIsoStringOrNull(value: unknown): string | null {
  const raw = toStringOrNull(value);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toISOString();
}

export function normalizePncpDate(value: string | Date): string {
  if (value instanceof Date) {
    return [
      value.getUTCFullYear(),
      String(value.getUTCMonth() + 1).padStart(2, '0'),
      String(value.getUTCDate()).padStart(2, '0'),
    ].join('');
  }

  const digits = value.replace(/\D/g, '');
  if (digits.length === 8) return digits;

  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Data PNCP invalida: ${value}`);
  }
  return normalizePncpDate(parsed);
}

function parsePncpDate(value: string): Date {
  const normalized = normalizePncpDate(value);
  const year = Number(normalized.slice(0, 4));
  const month = Number(normalized.slice(4, 6));
  const day = Number(normalized.slice(6, 8));
  return new Date(Date.UTC(year, month - 1, day));
}

function addUtcDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function splitPncpDateRange(dataInicial: string, dataFinal: string, maxDays = PNCP_MAX_WINDOW_DAYS): DateWindow[] {
  if (maxDays < 1) throw new Error('A janela minima deve ser de 1 dia.');

  const start = parsePncpDate(dataInicial);
  const end = parsePncpDate(dataFinal);
  if (start > end) throw new Error('A data inicial nao pode ser maior que a data final.');

  const windows: DateWindow[] = [];
  let cursor = start;
  while (cursor <= end) {
    const windowEnd = addUtcDays(cursor, maxDays - 1);
    const resolvedEnd = windowEnd < end ? windowEnd : end;
    windows.push({
      dataInicial: normalizePncpDate(cursor),
      dataFinal: normalizePncpDate(resolvedEnd),
    });
    cursor = addUtcDays(resolvedEnd, 1);
  }

  return windows;
}

export function buildPncpCompraUrl(cnpj: string | null | undefined, anoCompra: number | string, sequencialCompra: number | string) {
  const cleanCnpj = (cnpj && cnpj !== 'null') ? String(cnpj).replace(/\D/g, '') : IFRN_CNPJ;
  const cleanSeq = Number(sequencialCompra);
  const cleanYear = Number(anoCompra);
  return `https://pncp.gov.br/app/editais/${cleanCnpj}/${cleanYear}/${cleanSeq}`;
}

export function buildPncpPublicationUrl(params: {
  cnpj: string;
  unidadeCodigo?: string | null;
  dataInicial: string;
  dataFinal: string;
  modalidadeId: number;
  pagina: number;
}) {
  const search = new URLSearchParams({
    dataInicial: params.dataInicial,
    dataFinal: params.dataFinal,
    codigoModalidadeContratacao: String(params.modalidadeId),
    cnpj: params.cnpj,
    pagina: String(params.pagina),
  });

  if (params.unidadeCodigo) {
    search.set('codigoUnidadeAdministrativa', params.unidadeCodigo);
  }

  return `${PNCP_PUBLICATION_ENDPOINT}?${search.toString()}`;
}

export function buildPncpItemsUrl(params: {
  cnpj: string;
  anoCompra: number;
  sequencialCompra: number;
  pagina?: number;
  tamanhoPagina?: number;
}) {
  const search = new URLSearchParams();
  if (params.pagina) search.set('pagina', String(params.pagina));
  if (params.tamanhoPagina) search.set('tamanhoPagina', String(params.tamanhoPagina));

  const query = search.toString();
  const path = `${PNCP_ITEMS_ENDPOINT_BASE}/${params.cnpj}/compras/${params.anoCompra}/${params.sequencialCompra}/itens`;
  return query ? `${path}?${query}` : path;
}

export function normalizePncpSearchText(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function pncpItemMatchesSearch(item: PncpItemRaw, search?: string) {
  const needle = normalizePncpSearchText(search);
  if (!needle) return true;
  return normalizePncpSearchText(JSON.stringify(item)).includes(needle);
}

export function pncpCompraMatchesItemSearch(raw: PncpCompraRaw, itemBusca?: string) {
  const needle = normalizePncpSearchText(itemBusca);
  if (!needle) return true;

  const itens = raw.itens;
  if (!Array.isArray(itens)) return false;
  return itens.some((item) => pncpItemMatchesSearch(asRecord(item), needle));
}

function toComprasGovModalidadeCodigo(modalidadeId: number) {
  if (modalidadeId === PREGAO_ELETRONICO_MODALIDADE_ID) return 5;
  return modalidadeId;
}

export function buildComprasGovCompraKey(uasgCodigo: string | null, modalidadeId: number | null, numeroCompra: string | null, anoCompra: number | null) {
  if (!uasgCodigo || !modalidadeId || !numeroCompra || !anoCompra) return null;
  return `${uasgCodigo}${String(toComprasGovModalidadeCodigo(modalidadeId)).padStart(2, '0')}${String(numeroCompra).padStart(5, '0')}${anoCompra}`;
}

export function mapPncpCompra(raw: PncpCompraRaw): LicitacaoPncpPayload {
  const unidade = asRecord(raw.unidadeOrgao) as UnidadeOrgao;
  const orgao = asRecord(raw.orgaoEntidade) as OrgaoEntidade;
  const amparo = asRecord(raw.amparoLegal) as AmparoLegal;
  const numeroControlePNCP = toStringOrNull(raw.numeroControlePNCP);
  const anoCompra = toNumberOrNull(raw.anoCompra);
  const sequencialCompra = toNumberOrNull(raw.sequencialCompra);

  if (!numeroControlePNCP) throw new Error('Compra PNCP sem numeroControlePNCP.');
  if (!anoCompra || !sequencialCompra) throw new Error(`Compra PNCP ${numeroControlePNCP} sem ano/sequencial.`);

  return {
    numero_controle_pncp: numeroControlePNCP,
    cnpj_orgao: toStringOrNull(orgao.cnpj) ?? IFRN_CNPJ,
    razao_social_orgao: toStringOrNull(orgao.razaoSocial),
    ano_compra: anoCompra,
    sequencial_compra: sequencialCompra,
    numero_compra: toStringOrNull(raw.numeroCompra),
    processo: toStringOrNull(raw.processo),
    objeto_compra: toStringOrNull(raw.objetoCompra),
    modalidade_id: toNumberOrNull(raw.modalidadeId),
    modalidade_nome: toStringOrNull(raw.modalidadeNome),
    modo_disputa_id: toNumberOrNull(raw.modoDisputaId),
    modo_disputa_nome: toStringOrNull(raw.modoDisputaNome),
    situacao_compra_id: toNumberOrNull(raw.situacaoCompraId),
    situacao_compra_nome: toStringOrNull(raw.situacaoCompraNome),
    uasg_codigo: toStringOrNull(unidade.codigoUnidade),
    uasg_nome: toStringOrNull(unidade.nomeUnidade),
    unidade_uf: toStringOrNull(unidade.ufSigla),
    unidade_municipio: toStringOrNull(unidade.municipioNome),
    unidade_codigo_ibge: toStringOrNull(unidade.codigoIbge),
    valor_total_estimado: toNumberOrNull(raw.valorTotalEstimado),
    valor_total_homologado: toNumberOrNull(raw.valorTotalHomologado),
    srp: toBooleanOrNull(raw.srp),
    data_publicacao_pncp: toIsoStringOrNull(raw.dataPublicacaoPncp),
    data_abertura_proposta: toIsoStringOrNull(raw.dataAberturaProposta),
    data_encerramento_proposta: toIsoStringOrNull(raw.dataEncerramentoProposta),
    data_inclusao: toIsoStringOrNull(raw.dataInclusao),
    data_atualizacao: toIsoStringOrNull(raw.dataAtualizacao),
    data_atualizacao_global: toIsoStringOrNull(raw.dataAtualizacaoGlobal),
    amparo_legal_codigo: toNumberOrNull(amparo.codigo),
    amparo_legal_nome: toStringOrNull(amparo.nome),
    amparo_legal_descricao: toStringOrNull(amparo.descricao),
    tipo_instrumento_convocatorio_codigo: toNumberOrNull(raw.tipoInstrumentoConvocatorioCodigo),
    tipo_instrumento_convocatorio_nome: toStringOrNull(raw.tipoInstrumentoConvocatorioNome),
    usuario_nome: toStringOrNull(raw.usuarioNome),
    informacao_complementar: toStringOrNull(raw.informacaoComplementar),
    link_sistema_origem: toStringOrNull(raw.linkSistemaOrigem),
    link_processo_eletronico: toStringOrNull(raw.linkProcessoEletronico),
    raw_data: raw,
  };
}

export function buildPncpItemResultadosUrl(params: {
  cnpj: string;
  anoCompra: number;
  sequencialCompra: number;
  numeroItem: number;
}) {
  return `${PNCP_ITEMS_ENDPOINT_BASE}/${params.cnpj}/compras/${params.anoCompra}/${params.sequencialCompra}/itens/${params.numeroItem}/resultados`;
}

export type LicitacaoPncpItemPayload = {
  numero_controle_pncp: string;
  numero_item: number;
  descricao: string | null;
  material_ou_servico: string | null;
  unidade_medida: string | null;
  quantidade: number | null;
  valor_unitario_estimado: number | null;
  valor_total_estimado: number | null;
  situacao_item: string | null;
  criterio_julgamento: string | null;
  tipo_beneficio: string | null;
  tem_resultado: boolean;
  item_atualizado_em: string | null;
  raw_data: PncpItemRaw;
};

export type LicitacaoPncpResultadoPayload = {
  numero_controle_pncp: string;
  numero_item: number;
  sequencial_resultado: number;
  fornecedor_ni: string | null;
  fornecedor_nome: string | null;
  porte_fornecedor: string | null;
  quantidade_homologada: number | null;
  valor_unitario_homologado: number | null;
  valor_total_homologado: number | null;
  percentual_desconto: number | null;
  ordem_classificacao_srp: number | null;
  data_resultado: string | null;
  situacao: string | null;
  raw_data: Record<string, unknown>;
};

/** Item da compra (endpoint /itens do PNCP) para a tabela licitacoes_pncp_itens. */
export function mapPncpItem(numeroControle: string, raw: PncpItemRaw): LicitacaoPncpItemPayload | null {
  const numeroItem = toNumberOrNull(raw.numeroItem);
  if (!numeroItem) return null;
  return {
    numero_controle_pncp: numeroControle,
    numero_item: numeroItem,
    descricao: toStringOrNull(raw.descricao),
    material_ou_servico: toStringOrNull(raw.materialOuServicoNome),
    unidade_medida: toStringOrNull(raw.unidadeMedida),
    quantidade: toNumberOrNull(raw.quantidade),
    valor_unitario_estimado: toNumberOrNull(raw.valorUnitarioEstimado),
    valor_total_estimado: toNumberOrNull(raw.valorTotal),
    situacao_item: toStringOrNull(raw.situacaoCompraItemNome),
    criterio_julgamento: toStringOrNull(raw.criterioJulgamentoNome),
    tipo_beneficio: toStringOrNull(raw.tipoBeneficioNome),
    tem_resultado: toBooleanOrNull(raw.temResultado) === true,
    item_atualizado_em: toIsoStringOrNull(raw.dataAtualizacao),
    raw_data: raw,
  };
}

/** Resultado do item (endpoint /itens/{n}/resultados do PNCP): fornecedor vencedor e valor homologado. */
export function mapPncpResultado(numeroControle: string, numeroItem: number, raw: Record<string, unknown>): LicitacaoPncpResultadoPayload {
  const dataResultado = toStringOrNull(raw.dataResultado);
  return {
    numero_controle_pncp: numeroControle,
    numero_item: toNumberOrNull(raw.numeroItem) ?? numeroItem,
    sequencial_resultado: toNumberOrNull(raw.sequencialResultado) ?? 1,
    fornecedor_ni: toStringOrNull(raw.niFornecedor),
    fornecedor_nome: toStringOrNull(raw.nomeRazaoSocialFornecedor),
    porte_fornecedor: toStringOrNull(raw.porteFornecedorNome),
    quantidade_homologada: toNumberOrNull(raw.quantidadeHomologada),
    valor_unitario_homologado: toNumberOrNull(raw.valorUnitarioHomologado),
    valor_total_homologado: toNumberOrNull(raw.valorTotalHomologado),
    percentual_desconto: toNumberOrNull(raw.percentualDesconto),
    ordem_classificacao_srp: toNumberOrNull(raw.ordemClassificacaoSrp),
    data_resultado: dataResultado ? dataResultado.slice(0, 10) : null,
    situacao: toStringOrNull(raw.situacaoCompraItemResultadoNome),
    raw_data: raw,
  };
}

/**
 * Decide se a sincronização precisa (re)buscar itens e resultados de uma compra:
 * compra nova, itens nunca sincronizados ou compra alterada no PNCP depois da última leitura dos itens.
 */
export function compraPrecisaSincronizarItens(
  existente: { itens_sincronizados_em: string | null } | undefined,
  dataAtualizacaoGlobal: string | null,
) {
  if (!existente || !existente.itens_sincronizados_em) return true;
  if (!dataAtualizacaoGlobal) return false;
  return Date.parse(dataAtualizacaoGlobal) > Date.parse(existente.itens_sincronizados_em);
}

/**
 * Ordem das janelas de listagem numa passada da rotação de pregões (índices em ordem da mais
 * recente para a mais antiga). A mais recente (0) entra sempre, para a agenda ficar em dia; as
 * demais seguem um cursor salvo por UASG, para que cada passada continue de onde a anterior parou
 * em vez de recomeçar das mais novas e nunca chegar às antigas.
 */
export function planRotateWindows(totalJanelas: number, cursor: number | null | undefined) {
  if (totalJanelas <= 0) return [];
  const antigas = totalJanelas - 1;
  if (antigas === 0) return [0];
  const inicio = Number.isInteger(cursor) && (cursor as number) >= 1 && (cursor as number) <= antigas ? (cursor as number) : 1;
  const ordem = [0];
  for (let passo = 0; passo < antigas; passo += 1) ordem.push(((inicio - 1 + passo) % antigas) + 1);
  return ordem;
}

/** Cursor da próxima passada: a janela antiga seguinte à última efetivamente consultada. */
export function nextRotateCursor(totalJanelas: number, ultimaAntigaConsultada: number | null, cursorAtual: number | null | undefined) {
  const antigas = totalJanelas - 1;
  if (antigas <= 0) return 1;
  if (ultimaAntigaConsultada == null) return planRotateWindows(totalJanelas, cursorAtual)[1] ?? 1;
  return (ultimaAntigaConsultada % antigas) + 1;
}

export type FasePregao = 'propostas' | 'julgamento' | 'homologado' | 'cancelado' | 'suspenso' | 'sem-data';

/** Fase do pregão para a tela: mesma regra dos filtros do serviço e dos indicadores no banco. */
export function getFasePregao(
  row: {
    situacaoCompraId: number | null;
    dataEncerramentoProposta: string | null;
    valorTotalHomologado: number | null;
  },
  now = new Date(),
): FasePregao {
  if (row.situacaoCompraId === 2 || row.situacaoCompraId === 3) return 'cancelado';
  if (row.situacaoCompraId === 4) return 'suspenso';
  if ((row.valorTotalHomologado ?? 0) > 0) return 'homologado';
  if (!row.dataEncerramentoProposta) return 'sem-data';
  return Date.parse(row.dataEncerramentoProposta) > now.getTime() ? 'propostas' : 'julgamento';
}

export const FASE_PREGAO_LABEL: Record<FasePregao, string> = {
  propostas: 'Recebendo propostas',
  julgamento: 'Em julgamento',
  homologado: 'Homologado',
  cancelado: 'Revogado/anulado',
  suspenso: 'Suspenso',
  'sem-data': 'Sem data',
};

/** Economia = estimado − homologado, só nos itens que têm resultado. */
export function calcularEconomia(itens: Array<{ valorTotalEstimado: number | null; valorTotalHomologado: number | null }>) {
  let estimado = 0;
  let homologado = 0;
  for (const item of itens) {
    if (item.valorTotalEstimado === null || item.valorTotalHomologado === null) continue;
    estimado += item.valorTotalEstimado;
    homologado += item.valorTotalHomologado;
  }
  const valor = estimado - homologado;
  return { estimado, homologado, valor, percentual: estimado > 0 ? valor / estimado : null };
}

/**
 * O PNCP publica datas no horário de Brasília sem fuso, e a sincronização grava esse relógio como UTC.
 * Formatar em UTC devolve o horário exato do edital.
 */
export function formatSessaoPregao(value: string | null | undefined) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('pt-BR', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Número da licitação no formato do Portal da Transparência: 5 dígitos + ano (NNNNNAAAA). */
export function buildPortalLicitacaoNumero(numeroCompra: string | null | undefined, anoCompra: number | null | undefined) {
  const digits = String(numeroCompra ?? '').replace(/\D/g, '');
  if (!digits || !anoCompra) return null;
  return `${digits.slice(-5).padStart(5, '0')}${anoCompra}`;
}

/** Valores do Portal vêm como texto, às vezes no formato brasileiro ("1.234,56"). */
export function parsePortalValor(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  const parsed = Number(normalized.replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function parsePortalData(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
}

export type LicitacaoPncpEmpenhoPayload = {
  numero_controle_pncp: string;
  empenho: string;
  empenho_resumido: string | null;
  ug_emitente: string | null;
  data_emissao: string | null;
  valor: number | null;
  observacao: string | null;
  fonte: string;
  raw_data: Record<string, unknown>;
};

/**
 * Empenho do endpoint /licitacoes/empenhos do Portal (EmpenhoComprasDTO:
 * empenho, empenhoResumido, dataEmissao, valor, observacao). A UG emitente são os
 * 6 primeiros dígitos do código completo do empenho.
 */
export function mapPortalEmpenhoLicitacao(numeroControle: string, raw: Record<string, unknown>): LicitacaoPncpEmpenhoPayload | null {
  const empenho = toStringOrNull(raw.empenho);
  if (!empenho) return null;
  const ug = empenho.match(/^(\d{6})/)?.[1] ?? null;
  const resumido = toStringOrNull(raw.empenhoResumido) ?? empenho.match(/(\d{4}NE\d{6})$/)?.[1] ?? null;
  return {
    numero_controle_pncp: numeroControle,
    empenho,
    empenho_resumido: resumido,
    ug_emitente: ug,
    data_emissao: parsePortalData(raw.dataEmissao),
    valor: parsePortalValor(raw.valor),
    observacao: toStringOrNull(raw.observacao),
    fonte: 'portal-transparencia',
    raw_data: raw,
  };
}
