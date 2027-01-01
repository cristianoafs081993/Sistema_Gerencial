import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

import { DEFAULT_PNCP_UASGS } from '../../../src/lib/licitacoesPncp.ts';
import {
  asRecord,
  buildAtaKey,
  buildVigenciaWindows,
  descricaoContemTermos,
  extractAdesaoItemFromUnidades,
  filtrarCaronaFederal,
  firstString,
  isAtaVigente,
  mapAtaCaronaItem,
  normalizeEsferaCodigo,
  pickRotationUasgs,
  unidadePertenceAoFornecedor,
  mapAtaRegistroPreco,
  mapAtaRegistroPrecoAdesao,
  mapAtaRegistroPrecoItem,
  mapAtaRegistroPrecoUnidade,
  normalizeAtaUasg,
  ordenarPorSaldoMaisAntigo,
  type AtaCaronaItem,
  type AtaRegistroPrecoPayload,
  type AtaRegistroPrecoRaw,
  type EsferaCodigo,
} from '../../../src/lib/atasRegistroPrecos.ts';
import { criarRitmoConsultas, PrazoEsgotadoError } from '../../../src/lib/limiteConsultas.ts';

const COMPRAS_DADOS_ABERTOS_BASE = 'https://dadosabertos.compras.gov.br';
const PNCP_API_BASE = 'https://pncp.gov.br/api/pncp/v1';
const BROWSER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const DEFAULT_PAGE_SIZE = 10;
/** Carona consulta o pais todo: com paginas de 10, um codigo generico passa de 50 chamadas e a API responde 429. */
const CARONA_PAGE_SIZE = 500;
const CARONA_DEADLINE_MS = 40000;
const CARONA_MAX_ITENS = 200;
const ESFERA_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const ESFERA_LOOKUP_TIMEOUT_MS = 8000;
const DEFAULT_LOOKBACK_DAYS = 364;
const PAGE_TIMEOUT_MS = 25000;
const DETAIL_TIMEOUT_MS = 12000;
/** Paginas de 10 custavam 27 consultas so para listar os itens da maior UASG. */
const ITENS_PAGE_SIZE = 500;
/** Ultima consulta comeca ate aqui; sobra tempo para ela terminar e para gravar antes do limite da function. */
const SYNC_DEADLINE_MS = 105000;
/** Rotacao: com tempo sobrando, rele saldos de outras UASGs lidos ha mais tempo que isto. */
const SALDO_ANTIGO_MS = 6 * 60 * 60 * 1000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-atas-rp-sync-secret',
};

type SupabaseClient = ReturnType<typeof createClient>;
type Ritmo = ReturnType<typeof criarRitmoConsultas>;
type ItemSaldo = Pick<ReturnType<typeof mapAtaRegistroPrecoItem>, 'item_key' | 'ata_key' | 'numero_ata' | 'unidade_gerenciadora_codigo' | 'numero_item' | 'fornecedor_ni'>;

type SyncRequest = {
  unidadeCodigo?: string;
  unidadeCodigos?: string[];
  dataInicial?: string;
  dataFinal?: string;
  source?: string;
  objetoBusca?: string;
  numeroAta?: string;
  includeDetalhes?: boolean;
  includeParticipantes?: boolean;
  includeAdesoes?: boolean;
  adesaoUnidadeCodigos?: string[];
  /** sync (padrao), rotate (cron: UASGs com sincronizacao mais antiga), carona (busca por codigo CATMAT/CATSER) ou adesao-item (consulta pontual de aceitaAdesao/qtdLimiteAdesao/saldoAdesoes). */
  mode?: 'sync' | 'rotate' | 'carona' | 'adesao-item';
  /** Modo rotate: quantas UASGs processar por chamada. */
  batchSize?: number;
  /** Ignora atas com vigencia final no passado antes de buscar itens e unidades. */
  apenasVigentes?: boolean;
  /** Busca janelas de vigencia inicial dos ultimos 2 anos (a API limita cada consulta a 365 dias). */
  janelaDoisAnos?: boolean;
  /** Modo carona: codigos de item (CATMAT/CATSER). */
  codigoItens?: string[];
  /** Modo carona: palavras que precisam aparecer na descricao (codigos genericos cobrem itens muito diferentes). */
  termos?: string[];
  /** Modo adesao-item: dados do item para consulta pontual em /modulo-arp/3_consultarUnidadesItem. */
  unidadeGerenciadora?: string;
  numeroItem?: string;
  fornecedorNi?: string | null;
};

type ComprasPage = {
  resultado?: AtaRegistroPrecoRaw[];
  totalPaginas?: number;
  paginasRestantes?: number;
};

