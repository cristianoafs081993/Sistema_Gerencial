import { supabase } from '@/lib/supabase';
import { irpsComprasService } from '@/services/irpsCompras';
import {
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
    const [pgcData, irpsData, pregoesRes, atasRes, contratosRes] = await Promise.all([
      invokePgcProxy<PcaDetalheResponse>({ action: 'detalhe', codigoUasg: campusUasg, ano }),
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
      contratacoes: pgcData.contratacoes ?? [],
      irps: irpsData.resultado ?? [],
      pregoes,
      atas,
      contratos,
    });

    return {
      ano,
      campusUasg,
      unidadePncp: pgcData.unidadePncp ?? null,
      agregacaoOrgao: pgcData.agregacao,
      origens: pgcData.origens ?? null,
      totalBrutoApi: pgcData.totalBruto,
      totalItensDeduplicados: pgcData.totalDeduplicado,
      contratacoes: contratacoesCruzadas,
      resumoBaseCampus: {
        irpsNoAnoCount: (irpsData.resultado ?? []).length,
        pregoesNoAnoCount: pregoes.length,
        atasVigentesCount: atas.length,
        contratosAtivosCount: contratos.length,
      },
      warnings: pgcData.warnings,
    };
  },

  async getRedeIfrnPca(ano: number): Promise<PcaRedeIfrnResponse> {
    return invokePgcProxy<PcaRedeIfrnResponse>({ action: 'rede-ifrn', ano });
  },
};
