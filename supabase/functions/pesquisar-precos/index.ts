import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import {
  GEMINI_KEY_REQUIRED_CODE,
  GEMINI_KEY_REQUIRED_MESSAGE,
  contextGeminiKey,
  resolveGeminiKeyForUser,
  runWithGeminiKey,
} from '../_shared/gemini_key.ts';
import { comparablePrice, normalizeMeasure, packageOptions, withPackage } from './comparablePrice.ts';
import {
  MIN_EXACT_PRICES,
  buildCatalogPrompt,
  buildReviewPrompt,
  MAX_CATALOG_OPTIONS,
  parseCatalogResponse,
  parseReviewResponse,
  sanitizeReviewGroups,
  shortlistMaterials,
} from './similarMaterials.ts';
import { chooseServiceUnit, serviceUnit, serviceUnitOptions, shortlistServices } from './similarServices.ts';

const COMPRAS_API_BASE = 'https://dadosabertos.compras.gov.br';
const DEFAULT_LIMIT = 100;
const MAX_ITEMS = 25;
const MAX_PDM_PAGES = 3;
const MAX_PRICES_PER_MATERIAL = 5;
const GEMINI_TIMEOUT_MS = 60000;
const REQUEST_TIMEOUT_MS = 60000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type SearchItem = {
  localId: string;
  itemNumber: string;
  description: string;
  catalogType: 'material' | 'service';
  catalogCode: string;
  quantity: number;
  unit: string;
  targetCapacity: number | null;
  targetMeasureUnit: string | null;
  referenceUnitCost?: number | null;
};

type PriceApiRow = Record<string, unknown>;

type PriceResearchBooleanFilter = '' | 'yes' | 'no';
type SearchSourceMode = 'local' | 'live';

type SearchFilters = {
  description?: string;
  catalogCode?: string;
  startDate?: string;
  endDate?: string;
  purchaseNumber?: string;
  uasg?: string;
  agencyName?: string;
  supplierDocument?: string;
  quantityMin?: number | null;
  quantityMax?: number | null;
  unit?: string;
  state?: string;
  region?: string;
  modality?: string;
  brand?: string;
  srp?: PriceResearchBooleanFilter;
  meEpp?: PriceResearchBooleanFilter;
  sustainable?: PriceResearchBooleanFilter;
  adjudicationStartDate?: string;
  adjudicationEndDate?: string;
  homologationStartDate?: string;
  homologationEndDate?: string;
  rawDataText?: string;
};

type SearchRequest = {
  items?: SearchItem[];
  limit?: number;
  filters?: SearchFilters;
  sourceMode?: SearchSourceMode;
  /** 'avaliar-similares' não busca preços: o Gemini julga os materiais parecidos de vários itens de uma vez. */
  /** 'sugerir-catmat' também não: o Gemini aponta, entre os códigos enviados, os que correspondem a cada item. */
  action?: 'avaliar-similares' | 'sugerir-catmat';
  groups?: unknown;
};

class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type RankedCandidate = {
  id: string;
  sourceType: 'compras_gov_precos';
  sourceLabel: string;
  sourceUrl: string;
  pncpSearchUrl: string;
  purchaseId: string;
  purchaseItemId: string;
  purchaseDate: string | null;
  resultDate: string | null;
  supplierDocument: string | null;
  supplierName: string | null;
  agencyCode: string | null;
  agencyName: string | null;
  state: string | null;
  municipality: string | null;
  description: string;
  detailedDescription: string | null;
  brand: string | null;
  quantity: number | null;
  originalUnitPrice: number;
  comparableUnitPrice: number;
  originalUnitLabel: string;
  unitCompatible: boolean;
  aiScore: number;
  aiReason: string;
  selected: boolean;
  exclusionReason: string;
  rawData: PriceApiRow;
  matchType?: 'exact';
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`A variável ${name} precisa estar configurada.`);
  return value;
}

function textOrNull(value: unknown) {
  const normalized = String(value ?? '').trim();
  return normalized || null;
}

function numberOrNull(value: unknown) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeText(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value: unknown) {
  return new Set(
    normalizeText(value)
      .split(' ')
      .filter((token) => token.length > 2),
  );
}

const REGION_BY_UF: Record<string, string> = {
  AC: 'Norte', AP: 'Norte', AM: 'Norte', PA: 'Norte', RO: 'Norte', RR: 'Norte', TO: 'Norte',
  AL: 'Nordeste', BA: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste', PB: 'Nordeste', PE: 'Nordeste', PI: 'Nordeste', RN: 'Nordeste', SE: 'Nordeste',
  DF: 'Centro-Oeste', GO: 'Centro-Oeste', MT: 'Centro-Oeste', MS: 'Centro-Oeste',
  ES: 'Sudeste', MG: 'Sudeste', RJ: 'Sudeste', SP: 'Sudeste',
  PR: 'Sul', RS: 'Sul', SC: 'Sul',
};

function normalizeDigits(value: unknown) {
  return String(value ?? '').replace(/\D/g, '');
}

function normalizeUasg(value: unknown) {
  return normalizeDigits(value).slice(0, 6);
}

function hasFilters(filters?: SearchFilters | null) {
  if (!filters) return false;
  return Object.values(filters).some((value) => {
    if (value === null || value === undefined || value === '') return false;
    if (typeof value === 'number') return Number.isFinite(value);
    return true;
  });
}

