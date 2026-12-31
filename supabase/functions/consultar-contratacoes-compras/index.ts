import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

import {
  MODALIDADE_DISPENSA,
  MODALIDADE_INEXIGIBILIDADE,
  buildDossieFornecedor,
  calcularFracionamentoArt75,
  mapContratacao14133,
  mapItemContratacao14133,
  mapResultadoContratacao14133,
  mergeContratacoes14133,
  normalizeDocumentNumber,
  splitIsoDateWindows,
  type Contratacao14133,
  type ContratacaoRaw,
  type ItemContratacao14133,
  type ResultadoContratacao14133,
} from '../../../src/lib/contratacoes14133.ts';

const COMPRAS_API_BASE = 'https://dadosabertos.compras.gov.br';
const PNCP_CONSULTA_URL = 'https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao';
const PNCP_API_BASE = 'https://pncp.gov.br/api/pncp/v1/orgaos';
const IFRN_CNPJ = '10877412000168';
const FETCH_TIMEOUT_MS = 25_000;
const PNCP_SPACING_MS = 900;
const CACHE_TTL_MS = 5 * 60_000;
const DEFAULT_SYNC_MODALIDADES = [8, 9, 4, 12, 6];

function getServiceSupabase(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    throw new Error('SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente no ambiente da Edge Function.');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

async function upsertInChunks(
  supabase: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  chunkSize = 400,
) {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict: 'key' });
    if (error) {
      throw new Error(`Erro ao gravar em ${table}: ${error.message}`);
    }
  }
}

function inferAnoFromRecord(numeroControlePncp: string | null, isoDate: string | null, fallbackAno: number): number {
  const match = numeroControlePncp?.match(/\/(\d{4})$/);
  if (match) return Number(match[1]);
  const dateYear = isoDate ? Number(isoDate.slice(0, 4)) : NaN;
  if (Number.isInteger(dateYear) && dateYear >= 2021 && dateYear <= 2100) return dateYear;
  return fallbackAno;
}

function toContratacaoDbRow(c: Contratacao14133, fallbackAno: number, nowIso: string): Record<string, unknown> {
  return {
    key: c.key,
    orgao_cnpj: c.orgaoCnpj ?? IFRN_CNPJ,
    ano_compra: c.anoCompra ?? inferAnoFromRecord(c.numeroControlePncp, c.dataPublicacaoPncp, fallbackAno),
    uasg_codigo: c.uasgCodigo,
    modalidade_id: c.modalidadeId,
    numero_controle_pncp: c.numeroControlePncp,
    id_compra: c.idCompra,
    enquadramento_art75: c.enquadramentoArt75,
    data_publicacao_pncp: c.dataPublicacaoPncp,
    valor_total_estimado: c.valorTotalEstimado,
    valor_total_homologado: c.valorTotalHomologado,
    payload: c,
    updated_at: nowIso,
  };
}

function toItemDbRow(item: ItemContratacao14133, fallbackAno: number, nowIso: string): Record<string, unknown> {
  return {
    key: item.key,
    orgao_cnpj: item.orgaoCnpj ?? IFRN_CNPJ,
    ano_compra: inferAnoFromRecord(item.numeroControlePncp, item.dataInclusaoPncp, fallbackAno),
    uasg_codigo: item.uasgCodigo,
    id_compra: item.idCompra,
    numero_controle_pncp: item.numeroControlePncp,
    numero_item: item.numeroItem,
    codigo_pdm: item.codigoPdm,
    codigo_classe: item.codigoClasse,
    payload: item,
    updated_at: nowIso,
  };
}

