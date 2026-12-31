import { DEFAULT_PNCP_UASGS } from '../../../src/lib/licitacoesPncp.ts';
import {
  buildIrpKey,
  buildParticipacaoResumo,
  detectarMudancaStatusIrp,
  getIrpSituacaoTone,
  isIrpPrazoEncerrado,
  mapIrpDetalhe,
  mapIrpItem,
  mapIrpLocalEntregaItem,
  mapIrpLocalEntregaManifestacao,
  mapIrpManifestacao,
  mapIrpResumo,
  normalizeIrpUasg,
  normalizeIrpUf,
  normalizeUasgCodePadded,
  sortIrpsByAberturaDesc,
  type IrpManifestacao,
  type IrpPageResult,
  type IrpParticipacaoResumo,
  type IrpResumo,
} from '../../../src/lib/irpsCompras.ts';

const COMPRAS_DADOS_ABERTOS_BASE = 'https://dadosabertos.compras.gov.br';
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_PAGE_SIZE = 500;
const MIN_PAGE_SIZE = 10;
const MAX_UF_UASG_PAGES = 15;
const MAX_UF_IRP_PAGES = 15;
const UF_UASG_CACHE_TTL_MS = 60 * 60_000;

const uasgsByUfCache = new Map<string, { expiresAt: number; uasgs: Set<string> }>();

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

type AcompanhadaInput = {
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
  numeroIrp?: string | null;
  nomeUasgGerenciadora?: string | null;
  titulo?: string | null;
};

type IrpProxyRequest = {
  action?:
    | 'listar'
    | 'detalhe'
    | 'itens'
    | 'locais-item'
    | 'manifestacoes'
    | 'locais-manifestacao'
    | 'participacoes'
    | 'verificar-acompanhadas';
  escopoIfrn?: boolean;
  somenteNoPrazo?: boolean;
  campusUasg?: string;
  uasgGerenciadora?: string;
  anoIrp?: number | string;
  sequencialIrp?: number | string;
  situacao?: string;
  tipoContratacao?: string;
  contratacao?: string;
  dataInicioRecebimentoDe?: string;
  dataInicioRecebimentoAte?: string;
  dataConclusaoEstimadaDe?: string;
  dataConclusaoEstimadaAte?: string;
  numeroItem?: number | string;
  codigoItem?: string;
  tipoItem?: string;
  possuiBeneficio?: boolean;
  uasgEntrega?: string;
  uf?: string;
  municipio?: string;
  idManifestacao?: number | string;
  uasgParticipante?: string;
  acompanhadas?: AcompanhadaInput[];
  pagina?: number;
  tamanhoPagina?: number;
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

function clampPage(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
}

function clampPageSize(value: unknown, fallback = 50): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.floor(parsed), MIN_PAGE_SIZE), MAX_PAGE_SIZE);
}

function optionalString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function optionalPositiveInt(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? String(parsed) : null;
}

function optionalDate(value: unknown): string | null {
  const raw = optionalString(value);
  if (!raw) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

async function fetchComprasIrp(path: string, params: Record<string, string>): Promise<ComprasPage> {
  const search = new URLSearchParams(params);
  const url = `${COMPRAS_DADOS_ABERTOS_BASE}${path}?${search.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (response.status === 204) {
      return { resultado: [], totalRegistros: 0, totalPaginas: 0, paginasRestantes: 0 };
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Compras.gov API ${response.status} em ${path}: ${body.slice(0, 300)}`);
    }
    return (await response.json()) as ComprasPage;
  } finally {
    clearTimeout(timer);
  }
}