function normalizeFilters(filters?: SearchFilters | null): SearchFilters {
  if (!filters || typeof filters !== 'object') return {};
  const date = (value: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '')) ? String(value) : undefined;
  const booleanFilter = (value: unknown): PriceResearchBooleanFilter => value === 'yes' || value === 'no' ? value : '';
  const numberFilter = (value: unknown) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  return {
    description: textOrNull(filters.description) ?? undefined,
    catalogCode: normalizeDigits(filters.catalogCode) || undefined,
    startDate: date(filters.startDate),
    endDate: date(filters.endDate),
    purchaseNumber: textOrNull(filters.purchaseNumber) ?? undefined,
    uasg: normalizeUasg(filters.uasg) || undefined,
    agencyName: textOrNull(filters.agencyName) ?? undefined,
    supplierDocument: normalizeDigits(filters.supplierDocument) || undefined,
    quantityMin: numberFilter(filters.quantityMin),
    quantityMax: numberFilter(filters.quantityMax),
    unit: textOrNull(filters.unit) ?? undefined,
    state: textOrNull(filters.state)?.toUpperCase() ?? undefined,
    region: textOrNull(filters.region) ?? undefined,
    modality: textOrNull(filters.modality) ?? undefined,
    brand: textOrNull(filters.brand) ?? undefined,
    srp: booleanFilter(filters.srp),
    meEpp: booleanFilter(filters.meEpp),
    sustainable: booleanFilter(filters.sustainable),
    adjudicationStartDate: date(filters.adjudicationStartDate),
    adjudicationEndDate: date(filters.adjudicationEndDate),
    homologationStartDate: date(filters.homologationStartDate),
    homologationEndDate: date(filters.homologationEndDate),
    rawDataText: textOrNull(filters.rawDataText) ?? undefined,
  };
}

function rawValueByKeys(rawData: PriceApiRow | null | undefined, keys: string[]) {
  if (!rawData || typeof rawData !== 'object') return undefined;
  const normalizedKeys = new Set(keys.map((key) => normalizeText(key).replace(/\s/g, '')));
  const stack: unknown[] = [rawData];
  while (stack.length > 0) {
    const current = stack.shift();
    if (!current || typeof current !== 'object') continue;
    for (const [key, value] of Object.entries(current as Record<string, unknown>)) {
      const normalizedKey = normalizeText(key).replace(/\s/g, '');
      if (normalizedKeys.has(normalizedKey)) return value;
      if (value && typeof value === 'object') stack.push(value);
    }
  }
  return undefined;
}

function stringFromRaw(rawData: PriceApiRow | null | undefined, keys: string[]) {
  const value = rawValueByKeys(rawData, keys);
  if (value === null || value === undefined) return '';
  return String(value);
}

function dateFromRaw(rawData: PriceApiRow | null | undefined, keys: string[]) {
  const value = stringFromRaw(rawData, keys).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
}

function booleanFromRaw(rawData: PriceApiRow | null | undefined, keys: string[], positiveHints: string[], negativeHints: string[] = []) {
  const value = rawValueByKeys(rawData, keys);
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1 ? true : value === 0 ? false : null;
  const normalized = normalizeText(value);
  if (['s', 'sim', 'true', '1'].includes(normalized)) return true;
  if (['n', 'nao', 'false', '0'].includes(normalized)) return false;
  if (positiveHints.some((hint) => normalized.includes(hint))) return true;
  if (negativeHints.some((hint) => normalized.includes(hint))) return false;
  return null;
}

function parseCandidatePurchaseInfo(candidate: Pick<RankedCandidate, 'purchaseId' | 'rawData'>) {
  const digits = normalizeDigits(candidate.purchaseId);
  const rawNumber = stringFromRaw(candidate.rawData, ['numeroCompra', 'numero_compra', 'numeroPregao', 'numero_pregao', 'compra']);
  const rawYear = stringFromRaw(candidate.rawData, ['anoCompra', 'ano_compra', 'ano']);
  const rawModality = stringFromRaw(candidate.rawData, ['modalidadeCompra', 'modalidade', 'modalidadeNome', 'nomeModalidadeCompra', 'codigoModalidadeCompra']);
  let uasg = normalizeUasg(stringFromRaw(candidate.rawData, ['codigoUasg', 'uasg', 'codigo_uasg']));
  let modalityCode = normalizeDigits(rawModality);
  let number = normalizeDigits(rawNumber);
  let year = normalizeDigits(rawYear).slice(0, 4);
  if (!uasg && digits.length >= 6) uasg = digits.slice(0, 6);
  if (!modalityCode && digits.length >= 8) modalityCode = digits.slice(6, 8);
  if (!number && digits.length >= 13) number = digits.slice(8, 13).replace(/^0+/, '') || digits.slice(8, 13);
  if (!year && digits.length >= 17) year = digits.slice(13, 17);
  if (!year && digits.length >= 15) year = digits.slice(11, 15);
  const modalityLabel = rawModality || (() => {
    const code = modalityCode.replace(/^0+/, '');
    if (code === '5') return 'Pregão';
    if (code === '6') return 'Dispensa';
    if (code === '7') return 'Inexigibilidade';
    return modalityCode;
  })();
  return { uasg, number, year, modalityCode, modalityLabel };
}

