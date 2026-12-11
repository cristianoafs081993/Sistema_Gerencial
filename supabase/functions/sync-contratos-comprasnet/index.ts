import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

import {
  getFaturaEmpenhos,
  getFaturaItens,
  mapContrato,
  mapEmpenho,
  mapFatura,
  mapFaturaEmpenho,
  mapFaturaItem,
  mapHistorico,
  mapItem,
  type ApiContrato,
  type ApiContratoHistorico,
  type ApiContratoItem,
  type ApiEmpenho,
  type ApiFatura,
} from '../../../src/services/contratosApiMappers.ts';
import {
  buildContratoApiDerivedFields,
  deriveContratoApiCampusScope,
  deriveContratoApiStatus,
  isContratoApiCampusEmpenho,
  isContratoApiCampusFatura,
  isContratoApiDisplayFatura,
} from '../../../src/utils/contratosApiStatus.ts';
import {
  computeContratoSyncFingerprint,
  isContratoSyncUnchanged,
} from '../../../src/utils/contratosSyncFingerprint.ts';
import {
  isContratoInShard,
  parseContratosSyncShard,
  type ContratosSyncShard,
} from '../../../src/utils/contratosSyncShard.ts';
import {
  buildDadosAbertosFallbackPatches,
  buildDadosAbertosWindows,
  DADOS_ABERTOS_CONTRATOS_URL,
  DADOS_ABERTOS_FALLBACK_SOURCE,
  DADOS_ABERTOS_PAGE_SIZE,
  type ContratoApiFallbackRow,
  type DadosAbertosContrato,
} from '../../../src/utils/contratosDadosAbertosFallback.ts';

const CONTRATOS_API_BASE = 'https://contratos.comprasnet.gov.br/api';
const DEFAULT_UASG = '158366';
const IFRN_ORGAO_CODIGO = '26435';
const DEFAULT_SYNC_UASGS = [
  '152711', // Natal - Cidade Alta
  '152756', // Parnamirim
  '152757', // Nova Cruz
  '154582', // São Gonçalo do Amarante
  '154838', // Ceará-Mirim
  '154839', // Canguaretama
  '154840', // São Paulo do Potengi
  '158155', // Reitoria
  '158365', // Mossoró
  '158366', // Currais Novos
  '158367', // Ipanguaçu
  '158368', // Natal - Zona Norte
  '158369', // Natal - Central
  '158370', // Caicó
  '158371', // Apodi
  '158372', // Santa Cruz
  '158373', // João Câmara
  '158374', // Pau dos Ferros
  '158375', // Macau
];

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-contratos-sync-secret',
};

type SyncRequest = {
  unidadeCodigo?: string;
  unidadeCodigos?: string[];
  source?: string;
  // Divide a UASG em partes (api_contrato_id % partes === parte) quando ela
  // não cabe no limite de CPU de uma única chamada.
  parte?: number;
  partes?: number;
};

type ApiContratoArquivo = Record<string, unknown> & {
  id?: number | string;
  sequencial_documento?: number | string;
  tipo?: string;
  processo?: string;
  descricao?: string;
  path_arquivo?: string;
  origem?: string;
  link_sei?: string;
};

type ComplementoTipo =
  | 'cronograma'
  | 'garantias'
  | 'responsaveis'
  | 'prepostos'
  | 'ocorrencias'
  | 'despesas_acessorias'
  | 'terceirizados';

const COMPLEMENTO_ENDPOINTS: Array<{ tipo: ComplementoTipo; path: string }> = [
  { tipo: 'cronograma', path: 'cronograma' },
  { tipo: 'garantias', path: 'garantias' },
  { tipo: 'responsaveis', path: 'responsaveis' },
  { tipo: 'prepostos', path: 'prepostos' },
  { tipo: 'ocorrencias', path: 'ocorrencias' },
  { tipo: 'despesas_acessorias', path: 'despesas_acessorias' },
  { tipo: 'terceirizados', path: 'terceirizados' },
];

type SupabaseClient = ReturnType<typeof createClient>;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function errorToMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function isMissingSchemaError(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const value = error as { code?: string; message?: string; details?: string; status?: number };
  const message = `${value.message ?? ''} ${value.details ?? ''}`.toLowerCase();
  return (
    value.status === 404 ||
    value.code === 'PGRST204' ||
    value.code === 'PGRST205' ||
    value.code === '42703' ||
    message.includes('could not find the table') ||
    (message.includes('column') && message.includes('does not exist'))
  );
}

function withoutFaturaComplementFields(row: Record<string, unknown>) {
  const {
    data_ateste: _dataAteste,
    data_protocolo: _dataProtocolo,
    processo: _processo,
    chave_nfe: _chaveNfe,
    justificativa: _justificativa,
    informacao_complementar: _informacaoComplementar,
    repactuacao: _repactuacao,
    juros: _juros,
    multa: _multa,
    glosa: _glosa,
    ...legacyRow
  } = row;
  return legacyRow;
}

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`A variavel ${name} precisa estar configurada no ambiente do Supabase.`);
  }
  return value;
}

function assertOptionalSharedSecret(request: Request) {
  const expectedSecret = Deno.env.get('CONTRATOS_SYNC_SECRET');
  if (!expectedSecret) return;

  const providedSecret = request.headers.get('x-contratos-sync-secret');
  if (!providedSecret || providedSecret !== expectedSecret) {
    throw new Response(
      JSON.stringify({ error: 'Segredo de sincronizacao ausente ou invalido.' }),
      {
        status: 401,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
        },
      },
    );
  }
}