type AtaWithItems = {
  ata: AtaRegistroPrecoPayload;
  items: ReturnType<typeof mapAtaRegistroPrecoItem>[];
};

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

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`A variavel ${name} precisa estar configurada no ambiente do Supabase.`);
  return value;
}

function assertOptionalSharedSecret(request: Request) {
  const expectedSecret = Deno.env.get('ATAS_RP_SYNC_SECRET');
  if (!expectedSecret) return;

  const providedSecret = request.headers.get('x-atas-rp-sync-secret');
  if (!providedSecret || providedSecret !== expectedSecret) {
    throw new Response(JSON.stringify({ error: 'Segredo de sincronizacao ausente ou invalido.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

function isoDateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

function defaultDateRange() {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - DEFAULT_LOOKBACK_DAYS);
  return {
    dataInicial: isoDateOnly(start),
    dataFinal: isoDateOnly(end),
  };
}

function normalizeDateInput(value: string) {
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) throw new Error(`Data invalida: ${value}`);
  return isoDateOnly(parsed);
}

function normalizeUnidadeCodigos(body: SyncRequest) {
  const configured = Deno.env.get('ATAS_RP_UASGS')
    ?.split(',')
    .map((value) => normalizeAtaUasg(value))
    .filter(Boolean) as string[] | undefined;

  const requested = body.unidadeCodigos?.length
    ? body.unidadeCodigos
    : body.unidadeCodigo
      ? [body.unidadeCodigo]
      : configured?.length
        ? configured
        : DEFAULT_PNCP_UASGS;

  return Array.from(new Set((requested ?? []).map((value) => normalizeAtaUasg(value)).filter(Boolean) as string[]));
}

function normalizeAdesaoUnidadeCodigos(body: SyncRequest, fallbackUnidadeCodigos: string[]) {
  const requested = body.adesaoUnidadeCodigos?.length ? body.adesaoUnidadeCodigos : fallbackUnidadeCodigos;
  return Array.from(new Set(requested.map((value) => normalizeAtaUasg(value)).filter(Boolean) as string[]));
}

function normalizeSearchText(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function matchesObjetoBusca(ata: AtaRegistroPrecoPayload, objetoBusca?: string) {
  const needle = normalizeSearchText(objetoBusca);
  if (!needle) return true;
  return normalizeSearchText(ata.objeto).includes(needle)
    || normalizeSearchText(ata.raw_data).includes(needle);
}

async function fetchWithTimeout(url: string, timeoutMs = PAGE_TIMEOUT_MS, extraHeaders: Record<string, string> = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { Accept: 'application/json', ...extraHeaders },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson<T>(url: string, timeoutMs = PAGE_TIMEOUT_MS, extraHeaders: Record<string, string> = {}): Promise<T | null> {
  const response = await fetchWithTimeout(url, timeoutMs, extraHeaders);
  if (response.status === 204) return null;
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`API ${response.status} em ${url}: ${body.slice(0, 300)}`);
  }
  return response.json() as Promise<T>;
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

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
  return chunks;
}

async function upsertInChunks(supabase: SupabaseClient, table: string, rows: Record<string, unknown>[], onConflict: string) {
  let count = 0;
  for (const rowChunk of chunk(rows, 500)) {
    const { error } = await supabase.from(table).upsert(rowChunk, { onConflict });
    if (error) throw error;
    count += rowChunk.length;
  }
  return count;
}

async function collectComprasPages(ritmo: Ritmo, path: string, params: Record<string, string>, timeoutMs = PAGE_TIMEOUT_MS, pageSize = DEFAULT_PAGE_SIZE) {
  const collected: AtaRegistroPrecoRaw[] = [];
  let pagina = 1;
  let totalPaginas = 1;

  do {
    const search = new URLSearchParams({
      ...params,
      pagina: String(pagina),
      tamanhoPagina: String(pageSize),
    });
    const page = await ritmo(() => fetchJson<ComprasPage>(`${COMPRAS_DADOS_ABERTOS_BASE}${path}?${search.toString()}`, timeoutMs));
    const rows = page?.resultado ?? [];
    collected.push(...rows);
    totalPaginas = page?.totalPaginas ?? (page?.paginasRestantes ? pagina + page.paginasRestantes : pagina);
    pagina += 1;
  } while (pagina <= totalPaginas);

  return collected;
}

async function fetchAtasGerenciadas(ritmo: Ritmo, unidadeCodigo: string, dataInicial: string, dataFinal: string, numeroAta?: string | null) {
  const params: Record<string, string> = {
    codigoUnidadeGerenciadora: unidadeCodigo,
    dataVigenciaInicialMin: dataInicial,
    dataVigenciaInicialMax: dataFinal,
  };
  if (numeroAta) params.numeroAtaRegistroPreco = numeroAta;
  return collectComprasPages(ritmo, '/modulo-arp/1_consultarARP', params);
}

async function fetchAtaItems(ritmo: Ritmo, unidadeGerenciadoraCodigo: string, dataInicial: string, dataFinal: string, numeroAta?: string | null) {
  const params: Record<string, string> = {
    codigoUnidadeGerenciadora: unidadeGerenciadoraCodigo,
    dataVigenciaInicialMin: dataInicial,
    dataVigenciaInicialMax: dataFinal,
  };
  if (numeroAta) params.numeroAtaRegistroPreco = numeroAta;
  return collectComprasPages(ritmo, '/modulo-arp/2_consultarARPItem', params, PAGE_TIMEOUT_MS, ITENS_PAGE_SIZE);
}

async function fetchUnidadesItem(ritmo: Ritmo, item: { numero_ata: string; unidade_gerenciadora_codigo: string; numero_item: string }) {
  return collectComprasPages(ritmo, '/modulo-arp/3_consultarUnidadesItem', {
    numeroAta: item.numero_ata,
    unidadeGerenciadora: item.unidade_gerenciadora_codigo,
    numeroItem: item.numero_item,
  }, DETAIL_TIMEOUT_MS);
}

async function fetchAdesoesItem(ritmo: Ritmo, item: { numero_ata: string; unidade_gerenciadora_codigo: string; numero_item: string }, unidadeCodigo: string) {
  return collectComprasPages(ritmo, '/modulo-arp/5_consultarAdesoesItem', {
    numeroAta: item.numero_ata,
    unidadeGerenciadora: item.unidade_gerenciadora_codigo,
    numeroItem: item.numero_item,
    unidade: unidadeCodigo,
  }, DETAIL_TIMEOUT_MS);
}

/** Le todas as paginas de uma consulta ao banco (o PostgREST devolve no maximo 1000 linhas por vez). */
async function selectAll<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

/** Itens das atas vigentes ja gravados e quando o saldo de cada um foi lido pela ultima vez. */
async function loadSaldosGravados(supabase: SupabaseClient) {
  const atas = await selectAll<{ ata_key: string }>((from, to) => supabase
    .from('atas_registro_precos').select('ata_key').gte('data_vigencia_final', isoDateOnly(new Date())).order('ata_key').range(from, to));
  const itens: ItemSaldo[] = [];
  const lidoEm = new Map<string, string>();
  for (const keys of chunk(atas.map((ata) => ata.ata_key), 50)) {
    itens.push(...await selectAll<ItemSaldo>((from, to) => supabase
      .from('atas_registro_precos_itens')
      .select('item_key,ata_key,numero_ata,unidade_gerenciadora_codigo,numero_item,fornecedor_ni')
      .in('ata_key', keys).order('item_key').range(from, to)));
    const unidades = await selectAll<{ item_key: string; updated_at: string }>((from, to) => supabase
      .from('atas_registro_precos_unidades').select('item_key,updated_at').in('ata_key', keys).order('unidade_item_key').range(from, to));
    for (const { item_key, updated_at } of unidades) {
      const anterior = lidoEm.get(item_key);
      if (!anterior || updated_at > anterior) lidoEm.set(item_key, updated_at);
    }
  }
  return { itens, lidoEm };
}

async function runSync(supabase: SupabaseClient, body: SyncRequest) {
  const ritmo = criarRitmoConsultas({ prazo: Date.now() + SYNC_DEADLINE_MS });
  const defaults = defaultDateRange();
  const dataInicial = normalizeDateInput(body.dataInicial ?? defaults.dataInicial);
  const dataFinal = normalizeDateInput(body.dataFinal ?? defaults.dataFinal);
  const unidadeCodigos = normalizeUnidadeCodigos(body);
  const adesaoUnidadeCodigos = normalizeAdesaoUnidadeCodigos(body, unidadeCodigos);
  const includeDetalhes = body.includeDetalhes === true;
  const includeParticipantes = includeDetalhes || body.includeParticipantes === true;
  const includeAdesoes = includeDetalhes || body.includeAdesoes === true;
  const numeroAta = body.numeroAta?.trim() || undefined;
  const apenasVigentes = body.apenasVigentes === true;
  const windows = body.janelaDoisAnos ? buildVigenciaWindows(new Date(), 2) : [{ dataInicial, dataFinal }];
  const errors: Array<{ scope: string; message: string }> = [];

  const { data: runInsert, error: runInsertError } = await supabase
    .from('atas_registro_precos_sync_runs')
    .insert({
      unidade_codigos: unidadeCodigos,
      data_inicial: dataInicial,
      data_final: dataFinal,
      details: {
        source: body.source ?? 'manual',
        includeDetalhes,
        includeParticipantes,
        includeAdesoes,
        adesaoUnidadeCodigos,
        numeroAta: numeroAta ?? null,
        objetoBusca: body.objetoBusca?.trim() || null,
        mode: body.mode ?? 'sync',
        apenasVigentes,
        windows,
      },
    })
    .select('id')
    .single();

  if (runInsertError) throw runInsertError;
  const runId = String(runInsert.id);

  try {
    const atasByKey = new Map<string, AtaRegistroPrecoPayload>();
    const detailOnlyAtaKeys = new Set<string>();
    const itemsByKey = new Map<string, ReturnType<typeof mapAtaRegistroPrecoItem>>();
    const unidadesByKey = new Map<string, ReturnType<typeof mapAtaRegistroPrecoUnidade>>();
    const adesoesByKey = new Map<string, ReturnType<typeof mapAtaRegistroPrecoAdesao>>();

    for (const unidadeCodigo of unidadeCodigos) {
      if (includeDetalhes && numeroAta) {
        const ata = mapAtaRegistroPreco({
          codigoUnidadeGerenciadora: unidadeCodigo,
          numeroAtaRegistroPreco: numeroAta,
          dataVigenciaInicial: dataInicial,
          dataVigenciaFinal: dataFinal,
        });
        atasByKey.set(ata.ata_key, ata);
        detailOnlyAtaKeys.add(ata.ata_key);
        continue;
      }

      try {
        const rawAtas: AtaRegistroPrecoRaw[] = [];
        for (const window of windows) {
          rawAtas.push(...await fetchAtasGerenciadas(ritmo, unidadeCodigo, window.dataInicial, window.dataFinal, numeroAta));
        }
        for (const rawAta of rawAtas) {
          const ata = mapAtaRegistroPreco(rawAta);
          if (numeroAta && ata.numero_ata !== numeroAta) continue;
          if (apenasVigentes && !isAtaVigente(ata.data_vigencia_final)) continue;
          if (asRecord(rawAta).ataExcluido === true) continue;
          if (matchesObjetoBusca(ata, body.objetoBusca)) atasByKey.set(ata.ata_key, ata);
        }
      } catch (error) {
        errors.push({ scope: `${unidadeCodigo}:atas`, message: errorToMessage(error) });
      }
    }

    const atas = Array.from(atasByKey.values());
    let itensPendentes = 0;
    let saldosDeOutrasUasgs = 0;
    if (includeParticipantes || includeAdesoes) {
      await mapWithConcurrency(unidadeCodigos, async (unidadeCodigo) => {
        try {
          const rawItems: AtaRegistroPrecoRaw[] = [];
          for (const window of windows) {
            rawItems.push(...await fetchAtaItems(ritmo, unidadeCodigo, window.dataInicial, window.dataFinal, numeroAta));
          }
          for (const rawItem of rawItems) {
            const raw = asRecord(rawItem);
            if (raw.itemExcluido === true) continue;
            const rawNumAta = firstString(raw, ['numeroAtaRegistroPreco', 'numeroAta', 'numero_ata']);
            if (!rawNumAta) continue;

            const targetAtaKey = buildAtaKey(unidadeCodigo, rawNumAta);
            const parentAta = atasByKey.get(targetAtaKey);
            if (!parentAta) continue;

            const rawIdCompra = firstString(raw, ['idCompra', 'id_compra']);
            const ataIdCompra = firstString(parentAta.raw_data, ['idCompra', 'id_compra']);
            if (rawIdCompra && ataIdCompra && rawIdCompra !== ataIdCompra) continue;

            const rawPncpAta = firstString(raw, ['numeroControlePncpAta', 'numeroControlePncp']);
            const ataPncpAta = firstString(parentAta.raw_data, ['numeroControlePncpAta', 'numeroControlePncp']);
            if (rawPncpAta && ataPncpAta && rawPncpAta !== ataPncpAta) continue;

            const rawNumCompra = firstString(raw, ['numeroCompra', 'numero_compra']);
            if (rawNumCompra && parentAta.numero_compra && rawNumCompra !== parentAta.numero_compra) continue;

            try {
              const mappedItem = mapAtaRegistroPrecoItem(rawItem, parentAta);
              itemsByKey.set(mappedItem.item_key, mappedItem);
            } catch {
              // Ignora item divergente
            }
          }
        } catch (error) {
          errors.push({ scope: `${unidadeCodigo}:itens`, message: errorToMessage(error) });
        }
      }, 3);

      // So muda a ordem da leitura: se a consulta ao banco falhar, segue a ordem da API.
      const gravados = await loadSaldosGravados(supabase).catch((error) => {
        errors.push({ scope: 'saldos-gravados', message: errorToMessage(error) });
        return { itens: [] as ItemSaldo[], lidoEm: new Map<string, string>() };
      });
      const itensDaRodada = ordenarPorSaldoMaisAntigo<ItemSaldo>(Array.from(itemsByKey.values()), gravados.lidoEm);
      const limiteAntigo = Date.now() - SALDO_ANTIGO_MS;
      const itensDeOutras = body.mode === 'rotate'
        ? ordenarPorSaldoMaisAntigo(gravados.itens.filter((item) => !itemsByKey.has(item.item_key)
          && !unidadeCodigos.includes(item.unidade_gerenciadora_codigo)
          && !(Date.parse(gravados.lidoEm.get(item.item_key) ?? '') > limiteAntigo)), gravados.lidoEm)
        : [];
      const outrasKeys = new Set(itensDeOutras.map((item) => item.item_key));

      await mapWithConcurrency([...itensDaRodada, ...itensDeOutras], async (item) => {
        const deOutraUasg = outrasKeys.has(item.item_key);
        if (includeParticipantes) {
          try {
            const rawUnidades = await fetchUnidadesItem(ritmo, item);
            for (const rawUnidade of rawUnidades) {
              if (!unidadePertenceAoFornecedor(rawUnidade, item.fornecedor_ni)) continue;
              const unidade = mapAtaRegistroPrecoUnidade(rawUnidade, item);
              unidadesByKey.set(unidade.unidade_item_key, unidade);
            }
            if (deOutraUasg) saldosDeOutrasUasgs += 1;
          } catch (error) {
            // Sem tempo nesta rodada: o item segue o mais antigo e abre a proxima. Nao e falha.
            if (error instanceof PrazoEsgotadoError) {
              if (!deOutraUasg) itensPendentes += 1;
              return;
            }
            errors.push({ scope: `${item.item_key}:unidades`, message: errorToMessage(error) });
          }
        }

        if (includeAdesoes && !deOutraUasg) {
          for (const unidadeCodigo of adesaoUnidadeCodigos) {
            try {
              const rawAdesoes = await fetchAdesoesItem(ritmo, item, unidadeCodigo);
              for (const rawAdesao of rawAdesoes) {
                const adesao = mapAtaRegistroPrecoAdesao(rawAdesao, item);
                adesoesByKey.set(adesao.adesao_key, adesao);
              }
            } catch (error) {
              errors.push({ scope: `${item.item_key}:adesoes:${unidadeCodigo}`, message: errorToMessage(error) });
            }
          }
        }
      }, 4);
    }

    const ataRows = atas
      .filter((ata) => !detailOnlyAtaKeys.has(ata.ata_key))
      .map((ata) => ({ ...ata, sync_run_id: runId }));
    const upsertedAtas = ataRows.length
      ? await upsertInChunks(supabase, 'atas_registro_precos', ataRows as Record<string, unknown>[], 'ata_key')
      : 0;
    const upsertedItems = itemsByKey.size
      ? await upsertInChunks(supabase, 'atas_registro_precos_itens', Array.from(itemsByKey.values()) as unknown as Record<string, unknown>[], 'item_key')
      : 0;
    const upsertedUnidades = unidadesByKey.size
      ? await upsertInChunks(supabase, 'atas_registro_precos_unidades', Array.from(unidadesByKey.values()) as unknown as Record<string, unknown>[], 'unidade_item_key')
      : 0;
    const upsertedAdesoes = adesoesByKey.size
      ? await upsertInChunks(supabase, 'atas_registro_precos_adesoes', Array.from(adesoesByKey.values()) as unknown as Record<string, unknown>[], 'adesao_key')
      : 0;

    const totalUpserted = upsertedAtas + upsertedItems + upsertedUnidades + upsertedAdesoes;
    const status = errors.length > 0 ? (totalUpserted > 0 ? 'partial_success' : 'error') : 'success';

    const { error: finishError } = await supabase
      .from('atas_registro_precos_sync_runs')
      .update({
        finished_at: new Date().toISOString(),
        status,
        total_fetched: atas.length + itemsByKey.size + unidadesByKey.size + adesoesByKey.size,
        total_upserted: totalUpserted,
        error_message: errors.length ? `${errors.length} escopo(s) com falha.` : null,
        details: {
          source: body.source ?? 'manual',
          includeDetalhes,
          includeParticipantes,
          includeAdesoes,
          adesaoUnidadeCodigos,
          numeroAta: numeroAta ?? null,
          objetoBusca: body.objetoBusca?.trim() || null,
          mode: body.mode ?? 'sync',
          apenasVigentes,
          windows,
          errors,
          itensPendentes,
          saldosDeOutrasUasgs,
          counts: {
            atas: atas.length,
            itens: itemsByKey.size,
            unidades: unidadesByKey.size,
            adesoes: adesoesByKey.size,
          },
        },
      })
      .eq('id', runId);

    if (finishError) throw finishError;

    return {
      runId,
      status,
      fetched: atas.length + itemsByKey.size + unidadesByKey.size + adesoesByKey.size,
      upserted: totalUpserted,
      counts: {
        atas: atas.length,
        itens: itemsByKey.size,
        unidades: unidadesByKey.size,
        adesoes: adesoesByKey.size,
      },
      errors,
    };
  } catch (error) {
    await supabase
      .from('atas_registro_precos_sync_runs')
      .update({
        finished_at: new Date().toISOString(),
        status: 'error',
        error_message: errorToMessage(error),
        details: {
          source: body.source ?? 'manual',
          errors,
        },
      })
      .eq('id', runId);
    throw error;
  }
}

/** Entrega cada pagina assim que chega: se uma pagina seguinte falhar, o que ja veio continua valendo. */
async function forEachItensPorCodigo(
  codigoItem: string,
  dataInicial: string,
  dataFinal: string,
  deadline: number,
  onRows: (rows: AtaRegistroPrecoRaw[]) => void,
) {
  let pagina = 1;
  let totalPaginas = 1;
  do {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('Tempo maximo da consulta de carona atingido.');
    const search = new URLSearchParams({
      codigoItem,
      dataVigenciaInicialMin: dataInicial,
      dataVigenciaInicialMax: dataFinal,
      pagina: String(pagina),
      tamanhoPagina: String(CARONA_PAGE_SIZE),
    });
    const page = await fetchJson<ComprasPage>(
      `${COMPRAS_DADOS_ABERTOS_BASE}/modulo-arp/2_consultarARPItem?${search.toString()}`,
      Math.min(PAGE_TIMEOUT_MS, remaining),
    );
    onRows(page?.resultado ?? []);
    totalPaginas = page?.totalPaginas ?? (page?.paginasRestantes ? pagina + page.paginasRestantes : pagina);
    pagina += 1;
  } while (pagina <= totalPaginas);
}

type EsferaCacheEntry = { esfera: EsferaCodigo; expiresAt: number };
const esferaByCnpjCache = new Map<string, EsferaCacheEntry>();
const esferaByUasgCache = new Map<string, EsferaCacheEntry>();
const esferaByCodigoOrgaoCache = new Map<string, EsferaCacheEntry>();

function readEsferaCache(cache: Map<string, EsferaCacheEntry>, key: string | null | undefined): EsferaCodigo | null {
  if (!key) return null;
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.esfera;
}

function writeEsferaCache(
  esfera: EsferaCodigo,
  keys: { cnpj?: string | null; uasg?: string | null; codigoOrgao?: string | null },
) {
  const entry: EsferaCacheEntry = { esfera, expiresAt: Date.now() + ESFERA_CACHE_TTL_MS };
  if (keys.cnpj) esferaByCnpjCache.set(keys.cnpj, entry);
  if (keys.uasg) esferaByUasgCache.set(keys.uasg, entry);
  if (keys.codigoOrgao) esferaByCodigoOrgaoCache.set(keys.codigoOrgao, entry);
}

/**
 * Resolve a esfera oficial ('F' | 'E' | 'M' | 'D') do orgao gerenciador da ata de carona.
 * Usa estritamente fontes oficiais (Compras.gov.br /modulo-uasg e fallback PNCP /orgaos/{cnpj})
 * para cumprir o art. 86, paragrafo 8o, da Lei 14.133/2021 (vedacao a atas estaduais/municipais/distritais).
 */
async function resolveEsferaOrgao(
  cnpj: string | null | undefined,
  uasg: string,
  deadline: number,
): Promise<EsferaCodigo | null> {
  const cached = readEsferaCache(esferaByCnpjCache, cnpj) ?? readEsferaCache(esferaByUasgCache, uasg);
  if (cached) return cached;

  const remaining = () => deadline - Date.now();
  if (remaining() <= 1500) return null;

  // 1. Consulta direta por CNPJ no cadastro oficial de orgaos do Compras.gov.br
  if (cnpj) {
    try {
      const search = new URLSearchParams({
        statusOrgao: 'true',
        cnpjCpfOrgao: cnpj,
        pagina: '1',
        tamanhoPagina: '10',
      });
      const page = await fetchJson<ComprasPage>(
        `${COMPRAS_DADOS_ABERTOS_BASE}/modulo-uasg/2_consultarOrgao?${search.toString()}`,
        Math.min(ESFERA_LOOKUP_TIMEOUT_MS, remaining()),
      );
      const first = asRecord(page?.resultado?.[0]);
      const esfera = normalizeEsferaCodigo(first.esfera);
      if (esfera) {
        writeEsferaCache(esfera, { cnpj, uasg, codigoOrgao: firstString(first, ['codigoOrgao']) });
        return esfera;
      }
    } catch {
      // Segue para fallback por UASG/PNCP sem cachear falha transitoria.
    }
  }

  if (remaining() <= 1500) return null;

  // 2. Fallback por UASG -> codigoOrgao -> 2_consultarOrgao (resolve CNPJs de filiais como bases das Forcas Armadas)
  try {
    const uasgSearch = new URLSearchParams({
      statusUasg: 'true',
      codigoUasg: uasg,
      pagina: '1',
      tamanhoPagina: '10',
    });
    const uasgPage = await fetchJson<ComprasPage>(
      `${COMPRAS_DADOS_ABERTOS_BASE}/modulo-uasg/1_consultarUasg?${uasgSearch.toString()}`,
      Math.min(ESFERA_LOOKUP_TIMEOUT_MS, remaining()),
    );
    const uasgRow = asRecord(uasgPage?.resultado?.[0]);
    const codigoOrgao = firstString(uasgRow, ['codigoOrgao']);
    if (codigoOrgao) {
      const cachedByOrgao = readEsferaCache(esferaByCodigoOrgaoCache, codigoOrgao);
      if (cachedByOrgao) {
        writeEsferaCache(cachedByOrgao, { cnpj, uasg, codigoOrgao });
        return cachedByOrgao;
      }
      if (remaining() > 1500) {
        const orgaoSearch = new URLSearchParams({
          statusOrgao: 'true',
          codigoOrgao,
          pagina: '1',
          tamanhoPagina: '10',
        });
        const orgaoPage = await fetchJson<ComprasPage>(
          `${COMPRAS_DADOS_ABERTOS_BASE}/modulo-uasg/2_consultarOrgao?${orgaoSearch.toString()}`,
          Math.min(ESFERA_LOOKUP_TIMEOUT_MS, remaining()),
        );
        const orgaoRow = asRecord(orgaoPage?.resultado?.[0]);
        const esfera = normalizeEsferaCodigo(orgaoRow.esfera);
        if (esfera) {
          writeEsferaCache(esfera, { cnpj, uasg, codigoOrgao });
          return esfera;
        }
      }
    }
  } catch {
    // Segue para fallback PNCP se houver CNPJ.
  }

  // 3. Fallback final no cadastro oficial de orgaos do PNCP (esferaId: F/E/M/D)
  if (cnpj && remaining() > 2000) {
    try {
      const pncpOrgao = await fetchJson<Record<string, unknown>>(
        `${PNCP_API_BASE}/orgaos/${encodeURIComponent(cnpj)}`,
        Math.min(ESFERA_LOOKUP_TIMEOUT_MS, remaining()),
        { 'User-Agent': BROWSER_USER_AGENT },
      );
      const esfera = normalizeEsferaCodigo(pncpOrgao?.esferaId);
      if (esfera) {
        writeEsferaCache(esfera, { cnpj, uasg });
        return esfera;
      }
    } catch {
      // Sem confirmacao oficial de esfera: item sera descartado do retorno federal.
    }
  }

  return null;
}

function caronaOrgaoKey(item: AtaCaronaItem): string {
  return item.orgaoGerenciadorCnpj ? `cnpj:${item.orgaoGerenciadorCnpj}` : `uasg:${item.unidadeGerenciadoraCodigo}`;
}

async function runCarona(body: SyncRequest) {
  const codigos = Array.from(new Set((body.codigoItens ?? [])
    .map((value) => String(value ?? '').replace(/\D/g, ''))
    .filter(Boolean))).slice(0, 5);
  if (codigos.length === 0) throw new Error('Informe ao menos um codigo de item (CATMAT/CATSER).');

  const termos = (Array.isArray(body.termos) ? body.termos : [])
    .map((value) => String(value ?? '').trim())
    .filter(Boolean)
    .slice(0, 5);
  const deadline = Date.now() + CARONA_DEADLINE_MS;
  const windows = buildVigenciaWindows(new Date(), 2);
  const errors: Array<{ scope: string; message: string }> = [];
  const byKey = new Map<string, AtaCaronaItem>();

  await mapWithConcurrency(codigos.flatMap((codigo) => windows.map((window) => ({ codigo, window }))), async ({ codigo, window }) => {
    try {
      await forEachItensPorCodigo(codigo, window.dataInicial, window.dataFinal, deadline, (rows) => {
        for (const row of rows) {
          const item = mapAtaCaronaItem(row);
          if (!item || !item.vigente || !descricaoContemTermos(item.descricaoItem, termos)) continue;
          byKey.set(item.chave, item);
        }
      });
    } catch (error) {
      errors.push({ scope: `${codigo}:${window.dataInicial}`, message: errorToMessage(error) });
    }
  }, 4);

  const candidatosOrdenados = Array.from(byKey.values())
    .sort((a, b) => (a.valorUnitario ?? Number.POSITIVE_INFINITY) - (b.valorUnitario ?? Number.POSITIVE_INFINITY));

  // Deduplica orgaos na ordem dos itens mais baratos e resolve a esfera em lotes ate reunir 200 itens federais.
  const orgaosUnicos: Array<{ key: string; cnpj: string | null; uasg: string }> = [];
  const orgaosVistos = new Set<string>();
  const contagemPorOrgao = new Map<string, number>();
  for (const item of candidatosOrdenados) {
    const key = caronaOrgaoKey(item);
    contagemPorOrgao.set(key, (contagemPorOrgao.get(key) ?? 0) + 1);
    if (!orgaosVistos.has(key)) {
      orgaosVistos.add(key);
      orgaosUnicos.push({
        key,
        cnpj: item.orgaoGerenciadorCnpj ?? null,
        uasg: item.unidadeGerenciadoraCodigo,
      });
    }
  }

  const esferaPorOrgao = new Map<string, EsferaCodigo | null>();
  let federaisConfirmados = 0;
  for (const lote of chunk(orgaosUnicos, 40)) {
    if (federaisConfirmados >= CARONA_MAX_ITENS || deadline - Date.now() <= 2000) break;
    await mapWithConcurrency(lote, async (orgao) => {
      const esfera = await resolveEsferaOrgao(orgao.cnpj, orgao.uasg, deadline);
      esferaPorOrgao.set(orgao.key, esfera);
    }, 8);
    for (const orgao of lote) {
      if (esferaPorOrgao.get(orgao.key) === 'F') {
        federaisConfirmados += contagemPorOrgao.get(orgao.key) ?? 0;
      }
    }
  }

  const itens = filtrarCaronaFederal(
    candidatosOrdenados,
    (item) => esferaPorOrgao.get(caronaOrgaoKey(item)) ?? null,
  ).slice(0, CARONA_MAX_ITENS);

  return { codigos, itens, errors, esferaFiltro: 'F' };
}

async function runAdesaoItem(body: SyncRequest) {
  const numeroAta = String(body.numeroAta ?? '').trim();
  const unidadeGerenciadora = normalizeAtaUasg(body.unidadeGerenciadora ?? body.unidadeCodigo);
  const numeroItem = String(body.numeroItem ?? '').trim();
  if (!numeroAta || !unidadeGerenciadora || !numeroItem) {
    throw new Error('Informe numeroAta, unidadeGerenciadora e numeroItem para consultar adesao.');
  }

  const search = new URLSearchParams({
    numeroAta,
    unidadeGerenciadora,
    numeroItem,
    pagina: '1',
    tamanhoPagina: String(DEFAULT_PAGE_SIZE),
  });
  const page = await fetchJson<ComprasPage>(
    `${COMPRAS_DADOS_ABERTOS_BASE}/modulo-arp/3_consultarUnidadesItem?${search.toString()}`,
    DETAIL_TIMEOUT_MS,
  );
  return extractAdesaoItemFromUnidades(page?.resultado ?? [], body.fornecedorNi);
}

async function runRotate(supabase: SupabaseClient, body: SyncRequest) {
  const batchSize = Math.min(Math.max(Number(body.batchSize ?? 1) || 1, 1), 5);
  const since = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('atas_registro_precos_sync_runs')
    .select('started_at,status,unidade_codigos')
    .gte('started_at', since)
    .in('status', ['success', 'partial_success'])
    .eq('details->>mode', 'rotate');
  if (error) throw error;

  const unidades = pickRotationUasgs(DEFAULT_PNCP_UASGS, (data ?? []) as Array<{ started_at: string; unidade_codigos: string[] }>, batchSize);
  return runSync(supabase, {
    ...body,
    mode: 'rotate',
    unidadeCodigos: unidades,
    includeParticipantes: true,
    includeAdesoes: false,
    apenasVigentes: true,
    janelaDoisAnos: true,
  });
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
    assertOptionalSharedSecret(request);
    const body = await request.json().catch(() => ({})) as SyncRequest;
    const supabase = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    if (body.mode === 'adesao-item') return jsonResponse(await runAdesaoItem(body));
    if (body.mode === 'carona') return jsonResponse(await runCarona(body));
    if (body.mode === 'rotate') return jsonResponse(await runRotate(supabase, body));
    return jsonResponse(await runSync(supabase, body));
  } catch (error) {
    if (error instanceof Response) return error;
    return jsonResponse({ error: errorToMessage(error) }, 500);
  }
});