async function mapWithConcurrency<T, R>(items: T[], worker: (item: T) => Promise<R>, concurrency = 5): Promise<R[]> {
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

function buildIrpListFilterParams(body: IrpProxyRequest): Record<string, string> {
  const params: Record<string, string> = {};
  const ano = optionalPositiveInt(body.anoIrp);
  const seq = optionalPositiveInt(body.sequencialIrp);
  const situacao = optionalString(body.situacao);
  const tipoContratacao = optionalString(body.tipoContratacao);
  const contratacao = optionalString(body.contratacao);
  const abDe = optionalDate(body.dataInicioRecebimentoDe);
  const abAte = optionalDate(body.dataInicioRecebimentoAte);
  const concDe = optionalDate(body.dataConclusaoEstimadaDe);
  const concAte = optionalDate(body.dataConclusaoEstimadaAte);

  if (ano) params.anoIrp = ano;
  if (seq) params.sequencialIrp = seq;
  if (situacao) params.situacao = situacao;
  if (tipoContratacao) params.tipoContratacao = tipoContratacao;
  if (contratacao) params.contratacao = contratacao;
  if (abDe && abAte) {
    params.dataInicioRecebimentoDe = abDe;
    params.dataInicioRecebimentoAte = abAte;
  }
  if (concDe && concAte) {
    params.dataConclusaoEstimadaDe = concDe;
    params.dataConclusaoEstimadaAte = concAte;
  }
  return params;
}

async function fetchUasgsByUf(uf: string): Promise<Set<string>> {
  const now = Date.now();
  const cached = uasgsByUfCache.get(uf);
  if (cached && cached.expiresAt > now) {
    return cached.uasgs;
  }

  const firstPage = await fetchComprasIrp('/modulo-uasg/1_consultarUasg', {
    siglaUf: uf,
    statusUasg: 'true',
    pagina: '1',
    tamanhoPagina: '500',
  });

  const uasgs = new Set<string>();
  const collect = (items: unknown[] | undefined) => {
    for (const raw of items ?? []) {
      const code = normalizeUasgCodePadded((raw as Record<string, unknown> | null)?.codigoUasg);
      if (code) uasgs.add(code);
    }
  };
  collect(firstPage.resultado);

  const totalPages = Math.min(Number(firstPage.totalPaginas ?? 1), MAX_UF_UASG_PAGES);
  if (totalPages > 1) {
    const pages = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    await mapWithConcurrency(pages, async (pagina) => {
      const next = await fetchComprasIrp('/modulo-uasg/1_consultarUasg', {
        siglaUf: uf,
        statusUasg: 'true',
        pagina: String(pagina),
        tamanhoPagina: '500',
      });
      collect(next.resultado);
    }, 4);
  }

  uasgsByUfCache.set(uf, { expiresAt: now + UF_UASG_CACHE_TTL_MS, uasgs });
  return uasgs;
}

async function handleListar(body: IrpProxyRequest): Promise<IrpPageResult<IrpResumo> & { warnings?: string[] }> {
  const filterParams = buildIrpListFilterParams(body);

  if (body.escopoIfrn === true) {
    const warnings: string[] = [];
    const byKey = new Map<string, IrpResumo>();
    await mapWithConcurrency(DEFAULT_PNCP_UASGS, async (uasg) => {
      try {
        const page = await fetchComprasIrp('/modulo-irp/1_consultarIrps', {
          ...filterParams,
          uasgGerenciadora: uasg,
          pagina: '1',
          tamanhoPagina: '100',
        });
        for (const raw of page.resultado ?? []) {
          const mapped = mapIrpResumo(raw);
          if (mapped) byKey.set(mapped.key, mapped);
        }
      } catch (error) {
        warnings.push(`UASG ${uasg}: ${errorToMessage(error)}`);
      }
    }, 5);

    const resultado = sortIrpsByAberturaDesc(Array.from(byKey.values()));
    return {
      resultado,
      totalRegistros: resultado.length,
      totalPaginas: resultado.length > 0 ? 1 : 0,
      paginasRestantes: 0,
      warnings: warnings.length ? warnings : undefined,
    };
  }

  const uasg = normalizeIrpUasg(body.uasgGerenciadora);
  const uf = normalizeIrpUf(body.uf);
  const somenteNoPrazo = body.somenteNoPrazo === true;

  // A API /modulo-irp/1_consultarIrps nao aceita parametro UF diretamente nem filtro de prazo aberto sem teto.
  // Quando UF e informada ou somenteNoPrazo=true em situacao Aberta (sem UASG especifica), coletamos as paginas e filtramos no servidor.
  if (!uasg && (uf || (somenteNoPrazo && filterParams.situacao === 'Aberta'))) {
    const warnings: string[] = [];
    const [uasgsDoEstado, firstPage] = await Promise.all([
      uf ? fetchUasgsByUf(uf) : Promise.resolve<Set<string> | null>(null),
      fetchComprasIrp('/modulo-irp/1_consultarIrps', {
        ...filterParams,
        pagina: '1',
        tamanhoPagina: '500',
      }),
    ]);

    const byKey = new Map<string, IrpResumo>();
    const collectMatching = (items: unknown[] | undefined) => {
      for (const raw of items ?? []) {
        const mapped = mapIrpResumo(raw);
        if (!mapped) continue;
        if (uasgsDoEstado) {
          const padded = normalizeUasgCodePadded(mapped.uasgGerenciadora);
          if (!padded || !uasgsDoEstado.has(padded)) continue;
        }
        if (somenteNoPrazo && isIrpPrazoEncerrado(mapped)) continue;
        byKey.set(mapped.key, mapped);
      }
    };
    collectMatching(firstPage.resultado);

    const totalPagesRaw = Number(firstPage.totalPaginas ?? 1);
    const pagesToFetch = Math.min(totalPagesRaw, MAX_UF_IRP_PAGES);
    if (pagesToFetch > 1) {
      const pages = Array.from({ length: pagesToFetch - 1 }, (_, i) => i + 2);
      await mapWithConcurrency(pages, async (pagina) => {
        try {
          const next = await fetchComprasIrp('/modulo-irp/1_consultarIrps', {
            ...filterParams,
            pagina: String(pagina),
            tamanhoPagina: '500',
          });
          collectMatching(next.resultado);
        } catch (error) {
          warnings.push(`Pagina ${pagina}: ${errorToMessage(error)}`);
        }
      }, 5);
    }

    if (totalPagesRaw > MAX_UF_IRP_PAGES) {
      warnings.push(
        uf
          ? `A consulta nacional excedeu ${MAX_UF_IRP_PAGES * 500} IRPs; filtre tambem por Ano ou Situacao para garantir cobertura completa em ${uf}.`
          : `A consulta nacional excedeu ${MAX_UF_IRP_PAGES * 500} IRPs; filtre por Estado (UF) ou Ano para ver todos os resultados.`,
      );
    }

    const resultado = sortIrpsByAberturaDesc(Array.from(byKey.values()));
    return {
      resultado,
      totalRegistros: resultado.length,
      totalPaginas: resultado.length > 0 ? 1 : 0,
      paginasRestantes: 0,
      warnings: warnings.length ? warnings : undefined,
    };
  }

  const params: Record<string, string> = {
    ...filterParams,
    pagina: String(clampPage(body.pagina)),
    tamanhoPagina: String(clampPageSize(body.tamanhoPagina, 25)),
  };
  if (uasg) params.uasgGerenciadora = uasg;

  const page = await fetchComprasIrp('/modulo-irp/1_consultarIrps', params);
  const resultado = (page.resultado ?? [])
    .map((raw) => mapIrpResumo(raw))
    .filter((item): item is IrpResumo => item !== null);

  return {
    resultado,
    totalRegistros: Number(page.totalRegistros ?? resultado.length),
    totalPaginas: Number(page.totalPaginas ?? (resultado.length > 0 ? 1 : 0)),
    paginasRestantes: Number(page.paginasRestantes ?? 0),
  };
}

function requireIrpIdentity(body: IrpProxyRequest) {
  const uasgGerenciadora = normalizeIrpUasg(body.uasgGerenciadora);
  const anoIrp = optionalPositiveInt(body.anoIrp);
  const sequencialIrp = optionalPositiveInt(body.sequencialIrp);
  if (!uasgGerenciadora || !anoIrp || !sequencialIrp) {
    throw new Error('Informe uasgGerenciadora (6 digitos), anoIrp e sequencialIrp.');
  }
  return { uasgGerenciadora, anoIrp, sequencialIrp };
}

async function handleDetalhe(body: IrpProxyRequest) {
  const { uasgGerenciadora, anoIrp, sequencialIrp } = requireIrpIdentity(body);
  const page = await fetchComprasIrp('/modulo-irp/2_consultarIrp', {
    uasgGerenciadora,
    anoIrp,
    sequencialIrp,
  });
  const first = (page.resultado ?? [])[0];
  return { detalhe: first ? mapIrpDetalhe(first) : null };
}

async function handleItens(body: IrpProxyRequest) {
  const { uasgGerenciadora, anoIrp, sequencialIrp } = requireIrpIdentity(body);
  const params: Record<string, string> = {
    uasgGerenciadora,
    anoIrp,
    sequencialIrp,
    pagina: String(clampPage(body.pagina)),
    tamanhoPagina: String(clampPageSize(body.tamanhoPagina, 100)),
  };
  const numeroItem = optionalPositiveInt(body.numeroItem);
  const codigoItem = optionalString(body.codigoItem);
  const tipoItem = optionalString(body.tipoItem);
  if (numeroItem) params.numeroItem = numeroItem;
  if (codigoItem) params.codigoItem = codigoItem;
  if (tipoItem === 'Material' || tipoItem === 'Serviço') params.tipoItem = tipoItem;
  if (typeof body.possuiBeneficio === 'boolean') params.possuiBeneficio = String(body.possuiBeneficio);

  const page = await fetchComprasIrp('/modulo-irp/3_consultarItensIrp', params);
  const resultado = (page.resultado ?? [])
    .map((raw) => mapIrpItem(raw))
    .filter((item) => item !== null);
  return {
    resultado,
    totalRegistros: Number(page.totalRegistros ?? resultado.length),
    totalPaginas: Number(page.totalPaginas ?? (resultado.length > 0 ? 1 : 0)),
    paginasRestantes: Number(page.paginasRestantes ?? 0),
  };
}

async function handleLocaisItem(body: IrpProxyRequest) {
  const { uasgGerenciadora, anoIrp, sequencialIrp } = requireIrpIdentity(body);
  const params: Record<string, string> = {
    uasgGerenciadora,
    anoIrp,
    sequencialIrp,
    pagina: String(clampPage(body.pagina)),
    tamanhoPagina: String(clampPageSize(body.tamanhoPagina, 100)),
  };
  const numeroItem = optionalPositiveInt(body.numeroItem);
  const uasgEntrega = normalizeIrpUasg(body.uasgEntrega);
  const uf = optionalString(body.uf)?.toUpperCase() ?? null;
  const municipio = optionalString(body.municipio);
  if (numeroItem) params.numeroItem = numeroItem;
  if (uasgEntrega) params.uasgEntrega = uasgEntrega;
  if (uf && /^[A-Z]{2}$/.test(uf)) params.uf = uf;
  if (municipio) params.municipio = municipio;

  const page = await fetchComprasIrp('/modulo-irp/4_consultarLocaisEntregaItemIrp', params);
  const resultado = (page.resultado ?? [])
    .map((raw, index) => mapIrpLocalEntregaItem(raw, index))
    .filter((item) => item !== null);
  return {
    resultado,
    totalRegistros: Number(page.totalRegistros ?? resultado.length),
    totalPaginas: Number(page.totalPaginas ?? (resultado.length > 0 ? 1 : 0)),
    paginasRestantes: Number(page.paginasRestantes ?? 0),
  };
}

async function handleManifestacoes(body: IrpProxyRequest) {
  const { uasgGerenciadora, anoIrp, sequencialIrp } = requireIrpIdentity(body);
  const params: Record<string, string> = {
    uasgGerenciadora,
    anoIrp,
    sequencialIrp,
    pagina: String(clampPage(body.pagina)),
    tamanhoPagina: String(clampPageSize(body.tamanhoPagina, 100)),
  };
  const idManifestacao = optionalPositiveInt(body.idManifestacao);
  const numeroItem = optionalPositiveInt(body.numeroItem);
  const uasgParticipante = normalizeIrpUasg(body.uasgParticipante);
  const situacao = optionalString(body.situacao);
  if (idManifestacao) params.idManifestacao = idManifestacao;
  if (numeroItem) params.numeroItem = numeroItem;
  if (uasgParticipante) params.uasgParticipante = uasgParticipante;
  if (situacao) params.situacao = situacao;

  const page = await fetchComprasIrp('/modulo-irp/5_consultarManifestacoesInteresseIrp', params);
  const resultado = (page.resultado ?? [])
    .map((raw) => mapIrpManifestacao(raw))
    .filter((item) => item !== null);
  return {
    resultado,
    totalRegistros: Number(page.totalRegistros ?? resultado.length),
    totalPaginas: Number(page.totalPaginas ?? (resultado.length > 0 ? 1 : 0)),
    paginasRestantes: Number(page.paginasRestantes ?? 0),
  };
}

async function handleLocaisManifestacao(body: IrpProxyRequest) {
  const idManifestacao = optionalPositiveInt(body.idManifestacao);
  if (!idManifestacao) throw new Error('Informe idManifestacao para consultar locais da manifestacao.');
  const params: Record<string, string> = {
    idManifestacao,
    pagina: String(clampPage(body.pagina)),
    tamanhoPagina: String(clampPageSize(body.tamanhoPagina, 100)),
  };
  const uasgEntrega = normalizeIrpUasg(body.uasgEntrega);
  const uf = optionalString(body.uf)?.toUpperCase() ?? null;
  const municipio = optionalString(body.municipio);
  if (uasgEntrega) params.uasgEntrega = uasgEntrega;
  if (uf && /^[A-Z]{2}$/.test(uf)) params.uf = uf;
  if (municipio) params.municipio = municipio;

  const page = await fetchComprasIrp('/modulo-irp/6_consultarLocaisEntregaManifestacaoIrp', params);
  const resultado = (page.resultado ?? [])
    .map((raw, index) => mapIrpLocalEntregaManifestacao(raw, index))
    .filter((item) => item !== null);
  return {
    resultado,
    totalRegistros: Number(page.totalRegistros ?? resultado.length),
    totalPaginas: Number(page.totalPaginas ?? (resultado.length > 0 ? 1 : 0)),
    paginasRestantes: Number(page.paginasRestantes ?? 0),
  };
}

async function handleParticipacoes(body: IrpProxyRequest): Promise<{
  resultado: IrpParticipacaoResumo[];
  totalVerificadas: number;
  warnings?: string[];
}> {
  const uasgParticipante = normalizeIrpUasg(body.uasgParticipante);
  if (!uasgParticipante) {
    throw new Error('Informe uasgParticipante (6 digitos) para consultar participacoes.');
  }

  const warnings: string[] = [];
  const filterParams = buildIrpListFilterParams(body);
  const candidates = new Map<string, { irp: IrpResumo; origem: 'ifrn' | 'acompanhada'; acompanhada: boolean }>();

  // 1. Varre as IRPs gerenciadas pelos 19 campi do IFRN.
  await mapWithConcurrency(DEFAULT_PNCP_UASGS, async (uasg) => {
    try {
      const page = await fetchComprasIrp('/modulo-irp/1_consultarIrps', {
        ...filterParams,
        uasgGerenciadora: uasg,
        pagina: '1',
        tamanhoPagina: '100',
      });
      for (const raw of page.resultado ?? []) {
        const mapped = mapIrpResumo(raw);
        if (mapped) {
          candidates.set(mapped.key, { irp: mapped, origem: 'ifrn', acompanhada: false });
        }
      }
    } catch (error) {
      warnings.push(`UASG ${uasg}: ${errorToMessage(error)}`);
    }
  }, 5);

  // 2. Mescla as IRPs acompanhadas manualmente (ex.: orgaos externos fora do IFRN).
  const acompanhadas = Array.isArray(body.acompanhadas) ? body.acompanhadas.slice(0, 60) : [];
  await mapWithConcurrency(acompanhadas, async (item) => {
    const uasg = normalizeIrpUasg(item.uasgGerenciadora);
    const ano = Number(item.anoIrp);
    const seq = Number(item.sequencialIrp);
    if (!uasg || !Number.isInteger(ano) || !Number.isInteger(seq) || seq <= 0) return;
    const key = buildIrpKey(uasg, ano, seq);
    const existing = candidates.get(key);
    if (existing) {
      existing.acompanhada = true;
      return;
    }
    try {
      const page = await fetchComprasIrp('/modulo-irp/1_consultarIrps', {
        uasgGerenciadora: uasg,
        anoIrp: String(ano),
        sequencialIrp: String(seq),
        pagina: '1',
        tamanhoPagina: '10',
      });
      const live = (page.resultado ?? []).map((raw) => mapIrpResumo(raw)).find(Boolean) ?? null;
      const irp: IrpResumo = live ?? {
        key,
        uasgGerenciadora: uasg,
        nomeUasgGerenciadora: item.nomeUasgGerenciadora ?? null,
        anoIrp: ano,
        sequencialIrp: seq,
        numeroIrp: item.numeroIrp ?? `${seq}/${ano}`,
        quantidadeArtefatosDigitais: 0,
        artefatosDigitais: [],
        contratacao: `${uasg}-${seq}/${ano}`,
        tipoContratacao: null,
        titulo: item.titulo ?? null,
        valorEstimado: null,
        dataAbertura: null,
        dataConclusaoEstimada: null,
        dataFimValidadeAta: null,
        situacao: null,
      };
      if (!filterParams.situacao || irp.situacao === filterParams.situacao || irp.situacao === null) {
        candidates.set(key, { irp, origem: 'acompanhada', acompanhada: true });
      }
    } catch (error) {
      warnings.push(`IRP ${uasg}-${seq}/${ano}: ${errorToMessage(error)}`);
      candidates.set(key, {
        irp: {
          key,
          uasgGerenciadora: uasg,
          nomeUasgGerenciadora: item.nomeUasgGerenciadora ?? null,
          anoIrp: ano,
          sequencialIrp: seq,
          numeroIrp: item.numeroIrp ?? `${seq}/${ano}`,
          quantidadeArtefatosDigitais: 0,
          artefatosDigitais: [],
          contratacao: `${uasg}-${seq}/${ano}`,
          tipoContratacao: null,
          titulo: item.titulo ?? null,
          valorEstimado: null,
          dataAbertura: null,
          dataConclusaoEstimada: null,
          dataFimValidadeAta: null,
          situacao: null,
        },
        origem: 'acompanhada',
        acompanhada: true,
      });
    }
  }, 5);

  // 3. Consulta as manifestacoes da UASG participante em cada IRP candidata.
  const entries = Array.from(candidates.values());
  const participacoes: IrpParticipacaoResumo[] = [];

  await mapWithConcurrency(entries, async (entry) => {
    try {
      const page = await fetchComprasIrp('/modulo-irp/5_consultarManifestacoesInteresseIrp', {
        uasgGerenciadora: entry.irp.uasgGerenciadora,
        anoIrp: String(entry.irp.anoIrp),
        sequencialIrp: String(entry.irp.sequencialIrp),
        uasgParticipante,
        pagina: '1',
        tamanhoPagina: '500',
      });
      const manifestacoes = (page.resultado ?? [])
        .map((raw) => mapIrpManifestacao(raw))
        .filter((m): m is IrpManifestacao => m !== null);
      const totalRegistros = Number(page.totalRegistros ?? manifestacoes.length);
      if (totalRegistros > 0 || entry.acompanhada) {
        participacoes.push(buildParticipacaoResumo(entry.irp, manifestacoes, totalRegistros, {
          origem: entry.origem,
          acompanhada: entry.acompanhada,
        }));
      }
    } catch (error) {
      warnings.push(`Manifestacoes ${entry.irp.key}: ${errorToMessage(error)}`);
      if (entry.acompanhada) {
        participacoes.push(buildParticipacaoResumo(entry.irp, [], 0, {
          origem: entry.origem,
          acompanhada: true,
        }));
      }
    }
  }, 5);

  // Prioriza IRPs abertas ou com manifestacoes em analise, depois abertura mais recente.
  participacoes.sort((a, b) => {
    const aActive = getIrpSituacaoTone(a.irp.situacao) === 'open' || a.emAnalise > 0 ? 1 : 0;
    const bActive = getIrpSituacaoTone(b.irp.situacao) === 'open' || b.emAnalise > 0 ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    const dateA = a.irp.dataAbertura ?? '';
    const dateB = b.irp.dataAbertura ?? '';
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    return b.irp.anoIrp - a.irp.anoIrp || b.irp.sequencialIrp - a.irp.sequencialIrp;
  });

  return {
    resultado: participacoes,
    totalVerificadas: entries.length,
    warnings: warnings.length ? warnings : undefined,
  };
}

type DbAcompanhamentoRow = {
  id: string;
  org_id: string;
  campus_uasg: string;
  uasg_gerenciadora: string;
  ano_irp: number;
  sequencial_irp: number;
  numero_irp: string | null;
  nome_uasg_gerenciadora: string | null;
  titulo: string | null;
  ultima_situacao: string | null;
  ultima_data_conclusao: string | null;
};

async function supabaseServiceFetch(path: string, init: RequestInit = {}) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Configuracao SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY ausente na Edge Function.');
  }
  const response = await fetch(`${supabaseUrl}${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Supabase REST ${response.status} em ${path}: ${text.slice(0, 300)}`);
  }
  if (response.status === 204) return null;
  return await response.json().catch(() => null);
}