function toResultadoDbRow(res: ResultadoContratacao14133, fallbackAno: number, nowIso: string): Record<string, unknown> {
  return {
    key: res.key,
    orgao_cnpj: res.orgaoCnpj ?? IFRN_CNPJ,
    ano_compra: inferAnoFromRecord(res.numeroControlePncp, res.dataResultado, fallbackAno),
    uasg_codigo: res.uasgCodigo,
    id_compra: res.idCompra,
    numero_controle_pncp: res.numeroControlePncp,
    ni_fornecedor: res.niFornecedor ? normalizeDocumentNumber(res.niFornecedor) : null,
    payload: res,
    updated_at: nowIso,
  };
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type ProxyRequest = {
  action?: 'listar' | 'fracionamento' | 'itens-compra' | 'dossie-fornecedor' | 'sync';
  source?: string;
  sincronizarItens?: boolean;
  ano?: number;
  dataInicial?: string;
  dataFinal?: string;
  codigoModalidade?: number;
  modalidades?: number[];
  unidadeOrgaoCodigoUnidade?: string;
  orgaoEntidadeCnpj?: string;
  escopo?: 'campus' | 'ifrn' | 'brasil';
  objetoCompra?: string;
  amparoLegalCodigoPncp?: number;
  orgaoCnpj?: string;
  anoCompra?: number;
  sequencialCompra?: number;
  idCompra?: string;
  numeroControlePncp?: string;
  dataPublicacaoPncp?: string;
  niFornecedor?: string;
};

type ComprasPagedResponse = {
  resultado?: ContratacaoRaw[];
  totalRegistros?: number;
  totalPaginas?: number;
  paginasRestantes?: number;
};

type PncpConsultaResponse = {
  data?: ContratacaoRaw[];
  totalRegistros?: number;
  totalPaginas?: number;
  paginasRestantes?: number;
};

// Cache curto em memoria na instancia da Edge Function para evitar 429 ao trocar de campus/aba
const pncpListCache = new Map<string, { expiresAt: number; rows: Contratacao14133[]; truncated: boolean }>();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function sanitizeErrorText(text: string): string {
  const plain = text
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.slice(0, 180);
}

function errorToMessage(error: unknown): string {
  if (error instanceof Error) return sanitizeErrorText(error.message);
  if (typeof error === 'string') return sanitizeErrorText(error);
  try {
    return sanitizeErrorText(JSON.stringify(error));
  } catch {
    return sanitizeErrorText(String(error));
  }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function toPncpCompactDate(isoDate: string): string {
  return isoDate.slice(0, 10).replace(/-/g, '');
}

function resolveYearRange(ano: number, customStart?: string, customEnd?: string): { dataInicial: string; dataFinal: string } {
  const start = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : `${ano}-01-01`;
  const today = todayIsoDate();
  const defaultEnd = ano === new Date().getUTCFullYear() ? today : `${ano}-12-31`;
  const end = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : defaultEnd;
  return start <= end ? { dataInicial: start, dataFinal: end } : { dataInicial: `${ano}-01-01`, dataFinal: `${ano}-12-31` };
}

async function fetchJsonWithRetry<T>(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS,
  maxRetries = 3,
): Promise<{ status: number; data: T | null }> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'application/json, text/plain, */*',
        },
        signal: controller.signal,
      });
      if (response.status === 204 || response.status === 404) {
        return { status: response.status, data: null };
      }
      if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
        const retryHeader = Number(response.headers.get('retry-after') ?? '0');
        const backoffMs = retryHeader > 0
          ? Math.min(6000, retryHeader * 1000)
          : Math.min(5000, 1100 * (attempt + 1) + Math.floor(Math.random() * 350));
        await sleep(backoffMs);
        continue;
      }
      if (!response.ok) {
        const rawText = await response.text().catch(() => '');
        if (response.status === 429) {
          throw new Error('Limite temporario de requisicoes do portal (HTTP 429). Aguarde alguns segundos e clique em Atualizar.');
        }
        const detail = sanitizeErrorText(rawText);
        throw new Error(`HTTP ${response.status} em ${new URL(url).pathname}${detail ? `: ${detail}` : ''}`);
      }
      const text = await response.text();
      if (!text.trim()) return { status: response.status, data: null };
      return { status: response.status, data: JSON.parse(text) as T };
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        await sleep(900 * (attempt + 1));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(errorToMessage(lastError));
}

