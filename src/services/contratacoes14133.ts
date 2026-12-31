import { supabase } from '@/lib/supabase';
import {
  MODALIDADE_DISPENSA,
  MODALIDADE_INEXIGIBILIDADE,
  type Contratacao14133,
  type ItemContratacao14133,
  type ResultadoContratacao14133,
} from '@/lib/contratacoes14133';

export type ListarContratacoes14133Params = {
  ano: number;
  dataInicial?: string;
  dataFinal?: string;
  modalidades?: number[];
  unidadeOrgaoCodigoUnidade?: string;
  escopo?: 'campus' | 'ifrn';
};

export type ListarContratacoes14133Response = {
  ano: number;
  dataInicial: string;
  dataFinal: string;
  modalidades: number[];
  contratacoes: Contratacao14133[];
  totalRegistros: number;
  lastSyncAt?: string | null;
  warnings?: string[];
};

export type ItensCompra14133Response = {
  itens: ItemContratacao14133[];
  resultados: ResultadoContratacao14133[];
  warnings?: string[];
};

export type SyncContratacoes14133Response = {
  runId: string | null;
  status: string;
  ano: number;
  modalidades: number[];
  totalContratacoes: number;
  totalItens: number;
  totalResultados: number;
  warnings?: string[];
};

const PAGE_SIZE = 1000;

async function invokeContratacoesProxy<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('consultar-contratacoes-compras', { body });
  if (error) {
    throw new Error(error.message || 'Falha ao consultar a Edge Function de Contratações.');
  }
  if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
    throw new Error((data as { error: string }).error);
  }
  return data as T;
}

async function fetchLastSyncAt(ano: number): Promise<string | null> {
  const { data } = await supabase
    .from('contratacoes_14133_sync_runs')
    .select('finished_at')
    .eq('ano', ano)
    .in('status', ['success', 'partial_success'])
    .not('finished_at', 'is', null)
    .order('finished_at', { ascending: false })
    .limit(1);

  const row = Array.isArray(data) ? (data[0] as { finished_at?: string | null } | undefined) : undefined;
  return row?.finished_at ?? null;
}

export const contratacoes14133Service = {
  async listar(params: ListarContratacoes14133Params): Promise<ListarContratacoes14133Response> {
    const modalidades =
      params.modalidades && params.modalidades.length > 0
        ? params.modalidades
        : [MODALIDADE_DISPENSA, MODALIDADE_INEXIGIBILIDADE];
    const uasg = params.escopo === 'campus' ? params.unidadeOrgaoCodigoUnidade?.replace(/\D/g, '') : undefined;

    const contratacoes: Contratacao14133[] = [];
    let from = 0;

    while (true) {
      let query = supabase
        .from('contratacoes_14133')
        .select('payload')
        .eq('ano_compra', params.ano)
        .in('modalidade_id', modalidades)
        .order('data_publicacao_pncp', { ascending: false, nullsFirst: false })
        .order('key', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (uasg && uasg.length === 6) {
        query = query.eq('uasg_codigo', uasg);
      }

      const { data, error } = await query;
      if (error) {
        throw new Error(`Erro ao carregar contratações do banco: ${error.message}`);
      }

      const rows = (data ?? []) as Array<{ payload: Contratacao14133 }>;
      for (const row of rows) {
        if (row.payload && !row.payload.contratacaoExcluida) {
          contratacoes.push(row.payload);
        }
      }

      if (rows.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    const lastSyncAt = await fetchLastSyncAt(params.ano);
    const dataInicial = params.dataInicial ?? `${params.ano}-01-01`;
    const dataFinal = params.dataFinal ?? `${params.ano}-12-31`;

    return {
      ano: params.ano,
      dataInicial,
      dataFinal,
      modalidades,
      contratacoes,
      totalRegistros: contratacoes.length,
      lastSyncAt,
      warnings: [],
    };
  },

  async getItensCompra(compra: Contratacao14133): Promise<ItensCompra14133Response> {
    const pncp = compra.numeroControlePncp?.trim() || null;
    const idCompra = compra.idCompra?.trim() || null;

    if (pncp || idCompra) {
      const itensQuery = pncp
        ? supabase.from('contratacoes_14133_itens').select('payload').eq('numero_controle_pncp', pncp)
        : supabase.from('contratacoes_14133_itens').select('payload').eq('id_compra', idCompra!);
      const resQuery = pncp
        ? supabase.from('contratacoes_14133_resultados').select('payload').eq('numero_controle_pncp', pncp)
        : supabase.from('contratacoes_14133_resultados').select('payload').eq('id_compra', idCompra!);

      const [{ data: itensRows }, { data: resRows }] = await Promise.all([itensQuery, resQuery]);
      const cachedItens = ((itensRows ?? []) as Array<{ payload: ItemContratacao14133 }>)
        .map((r) => r.payload)
        .filter(Boolean)
        .sort((a, b) => (a.numeroItem ?? 0) - (b.numeroItem ?? 0));

      if (cachedItens.length > 0) {
        const cachedRes = ((resRows ?? []) as Array<{ payload: ResultadoContratacao14133 }>)
          .map((r) => r.payload)
          .filter(Boolean);
        return {
          itens: cachedItens,
          resultados: cachedRes,
          warnings: [],
        };
      }
    }

    return invokeContratacoesProxy<ItensCompra14133Response>({
      action: 'itens-compra',
      orgaoCnpj: compra.orgaoCnpj ?? undefined,
      anoCompra: compra.anoCompra ?? undefined,
      sequencialCompra: compra.sequencialCompra ?? undefined,
      idCompra: compra.idCompra ?? undefined,
      numeroControlePncp: compra.numeroControlePncp ?? undefined,
      uasgCodigo: compra.uasgCodigo ?? undefined,
      dataPublicacaoPncp: compra.dataPublicacaoPncp ?? undefined,
    });
  },

  async syncYear(ano: number): Promise<SyncContratacoes14133Response> {
    return invokeContratacoesProxy<SyncContratacoes14133Response>({
      action: 'sync',
      ano,
      source: 'manual-ui',
    });
  },
};