function candidateBooleanFlag(candidate: RankedCandidate, flag: 'srp' | 'meEpp' | 'sustainable') {
  if (flag === 'srp') {
    return booleanFromRaw(candidate.rawData, ['compraSrp', 'srp', 'sistemaRegistroPrecos', 'registroPreco', 'registroPrecos', 'indicadorSrp'], ['srp', 'registro de preco', 'registro de precos']);
  }
  if (flag === 'meEpp') {
    return booleanFromRaw(candidate.rawData, ['porteFornecedor', 'tipoFornecedor', 'fornecedorPorte', 'indicadorMeEpp', 'microEmpresa', 'microempresa', 'epp'], ['me/epp', 'microempresa', 'empresa de pequeno porte', 'pequeno porte', 'me epp'], ['demais', 'nao']);
  }
  return booleanFromRaw(candidate.rawData, ['itemSustentavel', 'sustentavel', 'criterioSustentabilidade', 'possuiCriterioSustentabilidade'], ['sustentavel', 'sustentabilidade']);
}

function matchesDateRange(value: string | null | undefined, start?: string, end?: string) {
  const normalized = value?.slice(0, 10) || '';
  if (!normalized) return !start && !end;
  if (start && normalized < start) return false;
  if (end && normalized > end) return false;
  return true;
}

function matchesBooleanFilter(value: boolean | null, filter?: PriceResearchBooleanFilter) {
  if (!filter) return true;
  if (value === null) return false;
  return filter === 'yes' ? value === true : value === false;
}

function candidateMatchesFilters(candidate: RankedCandidate, filters: SearchFilters) {
  if (!hasFilters(filters)) return true;
  const purchaseInfo = parseCandidatePurchaseInfo(candidate);
  const rawText = normalizeText(JSON.stringify(candidate.rawData ?? {}));
  const candidateText = normalizeText([
    candidate.description,
    candidate.detailedDescription,
    candidate.agencyName,
    candidate.supplierName,
    candidate.brand,
    candidate.purchaseId,
    candidate.purchaseItemId,
    rawText,
  ].join(' '));
  if (filters.description && !candidateText.includes(normalizeText(filters.description))) return false;
  if (filters.catalogCode) {
    const rawCatalogCode = stringFromRaw(candidate.rawData, ['codigoItemCatalogo', 'codigoCatalogo', 'codigoItem', 'catmat', 'catser']);
    if (!normalizeDigits(rawCatalogCode).includes(normalizeDigits(filters.catalogCode))) return false;
  }
  if (!matchesDateRange(candidate.resultDate || candidate.purchaseDate, filters.startDate, filters.endDate)) return false;
  if (filters.purchaseNumber) {
    const wanted = normalizeDigits(filters.purchaseNumber);
    const haystack = normalizeDigits([purchaseInfo.number, purchaseInfo.year, candidate.purchaseId].join(' '));
    if (!haystack.includes(wanted)) return false;
  }
  if (filters.uasg && normalizeUasg(candidate.agencyCode ?? purchaseInfo.uasg) !== normalizeUasg(filters.uasg)) return false;
  if (filters.agencyName && !normalizeText(candidate.agencyName).includes(normalizeText(filters.agencyName))) return false;
  if (filters.supplierDocument && !normalizeDigits(candidate.supplierDocument).includes(normalizeDigits(filters.supplierDocument))) return false;
  if (Number.isFinite(filters.quantityMin ?? NaN) && (candidate.quantity ?? 0) < Number(filters.quantityMin)) return false;
  if (Number.isFinite(filters.quantityMax ?? NaN) && (candidate.quantity ?? 0) > Number(filters.quantityMax)) return false;
  if (filters.unit && !normalizeMeasure(candidate.originalUnitLabel).includes(normalizeMeasure(filters.unit))) return false;
  if (filters.state && String(candidate.state ?? '').toUpperCase() !== filters.state) return false;
  if (filters.region && REGION_BY_UF[String(candidate.state ?? '').toUpperCase()] !== filters.region) return false;
  if (filters.modality) {
    const modalityText = normalizeText([purchaseInfo.modalityCode, purchaseInfo.modalityLabel].join(' '));
    if (!modalityText.includes(normalizeText(filters.modality))) return false;
  }
  if (filters.brand && !normalizeText(candidate.brand).includes(normalizeText(filters.brand))) return false;
  if (!matchesBooleanFilter(candidateBooleanFlag(candidate, 'srp'), filters.srp)) return false;
  if (!matchesBooleanFilter(candidateBooleanFlag(candidate, 'meEpp'), filters.meEpp)) return false;
  if (!matchesBooleanFilter(candidateBooleanFlag(candidate, 'sustainable'), filters.sustainable)) return false;
  if (!matchesDateRange(dateFromRaw(candidate.rawData, ['dataAdjudicacao', 'data_adjudicacao', 'adjudicacao']), filters.adjudicationStartDate, filters.adjudicationEndDate)) return false;
  if (!matchesDateRange(dateFromRaw(candidate.rawData, ['dataHomologacao', 'data_homologacao', 'homologacao']), filters.homologationStartDate, filters.homologationEndDate)) return false;
  if (filters.rawDataText && !rawText.includes(normalizeText(filters.rawDataText))) return false;
  return true;
}

function textSimilarity(left: unknown, right: unknown) {
  const leftTokens = tokenize(left);
  const rightTokens = tokenize(right);
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;
  let intersection = 0;
  leftTokens.forEach((token) => {
    if (rightTokens.has(token)) intersection += 1;
  });
  return intersection / new Set([...leftTokens, ...rightTokens]).size;
}

