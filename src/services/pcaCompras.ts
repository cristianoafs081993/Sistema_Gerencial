import { supabase } from '@/lib/supabase';
import { irpsComprasService } from '@/services/irpsCompras';
import {
  agruparPcaPorContratacao,
  buildCampiResumoRede,
  buildOportunidadesConjuntas,
  cruzarPcaComBaseSiages,
  type PcaAgregacao,
  type PcaCampusResumoRede,
  type PcaContratacao,
  type PcaContratacaoCruzada,
  type PcaItem,
  type PcaOportunidadeConjunta,
  type PcaOrigensResumo,
  type PcaUnidadePncp,
} from '@/lib/pcaCompras';

const IFRN_CNPJ = '10877412000168';

export type PcaDetalheResponse = {
  ano: number;
  orgao: string;
  codigoUasg: string | null;
  unidadePncp: PcaUnidadePncp | null;
  agregacao: PcaAgregacao | null;
  origens?: PcaOrigensResumo;
  itens: PcaItem[];
  contratacoes: PcaContratacao[];
  totalBruto: number;
  totalDeduplicado: number;
  warnings?: string[];
};

export type PcaRedeIfrnResponse = {
  ano: number;
  orgao: string;
  agregacao: PcaAgregacao | null;
  unidadesPncpCount?: number;
  origens?: PcaOrigensResumo;
  totalBruto: number;
  totalDeduplicado: number;
  totalContratacoes: number;
  oportunidadesConjuntas: PcaOportunidadeConjunta[];
  resumoPorCampus: PcaCampusResumoRede[];
  lastSyncAt?: string | null;
  warnings?: string[];
};

export type PcaCampusDashboardData = {
  ano: number;
  campusUasg: string;
  unidadePncp: PcaUnidadePncp | null;
  agregacaoOrgao: PcaAgregacao | null;
  origens: PcaOrigensResumo | null;
  totalBrutoApi: number;
  totalItensDeduplicados: number;
  contratacoes: PcaContratacaoCruzada[];
  resumoBaseCampus: {
    irpsNoAnoCount: number;
    pregoesNoAnoCount: number;
    atasVigentesCount: number;
    contratosAtivosCount: number;
  };
  lastSyncAt?: string | null;
  warnings?: string[];
};

async function invokePgcProxy<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('consultar-pgc-compras', { body });
  if (error) throw error;
  if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
    throw new Error((data as { error: string }).error);
  }
  return data as T;
}

async function fetchAllPcaRows<T>(
  queryBuilder: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
  pageSize = 1000,
  maxPages = 10,
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await queryBuilder(from, to);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as T[];
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return all;
}

function summarizeOrigensFromItens(itens: PcaItem[]): PcaOrigensResumo {
  let itensEnriquecidosCount = 0;
  let itensSomentePncpCount = 0;
  let itensSomentePgcCount = 0;
  for (const item of itens) {
    if (item.fonte === 'pncp+pgc') itensEnriquecidosCount += 1;
    else if (item.fonte === 'pncp') itensSomentePncpCount += 1;
    else itensSomentePgcCount += 1;
  }
  return {
    pncpItensCount: itensEnriquecidosCount + itensSomentePncpCount,
    pgcBrutoCount: itensEnriquecidosCount + itensSomentePgcCount,
    pgcDeduplicadoCount: itensEnriquecidosCount + itensSomentePgcCount,
    itensEnriquecidosCount,
    itensSomentePncpCount,
    itensSomentePgcCount,
  };
}

async function getLastPcaSyncRun(ano: number): Promise<{
  lastSyncAt: string | null;
  agregacao: PcaAgregacao | null;
  origens: PcaOrigensResumo | null;
}> {
  const { data } = await supabase
    .from('pca_sync_runs')
    .select('finished_at, started_at, agregacao, origens')
    .eq('ano', ano)
    .in('status', ['success', 'partial_success'])
    .order('started_at', { ascending: false })
    .limit(1);
  const row = (data ?? [])[0] as {
    finished_at?: string | null;
    started_at?: string | null;
    agregacao?: PcaAgregacao | null;
    origens?: PcaOrigensResumo | null;
  } | undefined;
  return {
    lastSyncAt: row?.finished_at ?? row?.started_at ?? null,
    agregacao: row?.agregacao ?? null,
    origens: row?.origens ?? null,
  };
}

