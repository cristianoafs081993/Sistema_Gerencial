import {
  MODALIDADE_DISPENSA,
  MODALIDADE_INEXIGIBILIDADE,
  buildDossieFornecedor,
  calcularFracionamentoArt75,
  mapContratacao14133,
  mapItemContratacao14133,
  mapResultadoContratacao14133,
  normalizeDocumentNumber,
  splitIsoDateWindows,
  type Contratacao14133,
  type ContratacaoRaw,
  type ItemContratacao14133,
  type ResultadoContratacao14133,
} from '../../../src/lib/contratacoes14133.ts';

const COMPRAS_API_BASE = 'https://dadosabertos.compras.gov.br';
const PNCP_API_BASE = 'https://pncp.gov.br/api/pncp/v1/orgaos';
const IFRN_CNPJ = '10877412000168';
const FETCH_TIMEOUT_MS = 22_000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type ProxyRequest = {
  action?: 'listar' | 'fracionamento' | 'itens-compra' | 'dossie-fornecedor';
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
  // itens-compra
  orgaoCnpj?: string;
  anoCompra?: number;
  sequencialCompra?: number;
  idCompra?: string;
  numeroControlePncp?: string;
  dataPublicacaoPncp?: string;
  // dossie-fornecedor
  niFornecedor?: string;
};