function buildPriceApiUrl(item: SearchItem, pageSize = 100, filters: SearchFilters = {}, pdm?: { code: string; page: number }) {
  const endpoint = item.catalogType === 'service'
    ? '/modulo-pesquisa-preco/3_consultarServico'
    : '/modulo-pesquisa-preco/1_consultarMaterial';
  const end = new Date();
  const start = new Date(end);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  start.setUTCDate(start.getUTCDate() + 1);

  const params = new URLSearchParams({
    pagina: String(pdm?.page ?? 1),
    tamanhoPagina: String(Math.max(10, Math.min(500, pageSize))),
    ...(item.catalogType === 'service'
      ? { codigoItemCatalogo: item.catalogCode }
      : pdm
        ? { tipo: 'codigoPdm', codigo: pdm.code }
        : { tipo: 'codigoItemCatalogo', codigo: item.catalogCode }),
    dataCompraInicio: filters.startDate || start.toISOString().slice(0, 10),
    dataCompraFim: filters.endDate || end.toISOString().slice(0, 10),
  });
  return `${COMPRAS_API_BASE}${endpoint}?${params.toString()}`;
}

async function fetchJson(url: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`API Compras.gov ${response.status}: ${text.slice(0, 300)}`);
    return JSON.parse(text) as { resultado?: PriceApiRow[]; totalPaginas?: number };
  } finally {
    clearTimeout(timer);
  }
}

function parsePurchaseId(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length < 17) return null;
  return {
    uasg: digits.slice(0, 6),
    modality: digits.slice(6, 8),
    number: digits.slice(8, 13),
    year: digits.slice(13, 17),
  };
}

function mapLocalRowToCandidate(item: SearchItem, row: PriceApiRow): RankedCandidate | null {
  const originalUnitPrice = numberOrNull(row.valor_unitario);
  if (!originalUnitPrice || originalUnitPrice <= 0) return null;

  const numeroControlePncp = textOrNull(row.numero_controle_pncp) ?? '';
  const numeroItem = numberOrNull(row.numero_item);
  const purchaseItemId = textOrNull(row.source_id) ?? `${numeroControlePncp}:${numeroItem ?? 0}`;
  const rawBlob = row.raw_data && typeof row.raw_data === 'object' ? (row.raw_data as PriceApiRow) : {};

  const unidadeMedida = textOrNull(row.unidade_medida) ?? '';
  const syntheticPriceRow: PriceApiRow = {
    ...rawBlob,
    precoUnitario: originalUnitPrice,
    siglaUnidadeMedida: unidadeMedida,
    siglaUnidadeFornecimento: textOrNull(rawBlob.siglaUnidadeFornecimento) ?? unidadeMedida,
    capacidadeUnidadeFornecimento: numberOrNull(rawBlob.capacidadeUnidadeFornecimento) ?? 1,
    codigoItemCatalogo: textOrNull(row.codigo_item_catalogo),
    codigoPdm: textOrNull(row.codigo_pdm),
    nomePdm: textOrNull(row.nome_pdm),
    modalidadeNome: textOrNull(row.modalidade_nome),
    anoCompra: numberOrNull(row.ano_compra),
    numeroCompra: textOrNull(row.numero_compra),
    codigoUasg: textOrNull(row.uasg_codigo),
  };

  const comparison = comparablePrice(item, syntheticPriceRow);
  const description = textOrNull(row.descricao_item) ?? item.description;
  const detailedDescription = textOrNull(row.descricao_detalhada);
  const similarity = textSimilarity(
    item.description,
    `${description} ${detailedDescription ?? ''} ${textOrNull(row.nome_pdm) ?? ''}`,
  );
  const exactCatalogBonus =
    item.catalogCode && textOrNull(row.codigo_item_catalogo) === item.catalogCode ? 20 : 0;

  const resultDate = textOrNull(row.data_resultado)?.slice(0, 10) ?? null;
  const purchaseDate = textOrNull(row.data_publicacao_pncp)?.slice(0, 10) ?? null;
  const dateValue = resultDate ?? purchaseDate;
  const ageDays = dateValue
    ? Math.max(0, (Date.now() - new Date(`${dateValue}T12:00:00Z`).getTime()) / 86400000)
    : 365;
  const recencyScore = Math.max(0, 8 - (ageDays / 45));
  const quantity = numberOrNull(row.quantidade);
  const quantityRatio = quantity && item.quantity > 0
    ? Math.min(quantity, item.quantity) / Math.max(quantity, item.quantity)
    : 0;
  const heuristicScore = Math.round(Math.min(
    100,
    exactCatalogBonus + (similarity * 45) + (comparison.compatible ? 25 : 0) + (quantityRatio * 5) + recencyScore,
  ));

  const uf = textOrNull(row.orgao_uf);
  const linkPncp = textOrNull(row.link_pncp) ?? '';
  const reasonParts: string[] = [];
  if (exactCatalogBonus > 0) reasonParts.push('CATMAT/CATSER exato');
  else if (textOrNull(row.nome_pdm)) reasonParts.push(`PDM ${textOrNull(row.nome_pdm)}`);
  reasonParts.push(comparison.compatible ? 'unidade compatível' : 'revisar unidade de fornecimento');

  return {
    id: `local:${purchaseItemId}`,
    sourceType: 'compras_gov_precos',
    sourceLabel: uf ? `Base Local (PNCP · ${uf})` : 'Base Local (PNCP)',
    sourceUrl: linkPncp,
    pncpSearchUrl: linkPncp,
    purchaseId: numeroControlePncp || textOrNull(row.numero_compra) || '',
    purchaseItemId: numeroItem !== null ? String(numeroItem) : purchaseItemId,
    purchaseDate,
    resultDate,
    supplierDocument: textOrNull(row.fornecedor_cnpj),
    supplierName: textOrNull(row.fornecedor_nome),
    agencyCode: textOrNull(row.uasg_codigo),
    agencyName: textOrNull(row.orgao_nome),
    state: uf,
    municipality: textOrNull(row.orgao_municipio),
    description,
    detailedDescription,
    brand: textOrNull(row.marca),
    quantity,
    originalUnitPrice,
    comparableUnitPrice: Number(comparison.price.toFixed(8)),
    originalUnitLabel: unidadeMedida || 'Unidade não informada',
    unitCompatible: comparison.compatible,
    aiScore: heuristicScore,
    aiReason: reasonParts.join(' · '),
    selected: comparison.compatible,
    exclusionReason: comparison.compatible ? '' : 'Unidade de fornecimento não convertida automaticamente.',
    rawData: syntheticPriceRow,
  };
}

