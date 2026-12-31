import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

import { IFRN_CNPJ } from '../../../src/lib/licitacoesPncp.ts';
import {
  agruparPcaPorContratacao,
  buildCampiResumoRede,
  buildOportunidadesConjuntas,
  deduplicatePcaItens,
  mapPgcDetalheItem,
  mapPncpPcaItem,
  mapPncpUnidadePca,
  mergePncpWithPgcItens,
  type PcaAgregacao,
  type PcaItem,
  type PcaOrigensResumo,
  type PcaUnidadePncp,
} from '../../../src/lib/pcaCompras.ts';

const COMPRAS_DADOS_ABERTOS_BASE = 'https://dadosabertos.compras.gov.br';
const PNCP_API_BASE = 'https://pncp.gov.br/api/pncp/v1';
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_PGC_PAGES = 12;
const MAX_PNCP_UNIDADE_PAGES = 10;
const MAX_PNCP_ITEM_PAGES = 10;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type ComprasPage = {
  resultado?: unknown[];
  totalRegistros?: number;
  totalPaginas?: number;
  paginasRestantes?: number;
};

type PgcRequest = {
  action?: 'detalhe' | 'rede-ifrn' | 'sync';
  source?: string;
  orgao?: string;
  ano?: number | string;
  anos?: number[];
  codigoUasg?: string;
};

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

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function errorToMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function fetchJsonWithTimeout<T>(url: string, label: string): Promise<{ status: number; data: T | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (response.status === 204 || response.status === 404) {
      return { status: response.status, data: null };
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`${label} ${response.status}: ${body.slice(0, 300)}`);
    }
    const text = await response.text();
    if (!text.trim()) return { status: response.status, data: null };
    return { status: response.status, data: JSON.parse(text) as T };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPgc(path: string, params: Record<string, string>): Promise<ComprasPage> {
  const search = new URLSearchParams(params);
  const url = `${COMPRAS_DADOS_ABERTOS_BASE}${path}?${search.toString()}`;
  const res = await fetchJsonWithTimeout<ComprasPage>(url, `Compras.gov PGC (${path})`);
  if (!res.data) {
    return { resultado: [], totalRegistros: 0, totalPaginas: 0, paginasRestantes: 0 };
  }
  return res.data;
}

async function mapWithConcurrency<T, R>(items: T[], worker: (item: T) => Promise<R>, concurrency = 4): Promise<R[]> {
  const results: R[] = new Array(items.length);
  const queue = items.map((item, index) => ({ item, index }));
  const runners = Array.from({ length: Math.min(concurrency, items.length) }).map(async () => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (!next) break;
      results[next.index] = await worker(next.item);
    }
  });
  await Promise.all(runners);
  return results;
}