export function extractPregaoItemCodes(rawData: unknown): string[] {
  if (!rawData || typeof rawData !== 'object') return [];
  const itens = (rawData as { itens?: unknown }).itens;
  if (!Array.isArray(itens)) return [];
  const codes = new Set<string>();
  for (const item of itens) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const code =
      rec.catalogoCodigoItem ??
      rec.codItemCatalogo ??
      rec.codigoItem ??
      rec.codigoCatalogo;
    if (code !== null && code !== undefined && String(code).trim()) {
      codes.add(String(code).trim());
    }
  }
  return Array.from(codes);
}

export const pcaComprasService = {
  async getCampusPcaContext(campusUasg: string, ano: number): Promise<PcaCampusDashboardData> {
    const [unidadeRes, itensRows, syncMeta, irpsData, pregoesRes, atasRes, contratosRes] = await Promise.all([
      supabase
        .from('pca_unidades')
        .select('payload')
        .eq('ano_pca', ano)
        .eq('codigo_uasg', campusUasg)
        .limit(1),
      fetchAllPcaRows<{ payload: PcaItem }>((from, to) =>
        supabase
          .from('pca_itens')
          .select('payload')
          .eq('ano_pca', ano)
          .eq('codigo_uasg', campusUasg)
          .range(from, to),
      ),
      getLastPcaSyncRun(ano),
      irpsComprasService
        .list({ uasgGerenciadora: campusUasg, anoIrp: ano, tamanhoPagina: 100 })
        .catch(() => ({ resultado: [], totalRegistros: 0, totalPaginas: 0, paginasRestantes: 0 })),
      supabase
        .from('licitacoes_pncp')
        .select('numero_controle_pncp, numero_compra, ano_compra, objeto_compra, valor_total_estimado, valor_total_homologado, srp, raw_data')
        .eq('uasg_codigo', campusUasg)
        .eq('ano_compra', ano)
        .limit(300),
      supabase
        .from('atas_registro_precos_resumo')
        .select('ata_key, numero_ata, numero_compra, ano_compra, objeto, data_vigencia_final')
        .eq('unidade_gerenciadora_codigo', campusUasg)
        .gte('data_vigencia_final', `${ano}-01-01`)
        .limit(300),
      supabase
        .from('contratos_api')
        .select('id, numero, fornecedor_nome, objeto, valor_global, vigencia_fim_derivada, raw_data')
        .eq('situacao_derivada', true)
        .or(`unidade_codigo.eq.${campusUasg},unidade_origem_codigo.eq.${campusUasg}`)
        .limit(300),
    ]);

    const unidadePncp = ((unidadeRes.data ?? [])[0] as { payload?: PcaUnidadePncp } | undefined)?.payload ?? null;
    const itens = itensRows.map((r) => r.payload).filter(Boolean);
    const contratacoes = agruparPcaPorContratacao(itens);
    const origens = summarizeOrigensFromItens(itens);

    const ataRows = (atasRes.data ?? []) as Array<{
      ata_key: string;
      numero_ata: string;
      numero_compra: string | null;
      ano_compra: number | null;
      objeto: string | null;
      data_vigencia_final: string | null;
    }>;

    // Carrega codigos CATMAT/CATSER dos itens das atas para cruzamento exato com o PCA
    const ataCodesByKey = new Map<string, string[]>();
    if (ataRows.length > 0) {
      const { data: ataItens } = await supabase
        .from('atas_registro_precos_itens')
        .select('ata_key, codigo_item')
        .in('ata_key', ataRows.map((a) => a.ata_key).slice(0, 100))
        .limit(2000);
      for (const row of (ataItens ?? []) as Array<{ ata_key: string; codigo_item: string | null }>) {
        if (!row.codigo_item) continue;
        const list = ataCodesByKey.get(row.ata_key) ?? [];
        list.push(row.codigo_item);
        ataCodesByKey.set(row.ata_key, list);
      }
    }

    const pregoes = ((pregoesRes.data ?? []) as Array<{
      numero_controle_pncp: string;
      numero_compra: string | null;
      ano_compra: number;
      objeto_compra: string | null;
      valor_total_estimado: number | null;
      valor_total_homologado: number | null;
      srp: boolean | null;
      raw_data: Record<string, unknown> | null;
    }>).map((row) => ({
      numeroControlePncp: row.numero_controle_pncp,
      numeroCompra: row.numero_compra,
      anoCompra: row.ano_compra,
      modalidade: row.raw_data?.modalidadeNome ? String(row.raw_data.modalidadeNome) : null,
      objeto: row.objeto_compra,
      valorEstimado: row.valor_total_estimado !== null ? Number(row.valor_total_estimado) : null,
      valorHomologado: row.valor_total_homologado !== null ? Number(row.valor_total_homologado) : null,
      srp: row.srp,
      codigosItens: extractPregaoItemCodes(row.raw_data),
    }));

    const atas = ataRows.map((row) => ({
      ataKey: row.ata_key,
      numeroAta: row.numero_ata,
      numeroCompra: row.numero_compra,
      anoCompra: row.ano_compra,
      objeto: row.objeto,
      vigenciaFinal: row.data_vigencia_final,
      codigosItens: ataCodesByKey.get(row.ata_key) ?? [],
    }));

    const contratos = ((contratosRes.data ?? []) as Array<{
      id: string;
      numero: string;
      fornecedor_nome: string | null;
      objeto: string | null;
      valor_global: number | null;
      vigencia_fim_derivada: string | null;
      raw_data: Record<string, unknown> | null;
    }>).map((row) => ({
      id: row.id,
      numero: row.numero,
      fornecedorNome: row.fornecedor_nome,
      objeto: row.objeto,
      valorGlobal: row.valor_global !== null ? Number(row.valor_global) : null,
      vigenciaFim: row.vigencia_fim_derivada,
      licitacaoNumero: row.raw_data?.licitacao_numero ? String(row.raw_data.licitacao_numero) : null,
      modalidade: row.raw_data?.modalidade ? String(row.raw_data.modalidade) : null,
    }));

    const contratacoesCruzadas = cruzarPcaComBaseSiages({
      contratacoes,
      irps: irpsData.resultado ?? [],
      pregoes,
      atas,
      contratos,
    });

    const warnings: string[] = [];
    if (!syncMeta.lastSyncAt && itens.length === 0) {
      warnings.push(`O PCA ${ano} ainda não foi sincronizado para o banco do SIAGES.`);
    }

    return {
      ano,
      campusUasg,
      unidadePncp,
      agregacaoOrgao: syncMeta.agregacao,
      origens,
      totalBrutoApi: itens.length,
      totalItensDeduplicados: itens.length,
      contratacoes: contratacoesCruzadas,
      resumoBaseCampus: {
        irpsNoAnoCount: (irpsData.resultado ?? []).length,
        pregoesNoAnoCount: pregoes.length,
        atasVigentesCount: atas.length,
        contratosAtivosCount: contratos.length,
      },
      lastSyncAt: syncMeta.lastSyncAt,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  },

  async getRedeIfrnPca(ano: number): Promise<PcaRedeIfrnResponse> {
    const [unidadesRes, itensRows, syncMeta] = await Promise.all([
      supabase.from('pca_unidades').select('codigo_uasg').eq('ano_pca', ano),
      fetchAllPcaRows<{ payload: PcaItem }>((from, to) =>
        supabase.from('pca_itens').select('payload').eq('ano_pca', ano).range(from, to),
      ),
      getLastPcaSyncRun(ano),
    ]);

    const itens = itensRows.map((r) => r.payload).filter(Boolean);
    const contratacoes = agruparPcaPorContratacao(itens);
    const oportunidadesConjuntas = buildOportunidadesConjuntas(itens);
    const resumoPorCampus = buildCampiResumoRede(contratacoes);
    const origens = summarizeOrigensFromItens(itens);
    const warnings: string[] = [];
    if (!syncMeta.lastSyncAt && itens.length === 0) {
      warnings.push(`O PCA ${ano} da rede IFRN ainda não foi sincronizado para o banco do SIAGES.`);
    }

    return {
      ano,
      orgao: IFRN_CNPJ,
      agregacao: syncMeta.agregacao,
      unidadesPncpCount: (unidadesRes.data ?? []).length || resumoPorCampus.length,
      origens,
      totalBruto: itens.length,
      totalDeduplicado: itens.length,
      totalContratacoes: contratacoes.length,
      oportunidadesConjuntas,
      resumoPorCampus,
      lastSyncAt: syncMeta.lastSyncAt,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  },

  async syncYear(ano: number) {
    return invokePgcProxy<{ orgao: string; results: Array<{ ano: number; status: string; totalItens: number }> }>({
      action: 'sync',
      ano,
      source: 'manual',
    });
  },
};