function mapCandidate(item: SearchItem, row: PriceApiRow, sourceUrl: string): RankedCandidate | null {
  const originalUnitPrice = numberOrNull(row.precoUnitario);
  if (!originalUnitPrice || originalUnitPrice <= 0) return null;

  const purchaseId = String(row.idCompra ?? '');
  const purchaseItemId = String(row.idCompraItem ?? row.idItemCompra ?? '');
  if (!purchaseItemId) return null;
  const parsedPurchase = parsePurchaseId(purchaseId);
  if (parsedPurchase) {
    const dateValue = textOrNull(row.dataResultado) ?? textOrNull(row.dataCompra);
    if (dateValue && dateValue.length >= 4) {
      const parsedYear = dateValue.slice(0, 4);
      if (/^\d{4}$/.test(parsedYear)) {
        parsedPurchase.year = parsedYear;
      }
    }
  }
  const comparison = comparablePrice(item, row);
  const description = textOrNull(row.descricaoItem) ?? textOrNull(row.descricaoDetalhadaItem) ?? item.description;
  const detailedDescription = textOrNull(row.descricaoDetalhadaItem);
  const similarity = textSimilarity(
    item.description,
    `${description} ${detailedDescription ?? ''} ${textOrNull(row.objetoCompra) ?? ''}`,
  );
  const dateValue = textOrNull(row.dataResultado) ?? textOrNull(row.dataCompra);
  const ageDays = dateValue
    ? Math.max(0, (Date.now() - new Date(`${dateValue}T12:00:00Z`).getTime()) / 86400000)
    : 365;
  const recencyScore = Math.max(0, 10 - (ageDays / 36.5));
  const quantity = numberOrNull(row.quantidade);
  const quantityRatio = quantity && item.quantity > 0
    ? Math.min(quantity, item.quantity) / Math.max(quantity, item.quantity)
    : 0;
  const heuristicScore = Math.round(Math.min(
    100,
    (similarity * 55) + (comparison.compatible ? 25 : 0) + (quantityRatio * 10) + recencyScore,
  ));

  const originalUnitLabel = [
    textOrNull(row.siglaUnidadeFornecimento) ?? textOrNull(row.nomeUnidadeFornecimento),
    numberOrNull(row.capacidadeUnidadeFornecimento) || null,
    textOrNull(row.siglaUnidadeMedida) ?? textOrNull(row.nomeUnidadeMedida),
  ].filter((value) => value !== null && value !== '').join(' ');

  return {
    id: `comprasgov:${purchaseItemId}`,
    sourceType: 'compras_gov_precos',
    sourceLabel: 'Compras.gov.br - Pesquisa de Preços',
    sourceUrl,
    pncpSearchUrl: (() => {
      const pncpMatch = purchaseId.match(/^(\d{14})-\d+-(\d+)\/(\d{4})/);
      if (pncpMatch) {
        const cnpj = pncpMatch[1];
        const num = parseInt(pncpMatch[2], 10);
        const year = pncpMatch[3];
        return `https://pncp.gov.br/app/editais/${cnpj}/${year}/${num}`;
      }
      return `https://pncp.gov.br/app/editais?q=${encodeURIComponent(
        parsedPurchase
          ? `${parsedPurchase.uasg} ${parseInt(parsedPurchase.number, 10)}/${parsedPurchase.year}`
          : purchaseId,
      )}`;
    })(),
    purchaseId,
    purchaseItemId,
    purchaseDate: textOrNull(row.dataCompra),
    resultDate: textOrNull(row.dataResultado),
    supplierDocument: textOrNull(row.niFornecedor),
    supplierName: textOrNull(row.nomeFornecedor),
    agencyCode: textOrNull(row.codigoUasg) ?? parsedPurchase?.uasg ?? null,
    agencyName: textOrNull(row.nomeUasg) ?? textOrNull(row.nomeOrgao),
    state: textOrNull(row.estado),
    municipality: textOrNull(row.municipio),
    description,
    detailedDescription,
    brand: textOrNull(row.marca),
    quantity,
    originalUnitPrice,
    comparableUnitPrice: Number(comparison.price.toFixed(8)),
    originalUnitLabel: originalUnitLabel || 'Unidade não informada',
    unitCompatible: comparison.compatible,
    aiScore: heuristicScore,
    aiReason: comparison.compatible
      ? 'Descrição e unidade compatíveis.'
      : 'A descrição é relacionada, mas a equivalência de unidade precisa de revisão.',
    selected: comparison.compatible,
    exclusionReason: comparison.compatible ? '' : 'Unidade de fornecimento não convertida automaticamente.',
    rawData: row,
    matchType: 'exact',
  };
}