async function handleVerificarAcompanhadas(body: IrpProxyRequest) {
  const campusFilter = normalizeIrpUasg(body.campusUasg);
  const query = new URLSearchParams({
    select: 'id,org_id,campus_uasg,uasg_gerenciadora,ano_irp,sequencial_irp,numero_irp,nome_uasg_gerenciadora,titulo,ultima_situacao,ultima_data_conclusao',
    order: 'ultima_verificacao_em.asc.nullsfirst',
    limit: '100',
  });
  if (campusFilter) query.set('campus_uasg', `eq.${campusFilter}`);

  const rows = ((await supabaseServiceFetch(`/rest/v1/irp_acompanhamentos?${query.toString()}`)) ?? []) as DbAcompanhamentoRow[];
  if (rows.length === 0) {
    return { checked: 0, updated: 0, eventsCreated: 0 };
  }

  // Agrupa por chave de IRP para consultar cada IRP unica uma unica vez no Compras.gov.br.
  const uniqueKeys = new Map<string, { uasgGerenciadora: string; anoIrp: number; sequencialIrp: number }>();
  for (const row of rows) {
    const key = buildIrpKey(row.uasg_gerenciadora, row.ano_irp, row.sequencial_irp);
    if (!uniqueKeys.has(key)) {
      uniqueKeys.set(key, {
        uasgGerenciadora: row.uasg_gerenciadora,
        anoIrp: row.ano_irp,
        sequencialIrp: row.sequencial_irp,
      });
    }
  }

  const warnings: string[] = [];
  const liveByKey = new Map<string, IrpResumo>();
  await mapWithConcurrency(Array.from(uniqueKeys.entries()), async ([key, identity]) => {
    try {
      const page = await fetchComprasIrp('/modulo-irp/1_consultarIrps', {
        uasgGerenciadora: identity.uasgGerenciadora,
        anoIrp: String(identity.anoIrp),
        sequencialIrp: String(identity.sequencialIrp),
        pagina: '1',
        tamanhoPagina: '10',
      });
      const live = (page.resultado ?? []).map((raw) => mapIrpResumo(raw)).find(Boolean) ?? null;
      if (live) liveByKey.set(key, live);
    } catch (error) {
      warnings.push(`IRP ${key}: ${errorToMessage(error)}`);
    }
  }, 4);

  const nowIso = new Date().toISOString();
  let updated = 0;
  const newEvents: Record<string, unknown>[] = [];

  for (const row of rows) {
    const key = buildIrpKey(row.uasg_gerenciadora, row.ano_irp, row.sequencial_irp);
    const live = liveByKey.get(key);
    if (!live) continue;

    const change = detectarMudancaStatusIrp(row.ultima_situacao, live.situacao);
    const patch: Record<string, unknown> = {
      ultima_verificacao_em: nowIso,
      ultima_situacao: live.situacao ?? row.ultima_situacao,
      ultima_data_conclusao: live.dataConclusaoEstimada ? live.dataConclusaoEstimada.slice(0, 10) : row.ultima_data_conclusao,
      numero_irp: live.numeroIrp ?? row.numero_irp ?? `${row.sequencial_irp}/${row.ano_irp}`,
      nome_uasg_gerenciadora: live.nomeUasgGerenciadora ?? row.nome_uasg_gerenciadora,
      titulo: live.titulo ?? row.titulo,
    };

    try {
      await supabaseServiceFetch(`/rest/v1/irp_acompanhamentos?id=eq.${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(patch),
      });
      updated += 1;

      if (change.mudou && change.nova) {
        newEvents.push({
          org_id: row.org_id,
          campus_uasg: row.campus_uasg,
          acompanhamento_id: row.id,
          uasg_gerenciadora: row.uasg_gerenciadora,
          ano_irp: row.ano_irp,
          sequencial_irp: row.sequencial_irp,
          numero_irp: live.numeroIrp ?? row.numero_irp ?? `${row.sequencial_irp}/${row.ano_irp}`,
          nome_uasg_gerenciadora: live.nomeUasgGerenciadora ?? row.nome_uasg_gerenciadora,
          titulo: live.titulo ?? row.titulo,
          situacao_anterior: change.anterior,
          situacao_nova: change.nova,
          detected_at: nowIso,
        });
      }
    } catch (error) {
      warnings.push(`Atualizacao ${row.id}: ${errorToMessage(error)}`);
    }
  }

  let eventsCreated = 0;
  if (newEvents.length > 0) {
    await supabaseServiceFetch('/rest/v1/irp_status_eventos', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(newEvents),
    });
    eventsCreated = newEvents.length;
  }

  return {
    checked: rows.length,
    updated,
    eventsCreated,
    warnings: warnings.length ? warnings : undefined,
  };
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
    const body = (await request.json().catch(() => ({}))) as IrpProxyRequest;
    switch (body.action ?? 'listar') {
      case 'listar':
        return jsonResponse(await handleListar(body));
      case 'detalhe':
        return jsonResponse(await handleDetalhe(body));
      case 'itens':
        return jsonResponse(await handleItens(body));
      case 'locais-item':
        return jsonResponse(await handleLocaisItem(body));
      case 'manifestacoes':
        return jsonResponse(await handleManifestacoes(body));
      case 'locais-manifestacao':
        return jsonResponse(await handleLocaisManifestacao(body));
      case 'participacoes':
        return jsonResponse(await handleParticipacoes(body));
      case 'verificar-acompanhadas':
        return jsonResponse(await handleVerificarAcompanhadas(body));
      default:
        return jsonResponse({ error: 'Acao invalida para consulta de IRP.' }, 400);
    }
  } catch (error) {
    return jsonResponse({ error: errorToMessage(error) }, 500);
  }
});