async function fetchPncpUnidades(orgao: string, ano: number): Promise<PcaUnidadePncp[]> {
  const unidades: PcaUnidadePncp[] = [];
  const seen = new Set<string>();
  const pageSize = 100;

  for (let pagina = 1; pagina <= MAX_PNCP_UNIDADE_PAGES; pagina += 1) {
    const url = `${PNCP_API_BASE}/orgaos/${orgao}/pca/${ano}/consolidado/unidades?pagina=${pagina}&tamanhoPagina=${pageSize}`;
    const res = await fetchJsonWithTimeout<unknown>(url, 'PNCP PCA unidades');
    if (!res.data) break;
    const rows = Array.isArray(res.data)
      ? res.data
      : Array.isArray((res.data as { data?: unknown[] }).data)
        ? ((res.data as { data: unknown[] }).data)
        : [];
    if (rows.length === 0) break;

    for (const raw of rows) {
      const mapped = mapPncpUnidadePca(raw);
      if (!mapped) continue;
      const key = `${mapped.codigoUasg}-${mapped.sequencialPca}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unidades.push(mapped);
    }
    if (rows.length < pageSize) break;
  }

  return unidades;
}

async function fetchPncpItensUnidade(
  orgao: string,
  ano: number,
  unidade: PcaUnidadePncp,
  warnings: string[],
): Promise<PcaItem[]> {
  const itens: PcaItem[] = [];
  const pageSize = 500;

  for (let pagina = 1; pagina <= MAX_PNCP_ITEM_PAGES; pagina += 1) {
    const url = `${PNCP_API_BASE}/orgaos/${orgao}/pca/${ano}/${unidade.sequencialPca}/itens?pagina=${pagina}&tamanhoPagina=${pageSize}`;
    const res = await fetchJsonWithTimeout<unknown>(url, `PNCP PCA itens UASG ${unidade.codigoUasg}`);
    if (!res.data) break;
    const rows = Array.isArray(res.data)
      ? res.data
      : Array.isArray((res.data as { data?: unknown[] }).data)
        ? ((res.data as { data: unknown[] }).data)
        : [];
    if (rows.length === 0) break;

    for (const raw of rows) {
      const mapped = mapPncpPcaItem(raw, unidade);
      if (mapped) itens.push(mapped);
    }

    if (rows.length < pageSize) break;
    if (pagina === MAX_PNCP_ITEM_PAGES) {
      warnings.push(`PNCP UASG ${unidade.codigoUasg}: atingiu limite de ${MAX_PNCP_ITEM_PAGES * pageSize} itens.`);
    }
  }

  return itens;
}

async function fetchPncpData(params: { orgao: string; ano: number; codigoUasg?: string }) {
  const warnings: string[] = [];
  const unidades = await fetchPncpUnidades(params.orgao, params.ano);
  const targetUnidades = params.codigoUasg
    ? unidades.filter((u) => u.codigoUasg === params.codigoUasg)
    : unidades;

  const itensBuckets = await mapWithConcurrency(
    targetUnidades,
    async (unidade) => {
      try {
        return await fetchPncpItensUnidade(params.orgao, params.ano, unidade, warnings);
      } catch (error) {
        warnings.push(`PNCP UASG ${unidade.codigoUasg}: ${errorToMessage(error)}`);
        return [] as PcaItem[];
      }
    },
    6,
  );

  const itens = itensBuckets.flat();
  const unidadePncp = params.codigoUasg ? (targetUnidades[0] ?? null) : null;

  return {
    unidades,
    unidadePncp,
    itens,
    warnings,
  };
}

async function fetchAllPgcDetalhe(params: { orgao: string; ano: number; codigoUasg?: string }) {
  const baseParams: Record<string, string> = {
    orgao: params.orgao,
    anoPcaProjetoCompra: String(params.ano),
    tamanhoPagina: '500',
  };
  if (params.codigoUasg) baseParams.codigoUasg = params.codigoUasg;

  const first = await fetchPgc('/modulo-pgc/1_consultarPgcDetalhe', { ...baseParams, pagina: '1' });
  const rawItens: PcaItem[] = [];
  const collect = (list: unknown[] | undefined) => {
    for (const raw of list ?? []) {
      const mapped = mapPgcDetalheItem(raw);
      if (mapped) rawItens.push(mapped);
    }
  };
  collect(first.resultado);

  const totalPagesRaw = Number(first.totalPaginas ?? 1);
  const pagesToFetch = Math.min(totalPagesRaw, MAX_PGC_PAGES);
  const warnings: string[] = [];

  if (pagesToFetch > 1) {
    const pages = Array.from({ length: pagesToFetch - 1 }, (_, i) => i + 2);
    await mapWithConcurrency(pages, async (pagina) => {
      try {
        const next = await fetchPgc('/modulo-pgc/1_consultarPgcDetalhe', { ...baseParams, pagina: String(pagina) });
        collect(next.resultado);
      } catch (error) {
        warnings.push(`PGC pagina ${pagina}: ${errorToMessage(error)}`);
      }
    }, 4);
  }

  if (totalPagesRaw > MAX_PGC_PAGES) {
    warnings.push(`O PGC do órgão possui mais de ${MAX_PGC_PAGES * 500} linhas brutas; exibindo as ${MAX_PGC_PAGES} primeiras páginas.`);
  }

  const deduplicated = deduplicatePcaItens(rawItens);
  return {
    itens: deduplicated,
    totalBruto: Number(first.totalRegistros ?? rawItens.length),
    totalDeduplicado: deduplicated.length,
    warnings,
  };
}

async function fetchPgcAgregacao(orgao: string, ano: number): Promise<PcaAgregacao | null> {
  try {
    const page = await fetchPgc('/modulo-pgc/3_consultarPgcAgregacao', {
      orgao,
      ano: String(ano),
      pagina: '1',
    });
    const raw = (page.resultado ?? [])[0] as Record<string, unknown> | undefined;
    if (!raw) return null;
    return {
      orgao: String(raw.orgao ?? orgao),
      ano: Number(raw.ano ?? ano),
      poder: raw.poder ? String(raw.poder) : null,
      esfera: raw.esfera ? String(raw.esfera) : null,
      quantidadeTotalItens: Number(raw.quantidadeTotalItens ?? 0),
      valorTotalEstimado: Number(raw.valorTotalEstimado ?? 0),
      dataHoraPublicacaoPncp: raw.dataHoraPublicacaoPncp ? String(raw.dataHoraPublicacaoPncp) : null,
      dataHoraAtualizacao: raw.dataHoraAtualizacao ? String(raw.dataHoraAtualizacao) : null,
    };
  } catch {
    return null;
  }
}

async function fetchCombinedPca(params: { orgao: string; ano: number; codigoUasg?: string }) {
  const warnings: string[] = [];

  const [pncpSettled, pgcSettled, agregacao] = await Promise.all([
    fetchPncpData(params).then(
      (value) => ({ ok: true as const, value }),
      (error) => ({ ok: false as const, error }),
    ),
    fetchAllPgcDetalhe(params).then(
      (value) => ({ ok: true as const, value }),
      (error) => ({ ok: false as const, error }),
    ),
    fetchPgcAgregacao(params.orgao, params.ano),
  ]);

  if (!pncpSettled.ok && !pgcSettled.ok) {
    throw new Error(
      `Falha ao consultar PNCP (${errorToMessage(pncpSettled.error)}) e PGC (${errorToMessage(pgcSettled.error)}).`,
    );
  }

  let pncpItens: PcaItem[] = [];
  let unidadePncp: PcaUnidadePncp | null = null;
  let unidadesPncp: PcaUnidadePncp[] = [];
  if (pncpSettled.ok) {
    pncpItens = pncpSettled.value.itens;
    unidadePncp = pncpSettled.value.unidadePncp;
    unidadesPncp = pncpSettled.value.unidades;
    warnings.push(...pncpSettled.value.warnings);
  } else {
    warnings.push(`PNCP indisponível nesta consulta (exibindo somente PGC): ${errorToMessage(pncpSettled.error)}`);
  }

  let pgcItens: PcaItem[] = [];
  let pgcBrutoCount = 0;
  if (pgcSettled.ok) {
    pgcItens = pgcSettled.value.itens;
    pgcBrutoCount = pgcSettled.value.totalBruto;
    warnings.push(...pgcSettled.value.warnings);
  } else {
    warnings.push(`PGC Compras.gov indisponível nesta consulta (exibindo base oficial do PNCP): ${errorToMessage(pgcSettled.error)}`);
  }

  const merged = mergePncpWithPgcItens(pncpItens, pgcItens);
  const origens: PcaOrigensResumo = {
    ...merged.origens,
    pgcBrutoCount,
  };

  return {
    itens: merged.itens,
    unidadePncp,
    unidadesPncp,
    agregacao,
    origens,
    totalBruto: pncpItens.length + pgcBrutoCount,
    totalDeduplicado: merged.itens.length,
    warnings: warnings.length ? warnings : undefined,
  };
}

async function syncPcaYear(orgao: string, ano: number, source: string) {
  const supabase = getServiceSupabase();
  const startedIso = new Date().toISOString();
  const { data: runRow } = await supabase
    .from('pca_sync_runs')
    .insert({
      status: 'running',
      orgao_cnpj: orgao,
      ano,
      source,
    })
    .select('id')
    .single();
  const runId = (runRow as { id?: string } | null)?.id ?? null;

  try {
    const combined = await fetchCombinedPca({ orgao, ano });
    const nowIso = new Date().toISOString();

    if (combined.unidadesPncp.length > 0) {
      await upsertInChunks(
        supabase,
        'pca_unidades',
        combined.unidadesPncp.map((u) => ({
          key: `${u.orgao}-${u.anoPca}-${u.codigoUasg}`,
          orgao_cnpj: u.orgao,
          ano_pca: u.anoPca,
          codigo_uasg: u.codigoUasg,
          sequencial_pca: u.sequencialPca,
          numero_controle_pncp: u.numeroControlePncp,
          url_pncp: u.urlPncp,
          quantidade_itens: u.quantidadeItens,
          valor_total: u.valorTotal,
          payload: u,
          updated_at: nowIso,
        })),
      );
    }

    if (combined.itens.length > 0) {
      await upsertInChunks(
        supabase,
        'pca_itens',
        combined.itens.map((item) => ({
          key: item.key,
          orgao_cnpj: item.orgao,
          ano_pca: item.anoPcaProjetoCompra,
          codigo_uasg: item.codigoUasg,
          fonte: item.fonte,
          numero_item_pncp: item.numeroItemPncp,
          payload: item,
          updated_at: nowIso,
        })),
      );

      // Remove registros antigos daquele orgao/ano apenas quando o PNCP respondeu normalmente
      if (combined.origens.pncpItensCount > 0) {
        await supabase
          .from('pca_itens')
          .delete()
          .eq('orgao_cnpj', orgao)
          .eq('ano_pca', ano)
          .lt('updated_at', startedIso);
      }
    }

    const warnings = combined.warnings ?? [];
    const finalStatus = warnings.length === 0 ? 'success' : combined.itens.length > 0 ? 'partial_success' : 'error';

    if (runId) {
      await supabase
        .from('pca_sync_runs')
        .update({
          finished_at: new Date().toISOString(),
          status: finalStatus,
          total_unidades: combined.unidadesPncp.length,
          total_itens: combined.itens.length,
          origens: combined.origens,
          agregacao: combined.agregacao,
          warnings,
        })
        .eq('id', runId);
    }

    return {
      runId,
      ano,
      status: finalStatus,
      totalUnidades: combined.unidadesPncp.length,
      totalItens: combined.itens.length,
      origens: combined.origens,
      warnings,
    };
  } catch (error) {
    const message = errorToMessage(error);
    if (runId) {
      await supabase
        .from('pca_sync_runs')
        .update({
          finished_at: new Date().toISOString(),
          status: 'error',
          error_message: message,
        })
        .eq('id', runId);
    }
    throw error;
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        ...corsHeaders,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
    });
  }
  if (request.method !== 'POST') return jsonResponse({ error: 'Metodo nao permitido.' }, 405);

  try {
    const body = (await request.json().catch(() => ({}))) as PgcRequest;
    const orgao = String(body.orgao ?? IFRN_CNPJ).replace(/\D/g, '') || IFRN_CNPJ;

    if (body.action === 'sync') {
      const currentYear = new Date().getUTCFullYear();
      const anos = Array.isArray(body.anos) && body.anos.length > 0
        ? body.anos.map(Number).filter((a) => Number.isInteger(a) && a >= 2020 && a <= 2100)
        : body.ano !== undefined
          ? [Number(body.ano)]
          : [currentYear, currentYear + 1];
      const source = body.source ?? 'manual';
      const results = [];
      for (const targetYear of anos) {
        results.push(await syncPcaYear(orgao, targetYear, source));
      }
      return jsonResponse({ orgao, results });
    }

    const ano = Number(body.ano ?? new Date().getUTCFullYear());
    if (!Number.isInteger(ano) || ano < 2020 || ano > 2100) {
      return jsonResponse({ error: 'Informe um ano valido para consulta do PCA.' }, 400);
    }

    if (body.action === 'rede-ifrn') {
      const combined = await fetchCombinedPca({ orgao, ano });
      const contratacoes = agruparPcaPorContratacao(combined.itens);
      const oportunidadesConjuntas = buildOportunidadesConjuntas(combined.itens);
      const resumoPorCampus = buildCampiResumoRede(contratacoes);
      return jsonResponse({
        ano,
        orgao,
        agregacao: combined.agregacao,
        unidadesPncpCount: combined.unidadesPncp.length,
        origens: combined.origens,
        totalBruto: combined.totalBruto,
        totalDeduplicado: combined.totalDeduplicado,
        totalContratacoes: contratacoes.length,
        oportunidadesConjuntas,
        resumoPorCampus,
        warnings: combined.warnings,
      });
    }

    const codigoUasg = String(body.codigoUasg ?? '').replace(/\D/g, '');
    const uasgParam = codigoUasg.length === 6 ? codigoUasg : undefined;
    const combined = await fetchCombinedPca({ orgao, ano, codigoUasg: uasgParam });
    const contratacoes = agruparPcaPorContratacao(combined.itens);

    return jsonResponse({
      ano,
      orgao,
      codigoUasg: uasgParam ?? null,
      unidadePncp: combined.unidadePncp,
      agregacao: combined.agregacao,
      origens: combined.origens,
      itens: combined.itens,
      contratacoes,
      totalBruto: combined.totalBruto,
      totalDeduplicado: combined.totalDeduplicado,
      warnings: combined.warnings,
    });
  } catch (error) {
    return jsonResponse({ error: errorToMessage(error) }, 500);
  }
});