/** Resposta JSON do Gemini, ou null quando não há chave, cota ou resposta a tempo. */
async function askGemini(prompt: string): Promise<string | null> {
  let apiKey: string | null;
  try {
    apiKey = contextGeminiKey(Deno.env.get('GEMINI_API_KEY')
      ?? Deno.env.get('GOOGLE_GENERATIVE_AI_API_KEY')
      ?? Deno.env.get('GOOGLE_API_KEY'));
  } catch {
    return null;
  }
  if (!apiKey) return null;

  const model = Deno.env.get('GEMINI_PRICE_RESEARCH_MODEL') ?? 'gemini-3.8-flash';
  const signal = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
  for (const m of new Set([model, 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'])) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0, responseMimeType: 'application/json' },
          }),
          signal,
        },
      );
      if (!response.ok) {
        console.warn(`[pesquisar-precos] Gemini ${m} respondeu ${response.status}`);
        continue;
      }
      const payload = await response.json() as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('');
      if (text) return text;
    } catch {
      if (signal.aborted) return null;
    }
  }
  return null;
}

function finalizeCandidates(candidates: RankedCandidate[], limit: number) {
  return candidates
    .sort((left, right) => {
      if (left.unitCompatible !== right.unitCompatible) return left.unitCompatible ? -1 : 1;
      if (right.aiScore !== left.aiScore) return right.aiScore - left.aiScore;
      return new Date(right.resultDate ?? right.purchaseDate ?? 0).getTime()
        - new Date(left.resultDate ?? left.purchaseDate ?? 0).getTime();
    })
    .slice(0, limit)
    .map((candidate) => ({
      ...candidate,
      selected: candidate.unitCompatible,
      exclusionReason: candidate.unitCompatible
        ? ''
        : 'Unidade de fornecimento não convertida automaticamente.',
    }));
}

async function searchOneLocal(
  client: SupabaseClient,
  item: SearchItem,
  limit: number,
  filters: SearchFilters = {},
) {
  const hasCode = /^\d{4,9}$/.test(item.catalogCode);
  const desc = item.description.trim();
  if (!hasCode && desc.length < 2) {
    return { localId: item.localId, candidates: [], error: 'Informe a descrição do item ou um código CATMAT/CATSER.' };
  }

  const catalogTypeDb = item.catalogType === 'service' ? 'servico' : 'material';
  const fetchLimit = Math.max(limit, DEFAULT_LIMIT);

  let rows: PriceApiRow[] = [];
  const primary = await client.rpc('search_preco_referencia_local', {
    query_text: desc,
    filter_catalog_type: catalogTypeDb,
    filter_catalog_code: hasCode ? item.catalogCode : null,
    filter_pdm_code: null,
    filter_uf: filters.state || null,
    match_count: fetchLimit,
    max_lookback_days: 365,
  });
  if (primary.error) throw new Error(`Falha na consulta à base local: ${primary.error.message}`);
  rows = Array.isArray(primary.data) ? (primary.data as PriceApiRow[]) : [];

  // Se o código CATMAT/CATSER exato não teve compras na janela atual da base local, amplia pela descrição no banco local
  if (rows.length === 0 && hasCode && desc.length >= 2) {
    const fallback = await client.rpc('search_preco_referencia_local', {
      query_text: desc,
      filter_catalog_type: catalogTypeDb,
      filter_catalog_code: null,
      filter_pdm_code: null,
      filter_uf: filters.state || null,
      match_count: fetchLimit,
      max_lookback_days: 365,
    });
    if (!fallback.error && Array.isArray(fallback.data)) {
      rows = fallback.data as PriceApiRow[];
    }
  }

  const unique = new Map<string, RankedCandidate>();
  for (const row of rows) {
    const candidate = mapLocalRowToCandidate(item, row);
    if (candidate && candidateMatchesFilters(candidate, filters) && !unique.has(candidate.id)) {
      unique.set(candidate.id, candidate);
    }
  }

  const selected = finalizeCandidates(Array.from(unique.values()), limit);
  return {
    localId: item.localId,
    candidates: selected,
    error: selected.length === 0
      ? 'Nenhum preço homologado encontrado na base local (RN) para este item. Você pode alternar para "Compras.gov.br (ao vivo)" para complementar.'
      : undefined,
  };
}

/** Preços de materiais do mesmo PDM que servem de referência, para itens com poucos preços no CATMAT exato. */
async function searchSimilar(requested: SearchItem, filters: SearchFilters) {
  const catalog = await fetchJson(
    `${COMPRAS_API_BASE}/modulo-material/4_consultarItemMaterial?pagina=1&tamanhoPagina=10&codigoItem=${requested.catalogCode}`,
  );
  const material = catalog.resultado?.[0];
  const pdmCode = textOrNull(material?.codigoPdm);
  const description = textOrNull(material?.descricaoItem);
  if (!pdmCode || !description) return null;

  const sourceUrl = buildPriceApiUrl(requested, 500, filters, { code: pdmCode, page: 1 });
  const first = await fetchJson(sourceUrl);
  const pages = Math.min(MAX_PDM_PAGES, first.totalPaginas ?? 1);
  const others = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
    fetchJson(buildPriceApiUrl(requested, 500, filters, { code: pdmCode, page: index + 2 })).catch(() => ({ resultado: [] })),
  ));
  const allRows = [first, ...others].flatMap((page) => page.resultado ?? []);
  const item = withPackage(requested, packageOptions(requested, allRows));
  const rows = allRows
    // Só vai para a comparação o que já pode virar preço: unidade conversível e dentro dos filtros.
    .filter((row) => {
      const candidate = mapCandidate(item, row, sourceUrl);
      return candidate?.unitCompatible && candidateMatchesFilters(candidate, { ...filters, catalogCode: undefined });
    });

  const dateOf = (candidate: RankedCandidate) => candidate.resultDate ?? candidate.purchaseDate ?? '';
  const materials = shortlistMaterials(description, requested.catalogCode, rows).map((similar) => ({
    catalogCode: similar.catalogCode,
    description: similar.description,
    score: similar.score,
    differences: similar.differences,
    candidates: similar.rows
      .map((row) => mapCandidate(item, row, sourceUrl))
      .filter((candidate): candidate is RankedCandidate => candidate !== null)
      .sort((left, right) => dateOf(right).localeCompare(dateOf(left)))
      .slice(0, MAX_PRICES_PER_MATERIAL)
      .map((candidate) => ({ ...candidate, matchType: undefined, selected: false })),
  }));
  return materials.length > 0 ? { target: description, materials } : null;
}