type ComprasPagedResponse = {
  resultado?: ContratacaoRaw[];
  totalRegistros?: number;
  totalPaginas?: number;
  paginasRestantes?: number;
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

function errorToMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function resolveYearRange(ano: number, customStart?: string, customEnd?: string): { dataInicial: string; dataFinal: string } {
  const start = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : `${ano}-01-01`;
  const today = todayIsoDate();
  const defaultEnd = ano === new Date().getUTCFullYear() ? today : `${ano}-12-31`;
  const end = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : defaultEnd;
  return start <= end ? { dataInicial: start, dataFinal: end } : { dataInicial: `${ano}-01-01`, dataFinal: `${ano}-12-31` };
}

async function fetchJsonWithRetry<T>(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (response.status === 204) {
        return [] as unknown as T;
      }
      if ((response.status === 429 || response.status >= 500) && attempt === 0) {
        const retryAfter = Number(response.headers.get('retry-after') ?? '1');
        await new Promise((r) => setTimeout(r, Math.min(3000, Math.max(500, retryAfter * 1000))));
        continue;
      }
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(`HTTP ${response.status} em ${new URL(url).pathname}${text ? `: ${text.slice(0, 180)}` : ''}`);
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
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
  maxPages = 4,
): Promise<{ rows: ContratacaoRaw[]; totalRegistros: number; truncated: boolean }> {
  const firstUrl = buildComprasUrl(path, { ...params, pagina: 1, tamanhoPagina: 500 });
  const firstPage = await fetchJsonWithRetry<ComprasPagedResponse>(firstUrl);
  const rows: ContratacaoRaw[] = Array.isArray(firstPage?.resultado) ? [...firstPage.resultado] : [];
  const totalPaginas = Math.max(1, Number(firstPage?.totalPaginas ?? 1));
  const totalRegistros = Number(firstPage?.totalRegistros ?? rows.length);
  const pagesToFetch = Math.min(totalPaginas, maxPages);

  for (let pagina = 2; pagina <= pagesToFetch; pagina++) {
    const nextUrl = buildComprasUrl(path, { ...params, pagina, tamanhoPagina: 500 });
    const page = await fetchJsonWithRetry<ComprasPagedResponse>(nextUrl);
    if (Array.isArray(page?.resultado)) {
      rows.push(...page.resultado);
    }
  }

  return {
    rows,
    totalRegistros,
    truncated: totalPaginas > maxPages,
  };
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

async function handleListar(body: ProxyRequest) {
  const ano = Number(body.ano ?? new Date().getUTCFullYear());
  if (!Number.isInteger(ano) || ano < 2021 || ano > 2100) {
    return jsonResponse({ error: 'Informe um ano valido (a partir de 2021).' }, 400);
  }

  const { dataInicial, dataFinal } = resolveYearRange(ano, body.dataInicial, body.dataFinal);
  const windows = splitIsoDateWindows(dataInicial, dataFinal, 180);
  const modalidades = Array.isArray(body.modalidades) && body.modalidades.length > 0
    ? body.modalidades.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : body.codigoModalidade
      ? [Number(body.codigoModalidade)]
      : [MODALIDADE_DISPENSA, MODALIDADE_INEXIGIBILIDADE];

  const uasg = String(body.unidadeOrgaoCodigoUnidade ?? '').replace(/\D/g, '');
  const cnpj = normalizeDocumentNumber(body.orgaoEntidadeCnpj) || (body.escopo === 'brasil' ? '' : IFRN_CNPJ);

  const tasks: Array<{ modalidade: number; win: { dataInicial: string; dataFinal: string } }> = [];
  for (const modalidade of modalidades) {
    for (const win of windows) {
      tasks.push({ modalidade, win });
    }
  }

  const warnings: string[] = [];
  const rawRows: ContratacaoRaw[] = [];

  await runPool(tasks, 4, async ({ modalidade, win }) => {
    try {
      const res = await fetchComprasPaginated(
        '/modulo-contratacoes/1_consultarContratacoes_PNCP_14133',
        {
          codigoModalidade: modalidade,
          dataPublicacaoPncpInicial: win.dataInicial,
          dataPublicacaoPncpFinal: win.dataFinal,
          unidadeOrgaoCodigoUnidade: uasg.length === 6 ? uasg : undefined,
          orgaoEntidadeCnpj: uasg.length === 6 ? undefined : cnpj || undefined,
          objetoCompra: body.objetoCompra?.trim() || undefined,
          amparoLegalCodigoPncp: body.amparoLegalCodigoPncp || undefined,
        },
        3,
      );
      rawRows.push(...res.rows);
      if (res.truncated) {
        warnings.push(`Modalidade ${modalidade} (${win.dataInicial} a ${win.dataFinal}) excedeu o limite de paginacao rapida; refine os filtros se necessario.`);
      }
    } catch (error) {
      warnings.push(`Falha ao consultar modalidade ${modalidade} (${win.dataInicial} a ${win.dataFinal}): ${errorToMessage(error)}`);
    }
  });

  const byKey = new Map<string, Contratacao14133>();
  for (const raw of rawRows) {
    const mapped = mapContratacao14133(raw);
    if (mapped.contratacaoExcluida) continue;
    byKey.set(mapped.key, mapped);
  }

  const contratacoes = Array.from(byKey.values()).sort((a, b) =>
    (b.dataPublicacaoPncp ?? '').localeCompare(a.dataPublicacaoPncp ?? ''),
  );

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
    const url = `${PNCP_API_BASE}/${cnpj}/compras/${anoCompra}/${sequencialCompra}/itens?pagina=1&tamanhoPagina=500`;
    const data = await fetchJsonWithRetry<ContratacaoRaw[] | { data?: ContratacaoRaw[] }>(url, 15_000);
    const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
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

async function handleFracionamento(body: ProxyRequest) {
  const ano = Number(body.ano ?? new Date().getUTCFullYear());
  const uasg = String(body.unidadeOrgaoCodigoUnidade ?? '').replace(/\D/g, '');
  if (!Number.isInteger(ano) || ano < 2021 || ano > 2100) {
    return jsonResponse({ error: 'Informe um ano valido para o controle de fracionamento.' }, 400);
  }
  if (uasg.length !== 6) {
    return jsonResponse({ error: 'Informe uma UASG de 6 digitos para calcular o fracionamento por unidade gestora.' }, 400);
  }

  const { dataInicial, dataFinal } = resolveYearRange(ano);
  const windows = splitIsoDateWindows(dataInicial, dataFinal, 180);
  const warnings: string[] = [];

  const [dispensasPorJanela, itensPorJanela, resultadosPorJanela] = await Promise.all([
    Promise.all(
      windows.map(async (win) => {
        try {
          const res = await fetchComprasPaginated(
            '/modulo-contratacoes/1_consultarContratacoes_PNCP_14133',
            {
              codigoModalidade: MODALIDADE_DISPENSA,
              unidadeOrgaoCodigoUnidade: uasg,
              dataPublicacaoPncpInicial: win.dataInicial,
              dataPublicacaoPncpFinal: win.dataFinal,
            },
            4,
          );
          return res.rows;
        } catch (error) {
          warnings.push(`Dispensas (${win.dataInicial}..${win.dataFinal}): ${errorToMessage(error)}`);
          return [] as ContratacaoRaw[];
        }
      }),
    ),
    Promise.all(
      windows.map(async (win) => {
        try {
          const res = await fetchComprasPaginated(
            '/modulo-contratacoes/2_consultarItensContratacoes_PNCP_14133',
            {
              unidadeOrgaoCodigoUnidade: uasg,
              dataInclusaoPncpInicial: win.dataInicial,
              dataInclusaoPncpFinal: win.dataFinal,
            },
            5,
          );
          return res.rows;
        } catch (error) {
          warnings.push(`Itens (${win.dataInicial}..${win.dataFinal}): ${errorToMessage(error)}`);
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
              unidadeOrgaoCodigoUnidade: uasg,
              dataResultadoPncpInicial: win.dataInicial,
              dataResultadoPncpFinal: win.dataFinal,
            },
            5,
          );
          return res.rows;
        } catch (error) {
          warnings.push(`Resultados (${win.dataInicial}..${win.dataFinal}): ${errorToMessage(error)}`);
          return [] as ContratacaoRaw[];
        }
      }),
    ),
  ]);

  const contratacoesMap = new Map<string, Contratacao14133>();
  for (const row of dispensasPorJanela.flat()) {
    const mapped = mapContratacao14133(row);
    if (!mapped.contratacaoExcluida) contratacoesMap.set(mapped.key, mapped);
  }
  const contratacoesDispensas = Array.from(contratacoesMap.values()).sort((a, b) =>
    (b.dataPublicacaoPncp ?? '').localeCompare(a.dataPublicacaoPncp ?? ''),
  );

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

  // Fallback pontual no PNCP para dispensas Art. 75 I/II cujos itens nao vieram na janela de inclusao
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
    .slice(0, 8);

  if (faltantes.length > 0) {
    const extras = await runPool(faltantes, 3, async (c) => {
      const items = await fetchPncpItensFallback(c.orgaoCnpj!, c.anoCompra!, c.sequencialCompra!);
      return items.map((item) => ({
        ...item,
        idCompra: item.idCompra ?? c.idCompra,
        numeroControlePncp: item.numeroControlePncp ?? c.numeroControlePncp,
      }));
    });
    for (const item of extras.flat()) {
      itensMap.set(item.key, item);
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

  // 1) Busca oficial de itens no PNCP (exata para a compra)
  let pncpItens: ItemContratacao14133[] = [];
  if (Number.isInteger(anoCompra) && Number.isInteger(sequencialCompra) && sequencialCompra > 0) {
    pncpItens = await fetchPncpItensFallback(cnpj, anoCompra, sequencialCompra);
  }

  // 2) Enriquecimento via Compras.gov.br (traz codigoPdm/nomePdm/codigoClasse/nomeClasse)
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

  // Mescla PNCP + Compras.gov por numeroItem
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

  // 3) Busca resultados por item no PNCP (ate 35 itens com resultado)
  const resultados: ResultadoContratacao14133[] = [];
  if (Number.isInteger(anoCompra) && Number.isInteger(sequencialCompra) && sequencialCompra > 0) {
    const itensComResultado = mergedItens
      .filter((i) => i.numeroItem !== null && (i.temResultado || (i.valorTotalResultado ?? 0) > 0))
      .slice(0, 35);
    const alvos = itensComResultado.length > 0 ? itensComResultado : mergedItens.filter((i) => i.numeroItem !== null).slice(0, 15);

    const resBatches = await runPool(alvos, 5, async (item) => {
      try {
        const url = `${PNCP_API_BASE}/${cnpj}/compras/${anoCompra}/${sequencialCompra}/itens/${item.numeroItem}/resultados`;
        const data = await fetchJsonWithRetry<ContratacaoRaw[]>(url, 12_000);
        if (!Array.isArray(data)) return [] as ResultadoContratacao14133[];
        return data.map((raw) =>
          mapResultadoContratacao14133({
            ...raw,
            numeroItem: raw.numeroItem ?? item.numeroItem,
            idCompra: raw.idCompra ?? idCompra,
            numeroControlePNCP: raw.numeroControlePNCP ?? numeroControlePncp,
            descricaoItem: raw.descricaoItem ?? item.descricaoResumida,
            codItemCatalogo: raw.codItemCatalogo ?? item.codItemCatalogo,
          }),
        );
      } catch {
        return [] as ResultadoContratacao14133[];
      }
    });
    resultados.push(...resBatches.flat());
  }

  mergedItens.sort((a, b) => (a.numeroItem ?? 0) - (b.numeroItem ?? 0));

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

  const rowsByWindow = await Promise.all(
    windows.map(async (win) => {
      try {
        const res = await fetchComprasPaginated(
          '/modulo-contratacoes/3_consultarResultadoItensContratacoes_PNCP_14133',
          {
            niFornecedor: ni,
            dataResultadoPncpInicial: win.dataInicial,
            dataResultadoPncpFinal: win.dataFinal,
            unidadeOrgaoCodigoUnidade: escopo === 'campus' && uasg.length === 6 ? uasg : undefined,
            orgaoEntidadeCnpj: escopo === 'ifrn' ? cnpjOrgao : undefined,
          },
          4,
        );
        if (res.truncated) {
          warnings.push(`Periodo ${win.dataInicial} a ${win.dataFinal} atingiu o limite de paginas do dossie rapido.`);
        }
        return res.rows;
      } catch (error) {
        warnings.push(`Resultados (${win.dataInicial}..${win.dataFinal}): ${errorToMessage(error)}`);
        return [] as ContratacaoRaw[];
      }
    }),
  );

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
      default:
        return jsonResponse({ error: `Acao desconhecida: ${String(body.action)}` }, 400);
    }
  } catch (error) {
    return jsonResponse({ error: errorToMessage(error) }, 500);
  }
});