async function fetchJson<T = unknown>(url: string, retries = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) {
        if ((res.status === 429 || res.status >= 500) && attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
          continue;
        }
        throw new Error(`API ${res.status} em ${url}`);
      }
      return (await res.json()) as T;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Falha ao consultar ${url}`);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  worker: (item: T) => Promise<R>,
  concurrency = 6,
): Promise<R[]> {
  const results: R[] = [];
  const queue = [...items];

  const runners = Array.from({ length: Math.min(concurrency, items.length) }).map(async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;
      const result = await worker(item);
      results.push(result);
    }
  });

  await Promise.all(runners);
  return results;
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function isDefined<T>(value: T | null): value is T {
  return value !== null;
}

function normalizeUnidadeCodigos(body: SyncRequest) {
  const requested = body.unidadeCodigos?.length ? body.unidadeCodigos : body.unidadeCodigo ? [body.unidadeCodigo] : DEFAULT_SYNC_UASGS;
  return Array.from(new Set(requested.map((value) => String(value ?? '').trim()).filter(Boolean)));
}

async function insertInChunks(
  supabase: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  selectColumns?: string,
) {
  const inserted: Record<string, unknown>[] = [];
  for (const rowChunk of chunk(rows, 500)) {
    if (rowChunk.length === 0) continue;
    let query = supabase.from(table).insert(rowChunk);
    if (selectColumns) {
      query = query.select(selectColumns);
    }
    let { data, error } = await query;
    if (error && table === 'contratos_api_faturas' && isMissingSchemaError(error)) {
      let legacyQuery = supabase.from(table).insert(rowChunk.map(withoutFaturaComplementFields));
      if (selectColumns) {
        legacyQuery = legacyQuery.select(selectColumns);
      }
      ({ data, error } = await legacyQuery);
    }
    if (error) throw error;
    if (Array.isArray(data)) inserted.push(...(data as Record<string, unknown>[]));
  }
  return inserted;
}

async function deleteChildrenForContracts(supabase: SupabaseClient, contratoApiIds: string[]) {
  for (const idChunk of chunk(contratoApiIds, 40)) {
    const { error: delEmpError } = await supabase
      .from('contratos_api_empenhos')
      .delete()
      .in('contrato_api_id', idChunk);
    if (delEmpError) throw delEmpError;

    const { error: delFatError } = await supabase
      .from('contratos_api_faturas')
      .delete()
      .in('contrato_api_id', idChunk);
    if (delFatError) throw delFatError;

    const { error: delItemError } = await supabase
      .from('contratos_api_itens')
      .delete()
      .in('contrato_api_id', idChunk);
    if (delItemError) throw delItemError;

    const { error: delHistError } = await supabase
      .from('contratos_api_historico')
      .delete()
      .in('contrato_api_id', idChunk);
    if (delHistError) throw delHistError;

  }
}

function mapArquivoCompras(contratoApiId: string, raw: ApiContratoArquivo) {
  const apiArquivoId = Number(raw.id ?? raw.sequencial_documento);
  const url = String(raw.path_arquivo ?? '').trim();
  if (!Number.isFinite(apiArquivoId) || apiArquivoId <= 0 || !url) return null;
  return {
    contrato_api_id: contratoApiId,
    api_arquivo_id: apiArquivoId,
    tipo: raw.tipo == null ? null : String(raw.tipo),
    processo: raw.processo == null ? null : String(raw.processo),
    descricao: raw.descricao == null ? null : String(raw.descricao),
    url,
    origem: raw.origem == null ? null : String(raw.origem),
    link_sei: raw.link_sei == null ? null : String(raw.link_sei),
    raw_data: raw,
  };
}

function apiDate(value: unknown) {
  const normalized = String(value ?? '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : null;
}

function apiMoney(value: unknown) {
  if (value == null || value === '') return null;
  const raw = String(value).trim();
  const parsed = Number(raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function sanitizePessoa(value: unknown) {
  return String(value ?? '').replace(
    /^\s*(?:\*{3}|\d{3})\.?(?:\*{3}|\d{3})\.?(?:\*{3}|\d{3})-?(?:\*{2}|\d{2})\s*/,
    '',
  ).trim();
}

function mapComplemento(contratoApiId: string, tipo: ComplementoTipo, raw: Record<string, unknown>) {
  const apiRegistroId = Number(raw.id);
  if (!Number.isFinite(apiRegistroId) || apiRegistroId <= 0) return null;
  const tituloPorTipo: Record<ComplementoTipo, unknown> = {
    cronograma: [raw.tipo, raw.numero].filter(Boolean).join(' '),
    garantias: raw.tipo,
    responsaveis: [raw.funcao_id, sanitizePessoa(raw.usuario)].filter(Boolean).join(' — '),
    prepostos: sanitizePessoa(raw.usuario),
    ocorrencias: raw.numeroocorrencia ?? raw.numero,
    despesas_acessorias: raw.tipo_id,
    terceirizados: sanitizePessoa(raw.usuario),
  };
  const descricaoPorTipo: Record<ComplementoTipo, unknown> = {
    cronograma: raw.observacao,
    garantias: raw.tipo,
    responsaveis: raw.portaria,
    prepostos: raw.informacao_complementar,
    ocorrencias: raw.ocorrencia,
    despesas_acessorias: raw.descricao_complementar,
    terceirizados: raw.descricao_complementar ?? raw.funcao_id,
  };
  return {
    contrato_api_id: contratoApiId,
    tipo_recurso: tipo,
    api_registro_id: apiRegistroId,
    titulo: tituloPorTipo[tipo] == null ? null : String(tituloPorTipo[tipo]),
    descricao: descricaoPorTipo[tipo] == null ? null : String(descricaoPorTipo[tipo]),
    situacao: raw.situacao == null ? null : String(raw.situacao),
    data_inicio: apiDate(raw.data_inicio),
    data_fim: apiDate(raw.data_fim),
    vencimento: apiDate(raw.vencimento),
    valor: apiMoney(raw.valor ?? raw.custo ?? raw.salario),
    raw_data: raw.usuario == null ? raw : { ...raw, usuario: sanitizePessoa(raw.usuario) },
  };
}

async function fetchContractExtras(apiContratoId: number, contratoApiId: string) {
  const requests = [
    { tipo: 'arquivos' as const, path: 'arquivos' },
    ...COMPLEMENTO_ENDPOINTS,
  ];
  const settled = await Promise.allSettled(requests.map(({ path }) =>
    fetchJson<Record<string, unknown>[]>(`${CONTRATOS_API_BASE}/contrato/${apiContratoId}/${path}`),
  ));
  let arquivos: ReturnType<typeof mapArquivoCompras>[] | undefined;
  const recursos: Array<{
    tipo: ComplementoTipo;
    rows?: NonNullable<ReturnType<typeof mapComplemento>>[];
    error?: string;
  }> = [];
  const errors: string[] = [];

  settled.forEach((result, index) => {
    const request = requests[index];
    if (result.status === 'rejected') {
      const message = `${request.tipo}: ${errorToMessage(result.reason)}`;
      errors.push(message);
      if (request.tipo !== 'arquivos') recursos.push({ tipo: request.tipo, error: message });
      return;
    }
    const rows = Array.isArray(result.value) ? result.value : [];
    if (request.tipo === 'arquivos') {
      arquivos = rows.map((row) => mapArquivoCompras(contratoApiId, row)).filter(isDefined);
    } else {
      recursos.push({
        tipo: request.tipo,
        rows: rows.map((row) => mapComplemento(contratoApiId, request.tipo, row)).filter(isDefined),
      });
    }
  });
  return { arquivos, recursos, errors };
}

async function replaceComprasDocumentos(
  supabase: SupabaseClient,
  contratoApiId: string,
  rows: NonNullable<ReturnType<typeof mapArquivoCompras>>[],
): Promise<boolean> {
  try {
    if (rows.length > 0) {
      const { error } = await supabase.from('contratos_api_compras_documentos')
        .upsert(rows, { onConflict: 'contrato_api_id,api_arquivo_id' });
      if (error) throw error;
    }
    const { data: existing, error: selectError } = await supabase.from('contratos_api_compras_documentos')
      .select('id,api_arquivo_id').eq('contrato_api_id', contratoApiId);
    if (selectError) throw selectError;
    const current = new Set(rows.map((row) => row.api_arquivo_id));
    const staleIds = (existing ?? []).filter((row) => !current.has(Number(row.api_arquivo_id))).map((row) => row.id);
    if (staleIds.length > 0) {
      const { error } = await supabase.from('contratos_api_compras_documentos').delete().in('id', staleIds);
      if (error) throw error;
    }
    return true;
  } catch (error) {
    if (isMissingSchemaError(error)) return false;
    throw error;
  }
}

async function replaceComplemento(
  supabase: SupabaseClient,
  contratoApiId: string,
  tipo: ComplementoTipo,
  rows: NonNullable<ReturnType<typeof mapComplemento>>[],
): Promise<boolean> {
  try {
    if (rows.length > 0) {
      const { error } = await supabase.from('contratos_api_recursos')
        .upsert(rows, { onConflict: 'contrato_api_id,tipo_recurso,api_registro_id' });
      if (error) throw error;
    }
    const { data: existing, error: selectError } = await supabase.from('contratos_api_recursos')
      .select('id,api_registro_id').eq('contrato_api_id', contratoApiId).eq('tipo_recurso', tipo);
    if (selectError) throw selectError;
    const current = new Set(rows.map((row) => row.api_registro_id));
    const staleIds = (existing ?? []).filter((row) => !current.has(Number(row.api_registro_id))).map((row) => row.id);
    if (staleIds.length > 0) {
      const { error } = await supabase.from('contratos_api_recursos').delete().in('id', staleIds);
      if (error) throw error;
    }
    return true;
  } catch (error) {
    if (isMissingSchemaError(error)) return false;
    throw error;
  }
}

async function completeSyncRun(
  supabase: SupabaseClient,
  runId: string,
  payload: Record<string, unknown>,
) {
  let { error } = await supabase
    .from('contratos_api_sync_runs')
    .update(payload)
    .eq('id', runId);

  if (error && isMissingSchemaError(error)) {
    const {
      arquivos_compras_upserted: _arquivosComprasUpserted,
      recursos_complementares_upserted: _recursosComplementaresUpserted,
      ...legacyPayload
    } = payload;
    ({ error } = await supabase
      .from('contratos_api_sync_runs')
      .update(legacyPayload)
      .eq('id', runId));
  }

  if (error) throw error;
}

async function fetchDadosAbertosContratos(unidadeCodigo: string, minInicio: string, hoje: string) {
  const all: DadosAbertosContrato[] = [];
  for (const window of buildDadosAbertosWindows(minInicio, hoje)) {
    for (let pagina = 1; pagina <= 50; pagina += 1) {
      const params = new URLSearchParams({
        pagina: String(pagina),
        tamanhoPagina: String(DADOS_ABERTOS_PAGE_SIZE),
        codigoOrgao: IFRN_ORGAO_CODIGO,
        codigoUnidadeGestora: unidadeCodigo,
        dataVigenciaInicialMin: window.min,
        dataVigenciaInicialMax: window.max,
      });
      const page = await fetchJson<{ resultado?: DadosAbertosContrato[]; paginasRestantes?: number }>(
        `${DADOS_ABERTOS_CONTRATOS_URL}?${params.toString()}`,
      );
      all.push(...(page.resultado ?? []));
      if (!page.paginasRestantes) break;
    }
  }
  return all;
}

async function runDadosAbertosFallback(
  supabase: SupabaseClient,
  runId: string,
  unidadeCodigo: string,
  source: string,
  shard: ContratosSyncShard,
  officialError: string,
) {
  const shardDetails = shard.partes > 1 ? { parte: shard.parte, partes: shard.partes } : {};
  const hoje = new Date().toISOString().slice(0, 10);
  const recentLimit = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  // Só contratos já conhecidos, ativos ou encerrados há pouco tempo.
  const { data: existingData, error: existingError } = await supabase
    .from('contratos_api')
    .select(
      'id, api_contrato_id, numero, unidade_codigo, unidade_origem_codigo, fornecedor_documento, objeto, processo, vigencia_inicio, vigencia_fim, valor_global, valor_acumulado, vigencia_fim_derivada, situacao_derivada',
    )
    .eq('unidade_codigo', unidadeCodigo)
    .or(`situacao_derivada.eq.true,vigencia_fim_derivada.gte.${recentLimit}`);
  if (existingError) throw existingError;

  const existing = ((existingData ?? []) as Array<ContratoApiFallbackRow & { vigencia_inicio: string | null }>)
    .filter((row) => isContratoInShard(Number(row.api_contrato_id), shard));

  const minInicio = existing
    .map((row) => row.vigencia_inicio)
    .filter((value): value is string => Boolean(value))
    .sort()[0] ?? hoje;

  const remote = await fetchDadosAbertosContratos(unidadeCodigo, minInicio, hoje);
  const { patches, matched, unmatched } = buildDadosAbertosFallbackPatches(existing, remote, hoje);

  for (const patchChunk of chunk(patches, 25)) {
    await Promise.all(
      patchChunk.map(async (patch) => {
        const { error } = await supabase
          .from('contratos_api')
          .update({ ...patch.values, updated_at: new Date().toISOString() })
          .eq('id', patch.id);
        if (error) throw error;
      }),
    );
  }

  const result = {
    status: 'partial_success',
    contratos_ativos: existing.filter((row) => row.situacao_derivada).length,
    contratos_inativos: 0,
    contratos_upserted: patches.length,
    empenhos_upserted: 0,
    faturas_upserted: 0,
    itens_upserted: 0,
    historicos_upserted: 0,
    fatura_itens_upserted: 0,
    fatura_empenhos_upserted: 0,
    arquivos_compras_upserted: 0,
    recursos_complementares_upserted: 0,
  };

  await completeSyncRun(supabase, runId, {
    ...result,
    finished_at: new Date().toISOString(),
    error_message: `API oficial indisponivel (${officialError}). Dados basicos atualizados pelo Dados Abertos; empenhos, faturas e historico seguem da ultima sincronizacao oficial.`,
    details: {
      unidade_codigo: unidadeCodigo,
      source,
      ...shardDetails,
      fallback_source: DADOS_ABERTOS_FALLBACK_SOURCE,
      official_error: officialError,
      fallback_remote_contracts: remote.length,
      fallback_matched: matched,
      fallback_unmatched: unmatched,
      fallback_updated: patches.length,
    },
  });

  return {
    runId,
    ...result,
    fallback: DADOS_ABERTOS_FALLBACK_SOURCE,
    derived_active_contracts: 0,
    derived_inactive_contracts: 0,
  };
}

async function runSync(
  supabase: SupabaseClient,
  unidadeCodigo: string,
  source: string,
  shard: ContratosSyncShard = { parte: 0, partes: 1 },
) {
  const shardDetails = shard.partes > 1 ? { parte: shard.parte, partes: shard.partes } : {};
  await supabase
    .from('contratos_api_sync_runs')
    .update({
      status: 'error',
      finished_at: new Date().toISOString(),
      error_message: 'Execucao anterior interrompida por limite de tempo da Edge Function.',
    })
    .eq('status', 'running')
    .lt('started_at', new Date(Date.now() - 10 * 60 * 1000).toISOString());

  const { data: runInsert, error: runInsertError } = await supabase
    .from('contratos_api_sync_runs')
    .insert({
      unidade_codigo: unidadeCodigo,
      status: 'running',
      details: { source, ...shardDetails },
    })
    .select('id')
    .single();

  if (runInsertError) throw runInsertError;
  const runId = String(runInsert.id);

  try {
    let ativos: ApiContrato[];
    let inativos: ApiContrato[];
    try {
      [ativos, inativos] = await Promise.all([
        fetchJson<ApiContrato[]>(`${CONTRATOS_API_BASE}/contrato/ug/${unidadeCodigo}`),
        fetchJson<ApiContrato[]>(`${CONTRATOS_API_BASE}/contrato/inativo/ug/${unidadeCodigo}`),
      ]);
    } catch (officialError) {
      // API oficial fora: atualiza os dados básicos pelo Dados Abertos. A
      // próxima execução tenta a API oficial de novo antes de cair aqui.
      return await runDadosAbertosFallback(supabase, runId, unidadeCodigo, source, shard, errorToMessage(officialError));
    }

    const mergedMap = new Map<number, ReturnType<typeof mapContrato>>();
    for (const contrato of inativos ?? []) {
      const mapped = mapContrato(contrato, false);
      if (mapped.api_contrato_id) mergedMap.set(mapped.api_contrato_id, mapped);
    }
    for (const contrato of ativos ?? []) {
      const mapped = mapContrato(contrato, true);
      if (mapped.api_contrato_id) mergedMap.set(mapped.api_contrato_id, mapped);
    }
    for (const apiContratoId of Array.from(mergedMap.keys())) {
      if (!isContratoInShard(apiContratoId, shard)) mergedMap.delete(apiContratoId);
    }
    const contratosPayload = Array.from(mergedMap.values());

    const existingByApiId = new Map<
      number,
      {
        id: string;
        situacao_derivada: boolean | null;
        vigencia_inicio_derivada: string | null;
        vigencia_fim_derivada: string | null;
        situacao_derivada_motivo: string | null;
        campus_scope_reason: string | null;
        sync_fingerprint?: string | null;
      }
    >();
    let fingerprintAvailable = true;
    for (const apiIdChunk of chunk(contratosPayload.map((c) => c.api_contrato_id), 300)) {
      if (apiIdChunk.length === 0) continue;
      const existingSelect = 'id, api_contrato_id, situacao_derivada, vigencia_inicio_derivada, vigencia_fim_derivada, situacao_derivada_motivo, campus_scope_reason';
      let existingRows: unknown[] | null = null;
      if (fingerprintAvailable) {
        const { data, error } = await supabase
          .from('contratos_api')
          .select(`${existingSelect}, sync_fingerprint`)
          .in('api_contrato_id', apiIdChunk);
        if (error && isMissingSchemaError(error)) {
          fingerprintAvailable = false;
        } else {
          existingRows = data;
        }
      }
      if (!fingerprintAvailable) {
        const { data } = await supabase
          .from('contratos_api')
          .select(existingSelect)
          .in('api_contrato_id', apiIdChunk);
        existingRows = data;
      }
      for (const row of (existingRows ?? []) as Array<{
        id: string;
        api_contrato_id: number;
        situacao_derivada: boolean | null;
        vigencia_inicio_derivada: string | null;
        vigencia_fim_derivada: string | null;
        situacao_derivada_motivo: string | null;
        campus_scope_reason: string | null;
        sync_fingerprint?: string | null;
      }>) {
        existingByApiId.set(Number(row.api_contrato_id), row);
      }
    }

    // Contratos já conhecidos usam o id existente; só os novos são inseridos
    // aqui. O upsert final (com os campos derivados) grava o que mudou.
    const novosContratos = contratosPayload.filter((contrato) => !existingByApiId.has(contrato.api_contrato_id));
    const mappedContratos: { id: string; api_contrato_id: number }[] = contratosPayload
      .filter((contrato) => existingByApiId.has(contrato.api_contrato_id))
      .map((contrato) => ({ id: existingByApiId.get(contrato.api_contrato_id)!.id, api_contrato_id: contrato.api_contrato_id }));
    if (novosContratos.length > 0) {
      const { data: upserted, error: upsertError } = await supabase
        .from('contratos_api')
        .upsert(novosContratos, { onConflict: 'api_contrato_id' })
        .select('id, api_contrato_id');
      if (upsertError) throw upsertError;
      mappedContratos.push(...((upserted ?? []) as { id: string; api_contrato_id: number }[]));
    }
    const remoteByApiId = new Map(contratosPayload.map((contrato) => [contrato.api_contrato_id, contrato]));
    const contractWork = mappedContratos.filter((contrato) => remoteByApiId.has(contrato.api_contrato_id));
    const now = new Date();
    const hundredTwentyDaysAgoIso = new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const hundredEightyDaysAgoIso = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const contractData = await mapWithConcurrency(
      contractWork,
      async (contractDb) => {
        const contrato = remoteByApiId.get(contractDb.api_contrato_id);
        const existing = existingByApiId.get(contractDb.api_contrato_id);
        if (!contrato) {
          return {
            contratoApiId: contractDb.id,
            apiContratoId: contractDb.api_contrato_id,
            replaceChildren: false,
            rawFaturas: [],
            empenhos: [],
            faturas: [],
            itens: [],
            historico: [],
            arquivos: undefined,
            recursos: [],
            resourceErrors: [],
            extraCampusScopes: [] as Array<{ campus_uasg: string; scope_reason: string }>,
            derived: buildContratoApiDerivedFields({}, [], [], [], now, unidadeCodigo),
          };
        }

        const effectiveEnd = existing?.vigencia_fim_derivada ?? contrato.vigencia_fim ?? null;
        const alreadyKnownLongInactive =
          existing?.situacao_derivada === false &&
          Boolean(effectiveEnd && effectiveEnd < hundredEightyDaysAgoIso) &&
          (!contrato.vigencia_fim || contrato.vigencia_fim < hundredEightyDaysAgoIso);

        if (!contrato.situacao || alreadyKnownLongInactive) {
          const fallbackEnd = existing?.vigencia_fim_derivada ?? contrato.vigencia_fim ?? null;
          const isRecentExpired = Boolean(fallbackEnd && fallbackEnd >= hundredTwentyDaysAgoIso);
          if (!isRecentExpired && (existing?.situacao_derivada === false || !contrato.situacao)) {
            return {
              contratoApiId: contractDb.id,
              apiContratoId: contractDb.api_contrato_id,
              replaceChildren: false,
              rawFaturas: [],
              empenhos: [],
              faturas: [],
              itens: [],
              historico: [],
              arquivos: undefined,
              recursos: [],
              resourceErrors: [],
              extraCampusScopes: [] as Array<{ campus_uasg: string; scope_reason: string }>,
              derived: {
                situacao_derivada: false,
                vigencia_inicio_derivada: existing?.vigencia_inicio_derivada ?? contrato.vigencia_inicio ?? null,
                vigencia_fim_derivada: fallbackEnd,
                situacao_derivada_motivo: existing?.situacao_derivada_motivo || (!contrato.situacao ? 'inativo_no_comprasnet' : 'historico_vencido_sem_renovacao'),
                campus_scope_reason: existing?.campus_scope_reason || (unidadeCodigo === '158155' ? 'reitoria_inativo' : 'ug_campus'),
              },
            };
          }
        }

        const [apiEmpenhos, apiHistorico] = await Promise.all([
          fetchJson<ApiEmpenho[]>(`${CONTRATOS_API_BASE}/contrato/${contractDb.api_contrato_id}/empenhos`),
          fetchJson<ApiContratoHistorico[]>(`${CONTRATOS_API_BASE}/contrato/${contractDb.api_contrato_id}/historico`),
        ]);

        const empenhos = (apiEmpenhos ?? [])
          .map((empenho) => mapEmpenho(contractDb.id, empenho))
          .filter((empenho) => empenho.api_empenho_id);
        const historico = (apiHistorico ?? [])
          .map((item) => mapHistorico(contractDb.id, item))
          .filter((item) => item.api_historico_id);

        const prelimStatus = deriveContratoApiStatus(contrato, historico, now);
        const isVigenteOrRecent =
          prelimStatus.situacao_derivada ||
          Boolean(prelimStatus.vigencia_fim_derivada && prelimStatus.vigencia_fim_derivada >= hundredEightyDaysAgoIso);

        let rawFaturas: ApiFatura[] = [];
        let faturas: ReturnType<typeof mapFatura>[] = [];
        let apiItens: ApiContratoItem[] = [];

        if (isVigenteOrRecent) {
          const [fetchedFaturas, fetchedItens] = await Promise.all([
            fetchJson<ApiFatura[]>(`${CONTRATOS_API_BASE}/contrato/${contractDb.api_contrato_id}/faturas`),
            fetchJson<ApiContratoItem[]>(`${CONTRATOS_API_BASE}/contrato/${contractDb.api_contrato_id}/itens`),
          ]);
          rawFaturas = fetchedFaturas ?? [];
          faturas = rawFaturas
            .map((fatura) => mapFatura(contractDb.id, fatura))
            .filter((fatura) => fatura.api_fatura_id);
          apiItens = fetchedItens ?? [];
        }

        const derived = buildContratoApiDerivedFields(contrato, historico, empenhos, faturas, now, unidadeCodigo);
        const extraCampusScopes: Array<{ campus_uasg: string; scope_reason: string }> = [];

        if (unidadeCodigo === '158155') {
          for (const targetUasg of DEFAULT_SYNC_UASGS) {
            if (targetUasg === '158155') continue;
            const campusScope = deriveContratoApiCampusScope(contrato, empenhos, faturas, targetUasg, '158155');
            if (campusScope.inScope) {
              extraCampusScopes.push({
                campus_uasg: targetUasg,
                scope_reason: campusScope.campus_scope_reason,
              });
              if (targetUasg === DEFAULT_UASG) {
                derived.campus_scope_reason = campusScope.campus_scope_reason;
              }
            }
          }
        }

        const shouldFetchExtras =
          derived.situacao_derivada &&
          (unidadeCodigo !== '158155' || extraCampusScopes.length > 0);

        const extras = shouldFetchExtras
          ? await fetchContractExtras(contractDb.api_contrato_id, contractDb.id)
          : { arquivos: undefined, recursos: [], errors: [] };

        return {
          contratoApiId: contractDb.id,
          apiContratoId: contractDb.api_contrato_id,
          replaceChildren: true,
          rawFaturas,
          empenhos,
          faturas,
          itens: apiItens.map((item) => mapItem(contractDb.id, item)).filter((item) => item.api_item_id),
          historico,
          arquivos: extras.arquivos,
          recursos: extras.recursos,
          resourceErrors: extras.errors,
          extraCampusScopes,
          derived,
        };
      },
      8,
    );

    const contractDataByApiId = new Map(contractData.map((item) => [item.apiContratoId, item]));
    const contratosPayloadWithDerived = contratosPayload.map((contrato) => {
      const data = contractDataByApiId.get(contrato.api_contrato_id);
      const derived = buildContratoApiDerivedFields(
        contrato,
        data?.historico ?? [],
        data?.empenhos ?? [],
        data?.faturas ?? [],
        now,
        unidadeCodigo,
      );
      const derivedFields = data?.derived ?? derived;

      return {
        ...contrato,
        ...derivedFields,
      };
    });

    const payloadWithDerivedByApiId = new Map(contratosPayloadWithDerived.map((contrato) => [contrato.api_contrato_id, contrato]));
    const fingerprintByContratoId = new Map<string, string>();
    const changedContratoIds = new Set<string>();
    for (const item of contractData) {
      const fingerprint = await computeContratoSyncFingerprint({
        unidadeCodigo,
        contrato: payloadWithDerivedByApiId.get(item.apiContratoId) ?? null,
        replaceChildren: item.replaceChildren,
        empenhos: item.empenhos,
        faturas: item.rawFaturas,
        itens: item.itens,
        historico: item.historico,
        arquivos: item.arquivos ?? null,
        recursos: item.recursos,
        extraCampusScopes: item.extraCampusScopes,
      }, now);
      fingerprintByContratoId.set(item.contratoApiId, fingerprint);
      const stored = existingByApiId.get(item.apiContratoId)?.sync_fingerprint;
      if (!fingerprintAvailable || !isContratoSyncUnchanged(stored, fingerprint)) {
        changedContratoIds.add(item.contratoApiId);
      }
    }
    const changedApiIds = new Set(
      contractData.filter((item) => changedContratoIds.has(item.contratoApiId)).map((item) => item.apiContratoId),
    );
    const contratosParaGravar = contratosPayloadWithDerived.filter((contrato) =>
      changedApiIds.has(contrato.api_contrato_id) || !contractDataByApiId.has(contrato.api_contrato_id),
    );
    const unchangedContracts = contractData.length - changedContratoIds.size;

    for (const contratoChunk of chunk(contratosParaGravar, 200)) {
      const { error: derivedUpsertError } = await supabase
        .from('contratos_api')
        .upsert(contratoChunk, { onConflict: 'api_contrato_id' });
      if (derivedUpsertError) throw derivedUpsertError;
    }

    const contratoApiIds = contractWork.map((contrato) => contrato.id).filter((id) => changedContratoIds.has(id));
    const updatedAtIso = new Date().toISOString();
    const campusScopeMap = new Map<string, { contrato_api_id: string; campus_uasg: string; scope_reason: string; updated_at: string }>();

    for (const item of contractData.filter((contract) => changedContratoIds.has(contract.contratoApiId))) {
      if (['ug_campus', 'reitoria_com_empenho_campus', 'reitoria_com_fatura_campus'].includes(item.derived.campus_scope_reason)) {
        campusScopeMap.set(`${item.contratoApiId}:${unidadeCodigo}`, {
          contrato_api_id: item.contratoApiId,
          campus_uasg: unidadeCodigo,
          scope_reason: item.derived.campus_scope_reason,
          updated_at: updatedAtIso,
        });
      }
      for (const extra of item.extraCampusScopes) {
        campusScopeMap.set(`${item.contratoApiId}:${extra.campus_uasg}`, {
          contrato_api_id: item.contratoApiId,
          campus_uasg: extra.campus_uasg,
          scope_reason: extra.scope_reason,
          updated_at: updatedAtIso,
        });
      }
    }
    const campusScopePayload = Array.from(campusScopeMap.values());

    if (contratoApiIds.length > 0) {
      for (const idChunk of chunk(contratoApiIds, 100)) {
        const { error: scopeDeleteError } = await supabase
          .from('contratos_api_campus_scope')
          .delete()
          .eq('campus_uasg', unidadeCodigo)
          .in('contrato_api_id', idChunk);
        if (scopeDeleteError) throw scopeDeleteError;
      }
    }
    if (campusScopePayload.length > 0) {
      for (const scopeChunk of chunk(campusScopePayload, 200)) {
        const { error: scopeUpsertError } = await supabase
          .from('contratos_api_campus_scope')
          .upsert(scopeChunk, { onConflict: 'contrato_api_id,campus_uasg' });
        if (scopeUpsertError) throw scopeUpsertError;
      }
    }

    const replacedContractData = contractData.filter((item) => item.replaceChildren && changedContratoIds.has(item.contratoApiId));
    const replacedContratoApiIds = replacedContractData.map((item) => item.contratoApiId);
    if (replacedContratoApiIds.length > 0) {
      await deleteChildrenForContracts(supabase, replacedContratoApiIds);
    }

    const empenhosPayload = replacedContractData.flatMap((item) => item.empenhos);
    const faturasPayload = replacedContractData.flatMap((item) => item.faturas);
    const itensPayload = replacedContractData.flatMap((item) => item.itens);
    const historicoPayload = replacedContractData.flatMap((item) => item.historico);

    const insertedEmpenhos = await insertInChunks(
      supabase,
      'contratos_api_empenhos',
      empenhosPayload,
      'id, contrato_api_id, api_empenho_id',
    ) as Array<{ id: string; contrato_api_id: string; api_empenho_id: number }>;
    const insertedFaturas = await insertInChunks(
      supabase,
      'contratos_api_faturas',
      faturasPayload,
      'id, contrato_api_id, api_fatura_id',
    ) as Array<{ id: string; contrato_api_id: string; api_fatura_id: number }>;
    const insertedItens = await insertInChunks(
      supabase,
      'contratos_api_itens',
      itensPayload,
      'id, contrato_api_id, api_item_id',
    ) as Array<{ id: string; contrato_api_id: string; api_item_id: number }>;
    await insertInChunks(supabase, 'contratos_api_historico', historicoPayload);

    const empenhoByKey = new Map(insertedEmpenhos.map((row) => [`${row.contrato_api_id}:${row.api_empenho_id}`, row.id]));
    const faturaByKey = new Map(insertedFaturas.map((row) => [`${row.contrato_api_id}:${row.api_fatura_id}`, row.id]));
    const itemByKey = new Map(insertedItens.map((row) => [`${row.contrato_api_id}:${row.api_item_id}`, row.id]));

    const faturaItensPayload = contractData.flatMap((contract) =>
      contract.rawFaturas.flatMap((rawFatura) => {
        const faturaId = faturaByKey.get(`${contract.contratoApiId}:${Number(rawFatura.id)}`);
        if (!faturaId) return [];
        return getFaturaItens(rawFatura)
          .filter((rawItem) => Number(rawItem.id_item_contrato))
          .map((rawItem) =>
            mapFaturaItem(
              contract.contratoApiId,
              faturaId,
              itemByKey.get(`${contract.contratoApiId}:${Number(rawItem.id_item_contrato)}`) ?? null,
              rawItem,
            ),
          );
      }),
    );
    const faturaEmpenhosPayload = contractData.flatMap((contract) =>
      contract.rawFaturas.flatMap((rawFatura) => {
        const faturaId = faturaByKey.get(`${contract.contratoApiId}:${Number(rawFatura.id)}`);
        if (!faturaId) return [];
        return getFaturaEmpenhos(rawFatura)
          .filter((rawEmpenho) => Number(rawEmpenho.id_empenho))
          .flatMap((rawEmpenho) => {
            const empenhoId = empenhoByKey.get(`${contract.contratoApiId}:${Number(rawEmpenho.id_empenho)}`);
            if (!empenhoId) return [];
            return mapFaturaEmpenho(
              contract.contratoApiId,
              faturaId,
              empenhoId,
              rawEmpenho,
            );
          });
      }),
    );

    await insertInChunks(supabase, 'contratos_api_fatura_itens', faturaItensPayload);
    await insertInChunks(supabase, 'contratos_api_fatura_empenhos', faturaEmpenhosPayload);

    let comprasDocumentosDisponiveis = true;
    let recursosDisponiveis = true;
    // Cada contrato ativo faz ~8 substituicoes (documentos + recursos). Em serie, isso passava do
    // tempo limite da Edge Function (~150s), entao processamos contratos e recursos em paralelo.
    await mapWithConcurrency(
      contractData.filter((contract) =>
        changedContratoIds.has(contract.contratoApiId) && (contract.arquivos !== undefined || contract.recursos.length > 0)
      ),
      async (contract) => {
        const tarefas: Promise<void>[] = [];
        if (contract.arquivos !== undefined) {
          const arquivos = contract.arquivos;
          tarefas.push((async () => {
            if (!comprasDocumentosDisponiveis) return;
            if (!(await replaceComprasDocumentos(supabase, contract.contratoApiId, arquivos))) comprasDocumentosDisponiveis = false;
          })());
        }
        for (const recurso of contract.recursos) {
          if (recurso.rows === undefined) continue;
          const rows = recurso.rows;
          tarefas.push((async () => {
            if (!recursosDisponiveis) return;
            if (!(await replaceComplemento(supabase, contract.contratoApiId, recurso.tipo, rows))) recursosDisponiveis = false;
          })());
        }
        await Promise.all(tarefas);
      },
      6,
    );

    const arquivosPayload = contractData.flatMap((item) => item.arquivos ?? []);
    const recursosPayload = contractData.flatMap((item) => item.recursos.flatMap((recurso) => recurso.rows ?? []));
    const resourceErrors = contractData.flatMap((item) => item.resourceErrors.map((error) => ({
      api_contrato_id: item.apiContratoId,
      error,
    })));

    // A impressão digital só é gravada depois que contrato e filhos foram
    // gravados com sucesso; com erro de recurso, o contrato é refeito amanhã.
    if (fingerprintAvailable && comprasDocumentosDisponiveis && recursosDisponiveis) {
      const fingerprintsToStore = contractData.filter((item) =>
        changedContratoIds.has(item.contratoApiId) && item.resourceErrors.length === 0
      );
      await mapWithConcurrency(
        fingerprintsToStore,
        async (item) => {
          const { error } = await supabase
            .from('contratos_api')
            .update({ sync_fingerprint: fingerprintByContratoId.get(item.contratoApiId) })
            .eq('id', item.contratoApiId);
          if (error && !isMissingSchemaError(error)) throw error;
        },
        6,
      );
    }

    const derivedActiveContracts = contratosPayloadWithDerived.filter((contrato) => contrato.situacao_derivada).length;
    const derivedInactiveContracts = contratosPayloadWithDerived.length - derivedActiveContracts;

    const result = {
      contratos_ativos: ativos?.length ?? 0,
      contratos_inativos: inativos?.length ?? 0,
      contratos_upserted: contratosPayload.length,
      empenhos_upserted: empenhosPayload.length,
      faturas_upserted: faturasPayload.length,
      itens_upserted: itensPayload.length,
      historicos_upserted: historicoPayload.length,
      fatura_itens_upserted: faturaItensPayload.length,
      fatura_empenhos_upserted: faturaEmpenhosPayload.length,
      arquivos_compras_upserted: comprasDocumentosDisponiveis ? arquivosPayload.length : 0,
      recursos_complementares_upserted: recursosDisponiveis ? recursosPayload.length : 0,
    };

    const schemaWarnings = [
      ...(comprasDocumentosDisponiveis ? [] : ['arquivos: migration pendente']),
      ...(recursosDisponiveis ? [] : ['recursos: migration pendente']),
    ];
    await completeSyncRun(supabase, runId, {
      finished_at: new Date().toISOString(),
      status: resourceErrors.length > 0 || schemaWarnings.length > 0 ? 'partial_success' : 'success',
      ...result,
      details: {
        unidade_codigo: unidadeCodigo,
        processed_contracts: contractWork.length,
        unchanged_contracts: unchangedContracts,
        sync_fingerprint_enabled: fingerprintAvailable,
        source,
        ...shardDetails,
        derived_active_contracts: derivedActiveContracts,
        derived_inactive_contracts: derivedInactiveContracts,
        resource_errors: resourceErrors,
        schema_warnings: schemaWarnings,
      },
    });

    return {
      runId,
      ...result,
      derived_active_contracts: derivedActiveContracts,
      derived_inactive_contracts: derivedInactiveContracts,
    };
  } catch (error) {
    const message = errorToMessage(error);
    await supabase
      .from('contratos_api_sync_runs')
      .update({
        finished_at: new Date().toISOString(),
        status: 'error',
        error_message: message,
      })
      .eq('id', runId);
    throw error;
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Metodo nao suportado.' }, 405);
  }

  try {
    assertOptionalSharedSecret(request);
    const body = (await request.json().catch(() => ({}))) as SyncRequest;
    const unidadeCodigos = normalizeUnidadeCodigos(body);
    let shard: ContratosSyncShard;
    try {
      shard = parseContratosSyncShard(body.parte, body.partes);
    } catch (shardError) {
      return jsonResponse({ error: errorToMessage(shardError) }, 400);
    }
    if (shard.partes > 1 && unidadeCodigos.length !== 1) {
      return jsonResponse({ error: 'Sincronizacao em partes exige uma unica UASG.' }, 400);
    }
    const unsupported = unidadeCodigos.filter((unidadeCodigo) => !DEFAULT_SYNC_UASGS.includes(unidadeCodigo));
    if (unsupported.length > 0) {
      return jsonResponse({ error: `UG(s) nao habilitada(s) nesta versao: ${unsupported.join(', ')}` }, 400);
    }

    const supabaseUrl = requireEnv('SUPABASE_URL');
    const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const results = [];
    const errors: Array<{ unidadeCodigo: string; error: string }> = [];

    for (const unidadeCodigo of unidadeCodigos) {
      try {
        results.push(await runSync(supabase, unidadeCodigo, body.source || 'manual', shard));
      } catch (err) {
        const errorMsg = errorToMessage(err);
        console.error(`Falha ao sincronizar UASG ${unidadeCodigo}:`, err);
        errors.push({ unidadeCodigo, error: errorMsg });
      }
    }

    const totals = results.reduce(
      (sum, item) => ({
        contratos_ativos: sum.contratos_ativos + item.contratos_ativos,
        contratos_inativos: sum.contratos_inativos + item.contratos_inativos,
        contratos_upserted: sum.contratos_upserted + item.contratos_upserted,
        empenhos_upserted: sum.empenhos_upserted + item.empenhos_upserted,
        faturas_upserted: sum.faturas_upserted + item.faturas_upserted,
        itens_upserted: sum.itens_upserted + item.itens_upserted,
        historicos_upserted: sum.historicos_upserted + item.historicos_upserted,
        fatura_itens_upserted: sum.fatura_itens_upserted + item.fatura_itens_upserted,
        fatura_empenhos_upserted: sum.fatura_empenhos_upserted + item.fatura_empenhos_upserted,
        arquivos_compras_upserted: sum.arquivos_compras_upserted + item.arquivos_compras_upserted,
        recursos_complementares_upserted: sum.recursos_complementares_upserted + item.recursos_complementares_upserted,
        derived_active_contracts: sum.derived_active_contracts + item.derived_active_contracts,
        derived_inactive_contracts: sum.derived_inactive_contracts + item.derived_inactive_contracts,
      }),
      {
        contratos_ativos: 0,
        contratos_inativos: 0,
        contratos_upserted: 0,
        empenhos_upserted: 0,
        faturas_upserted: 0,
        itens_upserted: 0,
        historicos_upserted: 0,
        fatura_itens_upserted: 0,
        fatura_empenhos_upserted: 0,
        arquivos_compras_upserted: 0,
        recursos_complementares_upserted: 0,
        derived_active_contracts: 0,
        derived_inactive_contracts: 0,
      },
    );

    return jsonResponse({
      status: errors.length === 0 ? 'processed' : results.length > 0 ? 'partial_success' : 'error',
      unidadeCodigos,
      results,
      errors: errors.length > 0 ? errors : undefined,
      totals,
    });
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }

    console.error('sync-contratos-comprasnet', error);
    return jsonResponse(
      {
        error: errorToMessage(error) || 'Falha inesperada ao sincronizar contratos do Comprasnet.',
      },
      500,
    );
  }
});