function buildComprasUrl(path: string, params: Record<string, string | number | boolean | undefined | null>): string {
  const url = new URL(`${COMPRAS_API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function fetchComprasPaginated(
  path: string,
  params: Record<string, string | number | boolean | undefined | null>,
  maxPages = 3,
): Promise<{ rows: ContratacaoRaw[]; totalRegistros: number; truncated: boolean; status: number }> {
  const firstUrl = buildComprasUrl(path, { ...params, pagina: 1, tamanhoPagina: 500 });
  const firstRes = await fetchJsonWithRetry<ComprasPagedResponse>(firstUrl, 20_000, 1);
  const firstPage = firstRes.data;
  const rows: ContratacaoRaw[] = Array.isArray(firstPage?.resultado) ? [...firstPage.resultado] : [];
  const totalPaginas = Math.max(1, Number(firstPage?.totalPaginas ?? 1));
  const totalRegistros = Number(firstPage?.totalRegistros ?? rows.length);
  const pagesToFetch = Math.min(totalPaginas, maxPages);

  for (let pagina = 2; pagina <= pagesToFetch; pagina++) {
    await sleep(250);
    const nextUrl = buildComprasUrl(path, { ...params, pagina, tamanhoPagina: 500 });
    const nextRes = await fetchJsonWithRetry<ComprasPagedResponse>(nextUrl, 20_000, 1);
    if (Array.isArray(nextRes.data?.resultado)) {
      rows.push(...nextRes.data.resultado);
    }
  }

  return {
    rows,
    totalRegistros,
    truncated: totalPaginas > maxPages,
    status: firstRes.status,
  };
}

/**
 * Consulta a API oficial de Consulta do PNCP (/v1/contratacoes/publicacao).
 * Usa janela de ate 365 dias (1 chamada por ano normal), sequencial com espacamento
 * e cache em memoria de 5 minutos para nao disparar HTTP 429.
 */
async function fetchPncpPublicacaoSingleModalidade(params: {
  cnpj: string;
  uasg?: string;
  modalidadeId: number;
  dataInicial: string;
  dataFinal: string;
  maxPages?: number;
}): Promise<{ rows: Contratacao14133[]; truncated: boolean }> {
  const cacheKey = `${params.cnpj}|${params.uasg ?? 'all'}|${params.modalidadeId}|${params.dataInicial}|${params.dataFinal}`;
  const cached = pncpListCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { rows: cached.rows, truncated: cached.truncated };
  }

  const maxPages = params.maxPages ?? 10;
  // PNCP aceita ate 365 dias em uma unica janela (apenas 1 janela para 2025/2026/2027)
  const windows = splitIsoDateWindows(params.dataInicial, params.dataFinal, 365);
  const allMapped: Contratacao14133[] = [];
  let truncated = false;

  for (let wIdx = 0; wIdx < windows.length; wIdx++) {
    const win = windows[wIdx];
    if (wIdx > 0) await sleep(PNCP_SPACING_MS);

    const buildUrl = (pagina: number) => {
      const search = new URLSearchParams({
        dataInicial: toPncpCompactDate(win.dataInicial),
        dataFinal: toPncpCompactDate(win.dataFinal),
        codigoModalidadeContratacao: String(params.modalidadeId),
        cnpj: params.cnpj,
        pagina: String(pagina),
        tamanhoPagina: '50',
      });
      if (params.uasg && params.uasg.length === 6) {
        search.set('codigoUnidadeAdministrativa', params.uasg);
      }
      return `${PNCP_CONSULTA_URL}?${search.toString()}`;
    };

    const firstRes = await fetchJsonWithRetry<PncpConsultaResponse>(buildUrl(1), 18_000, 1);
    const firstPage = firstRes.data;
    const pageRows = Array.isArray(firstPage?.data) ? firstPage.data : [];
    for (const row of pageRows) allMapped.push(mapContratacao14133(row));

    const totalPaginas = Math.max(1, Number(firstPage?.totalPaginas ?? 1));
    if (totalPaginas > maxPages) truncated = true;
    const pagesToFetch = Math.min(totalPaginas, maxPages);

    for (let pagina = 2; pagina <= pagesToFetch; pagina++) {
      await sleep(PNCP_SPACING_MS);
      const nextRes = await fetchJsonWithRetry<PncpConsultaResponse>(buildUrl(pagina), 18_000, 1);
      if (Array.isArray(nextRes.data?.data)) {
        for (const row of nextRes.data.data) allMapped.push(mapContratacao14133(row));
      }
    }
  }

  pncpListCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    rows: allMapped,
    truncated,
  });

  return { rows: allMapped, truncated };
}

async function runPool<T, R>(items: T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;
  async function next() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, () => next()));
  return results;
}

async function fetchContratacoesPncpPrimary(params: {
  ano: number;
  dataInicial: string;
  dataFinal: string;
  modalidades: number[];
  cnpj: string;
  uasg?: string;
  objetoCompra?: string;
  amparoLegalCodigoPncp?: number;
}): Promise<{ contratacoes: Contratacao14133[]; warnings: string[] }> {
  const warnings: string[] = [];
  const pncpMapped: Contratacao14133[] = [];
  const comprasMapped: Contratacao14133[] = [];

  // 1) Consulta sequencial no PNCP oficial (janela de 365 dias, espacamento anti-429)
  if (params.cnpj) {
    for (let i = 0; i < params.modalidades.length; i++) {
      const modalidade = params.modalidades[i];
      if (i > 0) await sleep(PNCP_SPACING_MS);
      try {
        const res = await fetchPncpPublicacaoSingleModalidade({
          cnpj: params.cnpj,
          uasg: params.uasg,
          modalidadeId: modalidade,
          dataInicial: params.dataInicial,
          dataFinal: params.dataFinal,
          maxPages: 10,
        });
        pncpMapped.push(...res.rows);
        if (res.truncated) {
          warnings.push(`Modalidade ${modalidade}: exibindo as primeiras 10 páginas do PNCP.`);
        }
      } catch (error) {
        warnings.push(`PNCP (modalidade ${modalidade}): ${errorToMessage(error)}`);
      }
    }
  }

  // 2) Fallback no Compras.gov.br apenas se PNCP nao trouxe nada ou falhou
  if (pncpMapped.length === 0) {
    const windows = splitIsoDateWindows(params.dataInicial, params.dataFinal, 180);
    for (const modalidade of params.modalidades) {
      for (const win of windows) {
        try {
          const res = await fetchComprasPaginated(
            '/modulo-contratacoes/1_consultarContratacoes_PNCP_14133',
            {
              codigoModalidade: modalidade,
              dataPublicacaoPncpInicial: win.dataInicial,
              dataPublicacaoPncpFinal: win.dataFinal,
              orgaoEntidadeCnpj: params.cnpj || undefined,
              unidadeOrgaoCodigoUnidade: params.uasg || undefined,
              objetoCompra: params.objetoCompra?.trim() || undefined,
              amparoLegalCodigoPncp: params.amparoLegalCodigoPncp || undefined,
            },
            2,
          );
          for (const row of res.rows) {
            comprasMapped.push(mapContratacao14133(row));
          }
        } catch {
          // mantem aviso principal do PNCP
        }
      }
    }
  }

  const merged = mergeContratacoes14133(pncpMapped, comprasMapped);

  console.log(
    JSON.stringify({
      fn: 'consultar-contratacoes-compras',
      v: 3,
      op: 'listar',
      ano: params.ano,
      uasg: params.uasg ?? 'all',
      modalidades: params.modalidades,
      pncpCount: pncpMapped.length,
      comprasCount: comprasMapped.length,
      mergedCount: merged.length,
      warningsCount: warnings.length,
    }),
  );

  return {
    contratacoes: merged,
    warnings,
  };
}

async function handleListar(body: ProxyRequest) {
  const ano = Number(body.ano ?? new Date().getUTCFullYear());
  if (!Number.isInteger(ano) || ano < 2021 || ano > 2100) {
    return jsonResponse({ error: 'Informe um ano valido (a partir de 2021).' }, 400);
  }

  const { dataInicial, dataFinal } = resolveYearRange(ano, body.dataInicial, body.dataFinal);
  const modalidades = Array.isArray(body.modalidades) && body.modalidades.length > 0
    ? body.modalidades.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : body.codigoModalidade
      ? [Number(body.codigoModalidade)]
      : [MODALIDADE_DISPENSA, MODALIDADE_INEXIGIBILIDADE];

  const uasg = String(body.unidadeOrgaoCodigoUnidade ?? '').replace(/\D/g, '');
  const cnpj = normalizeDocumentNumber(body.orgaoEntidadeCnpj) || (body.escopo === 'brasil' ? '' : IFRN_CNPJ);

  const { contratacoes, warnings } = await fetchContratacoesPncpPrimary({
    ano,
    dataInicial,
    dataFinal,
    modalidades,
    cnpj,
    uasg: uasg.length === 6 ? uasg : undefined,
    objetoCompra: body.objetoCompra,
    amparoLegalCodigoPncp: body.amparoLegalCodigoPncp,
  });

  return jsonResponse({
    ano,
    dataInicial,
    dataFinal,
    modalidades,
    contratacoes,
    totalRegistros: contratacoes.length,
    warnings,
  });
}

async function fetchPncpItensFallback(cnpj: string, anoCompra: number, sequencialCompra: number): Promise<ItemContratacao14133[]> {
  try {
    const url = `${PNCP_API_BASE}/${cnpj}/compras/${anoCompra}/${sequencialCompra}/itens?pagina=1&tamanhoPagina=100`;
    const res = await fetchJsonWithRetry<ContratacaoRaw[] | { data?: ContratacaoRaw[] }>(url, 15_000, 2);
    if (!res.data) return [];
    const list = Array.isArray(res.data) ? res.data : Array.isArray(res.data.data) ? res.data.data : [];
    const pncpId = `${cnpj}-1-${String(sequencialCompra).padStart(6, '0')}/${anoCompra}`;
    return list.map((raw) =>
      mapItemContratacao14133({
        ...raw,
        numeroControlePNCP: raw.numeroControlePNCP ?? pncpId,
        orgaoEntidadeCnpj: raw.orgaoEntidadeCnpj ?? cnpj,
      }),
    );
  } catch {
    return [];
  }
}

async function fetchPncpItemResultados(
  cnpj: string,
  anoCompra: number,
  sequencialCompra: number,
  item: ItemContratacao14133,
): Promise<ResultadoContratacao14133[]> {
  if (item.numeroItem === null) return [];
  try {
    const url = `${PNCP_API_BASE}/${cnpj}/compras/${anoCompra}/${sequencialCompra}/itens/${item.numeroItem}/resultados`;
    const res = await fetchJsonWithRetry<ContratacaoRaw[]>(url, 12_000, 1);
    if (!Array.isArray(res.data)) return [];
    return res.data.map((raw) =>
      mapResultadoContratacao14133({
        ...raw,
        numeroItem: raw.numeroItem ?? item.numeroItem,
        idCompra: raw.idCompra ?? item.idCompra,
        numeroControlePNCP: raw.numeroControlePNCP ?? item.numeroControlePncp,
        descricaoItem: raw.descricaoItem ?? item.descricaoResumida,
        codItemCatalogo: raw.codItemCatalogo ?? item.codItemCatalogo,
      }),
    );
  } catch {
    return [];
  }
}

async function handleFracionamento(body: ProxyRequest) {
  const ano = Number(body.ano ?? new Date().getUTCFullYear());
  const uasg = String(body.unidadeOrgaoCodigoUnidade ?? '').replace(/\D/g, '');
  const cnpj = normalizeDocumentNumber(body.orgaoEntidadeCnpj) || IFRN_CNPJ;
  if (!Number.isInteger(ano) || ano < 2021 || ano > 2100) {
    return jsonResponse({ error: 'Informe um ano valido para o controle de fracionamento.' }, 400);
  }
  if (uasg.length !== 6) {
    return jsonResponse({ error: 'Informe uma UASG de 6 digitos para calcular o fracionamento por unidade gestora.' }, 400);
  }

  const { dataInicial, dataFinal } = resolveYearRange(ano);
  const windows = splitIsoDateWindows(dataInicial, dataFinal, 180);

  // 1) Busca Dispensas (8) da UASG no PNCP oficial (1 unica chamada) + itens/resultados do Compras.gov.br em paralelo
  const [dispensasRes, itensPorJanela, resultadosPorJanela] = await Promise.all([
    fetchContratacoesPncpPrimary({
      ano,
      dataInicial,
      dataFinal,
      modalidades: [MODALIDADE_DISPENSA],
      cnpj,
      uasg,
    }),
    Promise.all(
      windows.map(async (win) => {
        try {
          const res = await fetchComprasPaginated(
            '/modulo-contratacoes/2_consultarItensContratacoes_PNCP_14133',
            {
              orgaoEntidadeCnpj: cnpj,
              unidadeOrgaoCodigoUnidade: uasg,
              dataInclusaoPncpInicial: win.dataInicial,
              dataInclusaoPncpFinal: win.dataFinal,
            },
            4,
          );
          return res.rows;
        } catch {
          return [] as ContratacaoRaw[];
        }
      }),
    ),
    Promise.all(
      windows.map(async (win) => {
        try {
          const res = await fetchComprasPaginated(
            '/modulo-contratacoes/3_consultarResultadoItensContratacoes_PNCP_14133',
            {
              orgaoEntidadeCnpj: cnpj,
              unidadeOrgaoCodigoUnidade: uasg,
              dataResultadoPncpInicial: win.dataInicial,
              dataResultadoPncpFinal: win.dataFinal,
            },
            4,
          );
          return res.rows;
        } catch {
          return [] as ContratacaoRaw[];
        }
      }),
    ),
  ]);

  const warnings = [...dispensasRes.warnings];
  const contratacoesDispensas = dispensasRes.contratacoes;

  const itensMap = new Map<string, ItemContratacao14133>();
  for (const row of itensPorJanela.flat()) {
    const mapped = mapItemContratacao14133(row);
    itensMap.set(mapped.key, mapped);
  }

  const resultadosMap = new Map<string, ResultadoContratacao14133>();
  for (const row of resultadosPorJanela.flat()) {
    const mapped = mapResultadoContratacao14133(row);
    resultadosMap.set(mapped.key, mapped);
  }

  // Fallback PNCP oficial (com concorrencia baixa = 2 para nao disparar 429) para dispensas Art. 75 I/II sem itens
  const comprasComItens = new Set<string>();
  for (const item of itensMap.values()) {
    if (item.idCompra) comprasComItens.add(item.idCompra);
    if (item.numeroControlePncp) comprasComItens.add(item.numeroControlePncp);
  }
  const faltantes = contratacoesDispensas
    .filter(
      (c) =>
        (c.enquadramentoArt75 === 'inciso-i' || c.enquadramentoArt75 === 'inciso-ii') &&
        !(c.idCompra && comprasComItens.has(c.idCompra)) &&
        !(c.numeroControlePncp && comprasComItens.has(c.numeroControlePncp)) &&
        c.orgaoCnpj &&
        c.anoCompra &&
        c.sequencialCompra,
    )
    .slice(0, 20);

  if (faltantes.length > 0) {
    const extras = await runPool(faltantes, 2, async (c) => {
      await sleep(250);
      const items = await fetchPncpItensFallback(c.orgaoCnpj!, c.anoCompra!, c.sequencialCompra!);
      const normalized = items.map((item) => ({
        ...item,
        idCompra: item.idCompra ?? c.idCompra,
        numeroControlePncp: item.numeroControlePncp ?? c.numeroControlePncp,
      }));
      const comRes = normalized.filter((i) => i.temResultado).slice(0, 8);
      const resBatches: ResultadoContratacao14133[] = [];
      for (const it of comRes) {
        await sleep(150);
        resBatches.push(...(await fetchPncpItemResultados(c.orgaoCnpj!, c.anoCompra!, c.sequencialCompra!, it)));
      }
      return { items: normalized, results: resBatches };
    });
    for (const batch of extras) {
      for (const item of batch.items) itensMap.set(item.key, item);
      for (const r of batch.results) resultadosMap.set(r.key, r);
    }
  }

  const itens = Array.from(itensMap.values());
  const resultados = Array.from(resultadosMap.values());

  const resumo = calcularFracionamentoArt75({
    ano,
    contratacoes: contratacoesDispensas,
    itens,
    resultados,
  });

  console.log(
    JSON.stringify({
      fn: 'consultar-contratacoes-compras',
      v: 3,
      op: 'fracionamento',
      ano,
      uasg,
      dispensas: contratacoesDispensas.length,
      itens: itens.length,
      resultados: resultados.length,
      grupos: resumo.grupos.length,
    }),
  );

  return jsonResponse({
    ano,
    uasg,
    resumo,
    contratacoesDispensas,
    totalItensLidos: itens.length,
    totalResultadosLidos: resultados.length,
    warnings,
  });
}

async function handleItensCompra(body: ProxyRequest) {
  const cnpj = normalizeDocumentNumber(body.orgaoCnpj) || IFRN_CNPJ;
  const anoCompra = Number(body.anoCompra);
  const sequencialCompra = Number(body.sequencialCompra);
  const idCompra = body.idCompra?.trim() || null;
  const numeroControlePncp = body.numeroControlePncp?.trim() || null;
  const uasg = String(body.uasgCodigo ?? '').replace(/\D/g, '');
  const warnings: string[] = [];

  let pncpItens: ItemContratacao14133[] = [];
  if (Number.isInteger(anoCompra) && Number.isInteger(sequencialCompra) && sequencialCompra > 0) {
    pncpItens = await fetchPncpItensFallback(cnpj, anoCompra, sequencialCompra);
  }

  let comprasItens: ItemContratacao14133[] = [];
  if (uasg.length === 6 && body.dataPublicacaoPncp) {
    const refDate = new Date(body.dataPublicacaoPncp);
    if (!Number.isNaN(refDate.getTime())) {
      const start = new Date(refDate);
      start.setUTCDate(start.getUTCDate() - 20);
      const end = new Date(refDate);
      end.setUTCDate(end.getUTCDate() + 20);
      try {
        const res = await fetchComprasPaginated(
          '/modulo-contratacoes/2_consultarItensContratacoes_PNCP_14133',
          {
            orgaoEntidadeCnpj: cnpj,
            unidadeOrgaoCodigoUnidade: uasg,
            dataInclusaoPncpInicial: start.toISOString().slice(0, 10),
            dataInclusaoPncpFinal: end.toISOString().slice(0, 10),
          },
          2,
        );
        comprasItens = res.rows
          .map(mapItemContratacao14133)
          .filter(
            (item) =>
              (idCompra && item.idCompra === idCompra) ||
              (numeroControlePncp && item.numeroControlePncp === numeroControlePncp),
          );
      } catch (error) {
        warnings.push(`Enriquecimento PDM/Classe indisponivel: ${errorToMessage(error)}`);
      }
    }
  }

  const comprasByNum = new Map<number, ItemContratacao14133>();
  for (const ci of comprasItens) {
    if (ci.numeroItem !== null) comprasByNum.set(ci.numeroItem, ci);
  }

  let mergedItens: ItemContratacao14133[];
  if (pncpItens.length > 0) {
    mergedItens = pncpItens.map((pi) => {
      const enrich = pi.numeroItem !== null ? comprasByNum.get(pi.numeroItem) : undefined;
      if (!enrich) return pi;
      return {
        ...pi,
        idCompra: pi.idCompra ?? enrich.idCompra,
        idCompraItem: pi.idCompraItem ?? enrich.idCompraItem,
        codItemCatalogo: pi.codItemCatalogo ?? enrich.codItemCatalogo,
        codigoGrupo: pi.codigoGrupo ?? enrich.codigoGrupo,
        nomeGrupo: pi.nomeGrupo ?? enrich.nomeGrupo,
        codigoClasse: pi.codigoClasse ?? enrich.codigoClasse,
        nomeClasse: pi.nomeClasse ?? enrich.nomeClasse,
        codigoPdm: pi.codigoPdm ?? enrich.codigoPdm,
        nomePdm: pi.nomePdm ?? enrich.nomePdm,
        codigoNcm: pi.codigoNcm ?? enrich.codigoNcm,
      };
    });
  } else {
    mergedItens = comprasItens;
  }

  const resultados: ResultadoContratacao14133[] = [];
  if (Number.isInteger(anoCompra) && Number.isInteger(sequencialCompra) && sequencialCompra > 0) {
    const itensComResultado = mergedItens
      .filter((i) => i.numeroItem !== null && (i.temResultado || (i.valorTotalResultado ?? 0) > 0))
      .slice(0, 30);
    const alvos = itensComResultado.length > 0 ? itensComResultado : mergedItens.filter((i) => i.numeroItem !== null).slice(0, 12);

    const resBatches = await runPool(alvos, 2, async (item) => {
      await sleep(180);
      return fetchPncpItemResultados(cnpj, anoCompra, sequencialCompra, item);
    });
    resultados.push(...resBatches.flat());
  }

  mergedItens.sort((a, b) => (a.numeroItem ?? 0) - (b.numeroItem ?? 0));

  // Persiste no cache do Supabase para que futuras aberturas do drawer leiam direto do banco
  if (mergedItens.length > 0 || resultados.length > 0) {
    try {
      const supabase = getServiceSupabase();
      const nowIso = new Date().toISOString();
      const fallbackAno = Number.isInteger(anoCompra) ? anoCompra : new Date().getUTCFullYear();
      if (mergedItens.length > 0) {
        await upsertInChunks(
          supabase,
          'contratacoes_14133_itens',
          mergedItens.map((it) => toItemDbRow(it, fallbackAno, nowIso)),
        );
      }
      if (resultados.length > 0) {
        await upsertInChunks(
          supabase,
          'contratacoes_14133_resultados',
          resultados.map((r) => toResultadoDbRow(r, fallbackAno, nowIso)),
        );
      }
    } catch {
      // Nao bloqueia o retorno ao usuario se o cache falhar
    }
  }

  return jsonResponse({
    itens: mergedItens,
    resultados,
    warnings,
  });
}

async function handleDossieFornecedor(body: ProxyRequest) {
  const ni = normalizeDocumentNumber(body.niFornecedor);
  if (ni.length !== 14 && ni.length !== 11) {
    return jsonResponse({ error: 'Informe um CNPJ (14 digitos) ou CPF (11 digitos) valido.' }, 400);
  }
  const ano = Number(body.ano ?? new Date().getUTCFullYear());
  if (!Number.isInteger(ano) || ano < 2021 || ano > 2100) {
    return jsonResponse({ error: 'Informe um ano valido (a partir de 2021).' }, 400);
  }

  const escopo = body.escopo ?? 'ifrn';
  const uasg = String(body.unidadeOrgaoCodigoUnidade ?? '').replace(/\D/g, '');
  const cnpjOrgao = normalizeDocumentNumber(body.orgaoEntidadeCnpj) || IFRN_CNPJ;
  const { dataInicial, dataFinal } = resolveYearRange(ano);
  const windows = splitIsoDateWindows(dataInicial, dataFinal, 180);
  const warnings: string[] = [];

  const rowsByWindow: ContratacaoRaw[][] = [];
  for (const win of windows) {
    try {
      const res = await fetchComprasPaginated(
        '/modulo-contratacoes/3_consultarResultadoItensContratacoes_PNCP_14133',
        {
          niFornecedor: ni,
          dataResultadoPncpInicial: win.dataInicial,
          dataResultadoPncpFinal: win.dataFinal,
          unidadeOrgaoCodigoUnidade: escopo === 'campus' && uasg.length === 6 ? uasg : undefined,
          orgaoEntidadeCnpj: escopo === 'brasil' ? undefined : cnpjOrgao,
        },
        4,
      );
      if (res.truncated) {
        warnings.push(`Periodo ${win.dataInicial} a ${win.dataFinal} atingiu o limite de paginas do dossie rapido.`);
      }
      rowsByWindow.push(res.rows);
    } catch (error) {
      warnings.push(`Resultados (${win.dataInicial}..${win.dataFinal}): ${errorToMessage(error)}`);
    }
  }

  const uniqueResultados = new Map<string, ResultadoContratacao14133>();
  for (const raw of rowsByWindow.flat()) {
    const mapped = mapResultadoContratacao14133(raw);
    uniqueResultados.set(mapped.key, mapped);
  }

  const dossie = buildDossieFornecedor(ni, Array.from(uniqueResultados.values()));
  return jsonResponse({
    ano,
    escopo,
    dossie,
    warnings,
  });
}

async function handleSync(body: ProxyRequest) {
  const ano = Number(body.ano ?? new Date().getUTCFullYear());
  if (!Number.isInteger(ano) || ano < 2021 || ano > 2100) {
    return jsonResponse({ error: 'Informe um ano valido (a partir de 2021).' }, 400);
  }
  const cnpj = normalizeDocumentNumber(body.orgaoEntidadeCnpj) || IFRN_CNPJ;
  const modalidades = Array.isArray(body.modalidades) && body.modalidades.length > 0
    ? body.modalidades.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : DEFAULT_SYNC_MODALIDADES;
  const sincronizarItens = body.sincronizarItens !== false;
  const source = body.source ?? 'manual';

  const supabase = getServiceSupabase();
  const { data: runRow } = await supabase
    .from('contratacoes_14133_sync_runs')
    .insert({
      status: 'running',
      orgao_cnpj: cnpj,
      ano,
      modalidades,
      source,
    })
    .select('id')
    .single();
  const runId = (runRow as { id?: string } | null)?.id ?? null;

  try {
    const { dataInicial, dataFinal } = resolveYearRange(ano, body.dataInicial, body.dataFinal);
    const warnings: string[] = [];

    // 1) Busca e persiste incrementalmente cada modalidade no PNCP oficial (com User-Agent + tamanhoPagina=50
    //    e orcamento de tempo de 95s). Nao usa Compras.gov codigoModalidade=6 porque no SIASG 6 e Dispensa, nao Pregao.
    const startedMs = Date.now();
    const TIME_BUDGET_MS = 95_000;
    const windows = splitIsoDateWindows(dataInicial, dataFinal, 180);
    let totalContratacoesSaved = 0;

    for (let i = 0; i < modalidades.length; i++) {
      if (Date.now() - startedMs > TIME_BUDGET_MS) {
        warnings.push(`Orcamento de tempo atingido antes da modalidade ${modalidades[i]}.`);
        break;
      }

      const modalidade = modalidades[i];
      const nowIso = new Date().toISOString();

      if (i > 0) await sleep(PNCP_SPACING_MS);
      try {
        const pncpRes = await fetchPncpPublicacaoSingleModalidade({
          cnpj,
          modalidadeId: modalidade,
          dataInicial,
          dataFinal,
          maxPages: 12,
        });
        const mergedBatch = mergeContratacoes14133(pncpRes.rows, []);
        if (mergedBatch.length > 0) {
          await upsertInChunks(
            supabase,
            'contratacoes_14133',
            mergedBatch.map((c) => toContratacaoDbRow(c, ano, nowIso)),
          );
          totalContratacoesSaved += mergedBatch.length;
        }
        if (pncpRes.truncated) {
          warnings.push(`PNCP modalidade ${modalidade}: exibindo as primeiras 12 páginas (600 registros).`);
        }
      } catch (error) {
        warnings.push(`PNCP modalidade ${modalidade}: ${errorToMessage(error)}`);
      }
    }

    // 2) Busca itens e resultados do orgao no Compras.gov.br (para Fracionamento Art. 75 e Dossie IFRN)
    const itensMap = new Map<string, ItemContratacao14133>();
    const resultadosMap = new Map<string, ResultadoContratacao14133>();
    const nowIso = new Date().toISOString();
    if (sincronizarItens && Date.now() - startedMs < TIME_BUDGET_MS) {
      for (const win of windows) {
        if (Date.now() - startedMs > TIME_BUDGET_MS) break;
        try {
          const itensRes = await fetchComprasPaginated(
            '/modulo-contratacoes/2_consultarItensContratacoes_PNCP_14133',
            {
              orgaoEntidadeCnpj: cnpj,
              dataInclusaoPncpInicial: win.dataInicial,
              dataInclusaoPncpFinal: win.dataFinal,
            },
            8,
          );
          for (const raw of itensRes.rows) {
            const mapped = mapItemContratacao14133(raw);
            itensMap.set(mapped.key, mapped);
          }
          if (itensRes.truncated) {
            warnings.push(`Itens (${win.dataInicial}..${win.dataFinal}): atingiu limite de 8 páginas.`);
          }
        } catch (error) {
          warnings.push(`Itens (${win.dataInicial}..${win.dataFinal}): ${errorToMessage(error)}`);
        }

        await sleep(300);

        try {
          const resRes = await fetchComprasPaginated(
            '/modulo-contratacoes/3_consultarResultadoItensContratacoes_PNCP_14133',
            {
              orgaoEntidadeCnpj: cnpj,
              dataResultadoPncpInicial: win.dataInicial,
              dataResultadoPncpFinal: win.dataFinal,
            },
            8,
          );
          for (const raw of resRes.rows) {
            const mapped = mapResultadoContratacao14133(raw);
            resultadosMap.set(mapped.key, mapped);
          }
          if (resRes.truncated) {
            warnings.push(`Resultados (${win.dataInicial}..${win.dataFinal}): atingiu limite de 8 páginas.`);
          }
        } catch (error) {
          warnings.push(`Resultados (${win.dataInicial}..${win.dataFinal}): ${errorToMessage(error)}`);
        }
      }

      const itensArr = Array.from(itensMap.values());
      const resultadosArr = Array.from(resultadosMap.values());
      if (itensArr.length > 0) {
        await upsertInChunks(
          supabase,
          'contratacoes_14133_itens',
          itensArr.map((it) => toItemDbRow(it, ano, nowIso)),
        );
      }
      if (resultadosArr.length > 0) {
        await upsertInChunks(
          supabase,
          'contratacoes_14133_resultados',
          resultadosArr.map((r) => toResultadoDbRow(r, ano, nowIso)),
        );
      }
    }

    const finalStatus =
      warnings.length === 0
        ? 'success'
        : totalContratacoesSaved > 0 || itensMap.size > 0 || resultadosMap.size > 0
          ? 'partial_success'
          : 'error';

    if (runId) {
      await supabase
        .from('contratacoes_14133_sync_runs')
        .update({
          finished_at: new Date().toISOString(),
          status: finalStatus,
          total_contratacoes: totalContratacoesSaved,
          total_itens: itensMap.size,
          total_resultados: resultadosMap.size,
          warnings,
        })
        .eq('id', runId);
    }

    return jsonResponse({
      runId,
      status: finalStatus,
      ano,
      modalidades,
      totalContratacoes: totalContratacoesSaved,
      totalItens: itensMap.size,
      totalResultados: resultadosMap.size,
      warnings,
    });
  } catch (error) {
    const message = errorToMessage(error);
    if (runId) {
      await supabase
        .from('contratacoes_14133_sync_runs')
        .update({
          finished_at: new Date().toISOString(),
          status: 'error',
          error_message: message,
        })
        .eq('id', runId);
    }
    return jsonResponse({ error: message, runId }, 500);
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metodo nao suportado. Use POST.' }, 405);
  }

  try {
    const body = (await request.json().catch(() => ({}))) as ProxyRequest;
    switch (body.action ?? 'listar') {
      case 'listar':
        return await handleListar(body);
      case 'fracionamento':
        return await handleFracionamento(body);
      case 'itens-compra':
        return await handleItensCompra(body);
      case 'dossie-fornecedor':
        return await handleDossieFornecedor(body);
      case 'sync':
        return await handleSync(body);
      default:
        return jsonResponse({ error: `Acao desconhecida: ${String(body.action)}` }, 400);
    }
  } catch (error) {
    return jsonResponse({ error: errorToMessage(error) }, 500);
  }
});