type SimilarSearch = NonNullable<Awaited<ReturnType<typeof searchSimilar>>>;

/** O mesmo CATSER reúne serviços diferentes: as compras voltam para avaliação, nenhuma já marcada. */
async function searchServiceLive(requested: SearchItem, filters: SearchFilters) {
  const sourceUrl = buildPriceApiUrl(requested, 500, filters);
  const allRows = (await fetchJson(sourceUrl)).resultado ?? [];
  const options = serviceUnitOptions(allRows);
  const unit = chooseServiceUnit(requested, allRows, options);
  const item = { ...requested, unit, targetCapacity: 1, targetMeasureUnit: unit };
  const rows = allRows.filter((row) => {
    if (serviceUnit(row) !== unit) return false;
    const candidate = mapCandidate(item, row, sourceUrl);
    return candidate !== null && candidateMatchesFilters(candidate, filters);
  });
  const materials = shortlistServices(item, rows).flatMap(({ id, description, label, score, row }) => {
    const candidate = mapCandidate(item, row, sourceUrl);
    return candidate ? [{
      catalogCode: id,
      description,
      score,
      differences: [],
      candidates: [{ ...candidate, description: label, unitCompatible: true, matchType: undefined, selected: false }],
    }] : [];
  });
  return {
    localId: requested.localId,
    candidates: [],
    similar: materials.length > 0
      ? { kind: 'service' as const, target: `${requested.description} | Quantidade: ${requested.quantity} ${unit}`.trim(), materials }
      : undefined,
    packaging: options.length > 0 ? { unit, capacity: 1, measureUnit: unit, options: options.slice(0, 5) } : undefined,
    error: materials.length === 0
      ? hasFilters(filters)
        ? 'Nenhum preço deste CATSER atende aos filtros.'
        : 'Nenhum preço homologado nos últimos 12 meses para este CATSER.'
      : undefined,
  };
}

async function searchOneLive(requested: SearchItem, limit: number, filters: SearchFilters = {}) {
  if (!/^\d{4,9}$/.test(requested.catalogCode)) {
    return { localId: requested.localId, candidates: [], error: 'Código CATMAT/CATSER inválido para consulta ao vivo no Compras.gov.br.' };
  }

  if (requested.catalogType === 'service') return searchServiceLive(requested, filters);

  const sourceUrl = buildPriceApiUrl(requested, Math.max(limit, DEFAULT_LIMIT), filters);
  const response = await fetchJson(sourceUrl);
  const packages = packageOptions(requested, response.resultado ?? []);
  const item = withPackage(requested, packages);
  const unique = new Map<string, RankedCandidate>();
  for (const row of response.resultado ?? []) {
    const candidate = mapCandidate(item, row, sourceUrl);
    if (candidate && candidateMatchesFilters(candidate, filters) && !unique.has(candidate.id)) unique.set(candidate.id, candidate);
  }
  const exact = finalizeCandidates(Array.from(unique.values()), limit);

  const usable = exact.filter((candidate) => candidate.unitCompatible).length;
  let similar: SimilarSearch | null = null;
  if (usable < MIN_EXACT_PRICES) {
    try {
      similar = await searchSimilar(item, filters);
    } catch (error) {
      console.warn('[pesquisar-precos] busca por PDM falhou:', error instanceof Error ? error.message : String(error));
    }
  }

  return {
    localId: item.localId,
    candidates: exact,
    similar: similar ?? undefined,
    packaging: packages.length > 0
      ? { capacity: item.targetCapacity, measureUnit: item.targetMeasureUnit, options: packages.slice(0, 5) }
      : undefined,
    error: exact.length === 0 && !similar
      ? 'Nenhum preço homologado nos últimos 12 meses para este CATMAT nem para materiais parecidos.'
      : undefined,
  };
}

