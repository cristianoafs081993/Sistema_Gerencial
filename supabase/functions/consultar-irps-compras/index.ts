import { DEFAULT_PNCP_UASGS } from '../../../src/lib/licitacoesPncp.ts';
import {
  buildIrpKey,
  buildParticipacaoResumo,
  getIrpSituacaoTone,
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
  action?: 'listar' | 'detalhe' | 'itens' | 'locais-item' | 'manifestacoes' | 'locais-manifestacao' | 'participacoes';
  escopoIfrn?: boolean;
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

  // A API /modulo-irp/1_consultarIrps nao aceita parametro UF diretamente.
  // Quando UF e informada sem UASG especifica, cruzamos com as UASGs ativas do estado (/modulo-uasg/1_consultarUasg).
  if (uf && !uasg) {
    const warnings: string[] = [];
    const [uasgsDoEstado, firstPage] = await Promise.all([
      fetchUasgsByUf(uf),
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
        const padded = normalizeUasgCodePadded(mapped.uasgGerenciadora);
        if (padded && uasgsDoEstado.has(padded)) {
          byKey.set(mapped.key, mapped);
        }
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
        `A consulta nacional excedeu ${MAX_UF_IRP_PAGES * 500} IRPs; filtre tambem por Ano ou Situacao para garantir cobertura completa em ${uf}.`,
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
      default:
        return jsonResponse({ error: 'Acao invalida para consulta de IRP.' }, 400);
    }
  } catch (error) {
    return jsonResponse({ error: errorToMessage(error) }, 500);
  }
});