async function resolvePncpSearchUrls(client: SupabaseClient, candidates: RankedCandidate[]) {
  const purchasesToResolve: Array<{
    candidate: RankedCandidate;
    uasg: string;
    num: string;
    year: string;
    numInt: number;
  }> = [];

  const uasgsSet = new Set<string>();

  for (const c of candidates) {
    // Pula candidatos que já têm link direto /app/editais/{cnpj}/{ano}/{seq} (ex: Base Local)
    if (c.pncpSearchUrl && /\/app\/editais\/\d{14}\/\d{4}\/\d+/.test(c.pncpSearchUrl)) continue;
    if (c.sourceType === 'compras_gov_precos' && c.purchaseId && c.agencyCode) {
      const digits = c.purchaseId.replace(/\D/g, '');
      const uasg = c.agencyCode;
      let number = '';
      let year = '';
      const dateVal = c.resultDate || c.purchaseDate;
      if (dateVal && dateVal.length >= 4) {
        const parsedYear = dateVal.slice(0, 4);
        if (/^\d{4}$/.test(parsedYear)) year = parsedYear;
      }
      if (digits.length === 15) {
        number = digits.slice(6, 11);
        if (!year) year = digits.slice(11, 15);
      } else if (digits.length >= 17) {
        number = digits.slice(8, 13);
        if (!year) year = digits.slice(13, 17);
      }

      if (uasg && number && year) {
        const numInt = parseInt(number, 10);
        purchasesToResolve.push({ candidate: c, uasg, num: number, year, numInt });
        uasgsSet.add(uasg);
      }
    }
  }

  if (purchasesToResolve.length === 0) return;

  const uasgs = Array.from(uasgsSet);
  try {
    const { data: dbRows, error } = await client
      .from('licitacoes_pncp')
      .select('numero_controle_pncp, uasg_codigo, numero_compra, ano_compra')
      .in('uasg_codigo', uasgs);

    const pncpMap = new Map<string, string>();
    if (!error && dbRows) {
      for (const r of dbRows as Array<Record<string, unknown>>) {
        if (r.numero_compra) {
          const cleanNum = String(r.numero_compra).includes('/')
            ? String(r.numero_compra).split('/')[0]
            : String(r.numero_compra);
          const keyFull = `${r.uasg_codigo}_${cleanNum}/${r.ano_compra}`;
          const keyShort = `${r.uasg_codigo}_${parseInt(cleanNum, 10)}/${r.ano_compra}`;
          pncpMap.set(keyFull, String(r.numero_controle_pncp));
          pncpMap.set(keyShort, String(r.numero_controle_pncp));
        }
      }
    }

    for (const p of purchasesToResolve) {
      const keyFull = `${p.uasg}_${p.num}/${p.year}`;
      const keyShort = `${p.uasg}_${p.numInt}/${p.year}`;
      const ctrlNum = pncpMap.get(keyFull) || pncpMap.get(keyShort);
      if (ctrlNum) {
        const match = ctrlNum.match(/^(\d{14})-\d+-(\d+)\/(\d{4})/);
        if (match) {
          p.candidate.pncpSearchUrl = `https://pncp.gov.br/app/editais/${match[1]}/${match[3]}/${parseInt(match[2], 10)}`;
        }
      }
    }
  } catch (err) {
    console.error('Error in resolvePncpSearchUrls:', err);
  }
}

async function validateUser(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) throw new HttpError('Sessão autenticada obrigatória.', 401);
  const client = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(authorization.slice(7));
  if (error || !data.user) throw new HttpError('Sessão inválida ou expirada.', 401);
  return data.user;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', {
      headers: { ...corsHeaders, 'Access-Control-Allow-Methods': 'POST, OPTIONS' },
    });
  }
  if (request.method !== 'POST') return jsonResponse({ error: 'Método não permitido.' }, 405);

  try {
    const user = await validateUser(request);
    const body = await request.json() as SearchRequest;
    if (body.action === 'avaliar-similares' || body.action === 'sugerir-catmat') {
      const suggesting = body.action === 'sugerir-catmat';
      const groups = suggesting
        ? sanitizeReviewGroups(body.groups, MAX_CATALOG_OPTIONS)
        : sanitizeReviewGroups(body.groups);
      if (groups.length === 0) return jsonResponse({ error: 'Envie ao menos um item para avaliar.' }, 400);
      const keyAccess = await resolveGeminiKeyForUser(user.id);
      if (!keyAccess.allowed) {
        return jsonResponse({ reviews: [], suggestions: [], aiSkipped: { code: GEMINI_KEY_REQUIRED_CODE, message: GEMINI_KEY_REQUIRED_MESSAGE } });
      }
      const text = await runWithGeminiKey(keyAccess, () => askGemini(suggesting ? buildCatalogPrompt(groups) : buildReviewPrompt(groups)));
      if (suggesting) return jsonResponse({ suggestions: parseCatalogResponse(text, groups) });
      return jsonResponse({ reviews: parseReviewResponse(text, groups) });
    }
    const items = Array.isArray(body.items) ? body.items.slice(0, MAX_ITEMS) : [];
    if (items.length === 0) return jsonResponse({ error: 'Envie ao menos um item para pesquisa.' }, 400);
    const limit = Math.max(3, Math.min(100, Number(body.limit ?? DEFAULT_LIMIT)));
    const filters = normalizeFilters(body.filters);
    const sourceMode: SearchSourceMode = body.sourceMode === 'live' ? 'live' : 'local';

    const serviceClient = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const runSearch = async () => {
      const collected = [];
      for (let index = 0; index < items.length; index += 3) {
        collected.push(...await Promise.all(
          items.slice(index, index + 3).map((item) =>
            (sourceMode === 'local'
              ? searchOneLocal(serviceClient, item, limit, filters)
              : searchOneLive(item, limit, filters)
            ).catch((error) => ({
              localId: item.localId,
              candidates: [],
              error: error instanceof Error ? error.message : String(error),
            })),
          ),
        ));
      }
      return collected;
    };

    const results = await runSearch();

    const allCandidates = results.flatMap((r) => [
      ...(r.candidates || []),
      ...((r as { similar?: SimilarSearch }).similar?.materials ?? []).flatMap((material) => material.candidates),
    ]);
    if (allCandidates.length > 0 && sourceMode === 'live') {
      await resolvePncpSearchUrls(serviceClient, allCandidates);
    }

    return jsonResponse({ results, sourceMode });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    return jsonResponse({ error: error instanceof Error ? error.message : String(error) }, status);
  }
});
