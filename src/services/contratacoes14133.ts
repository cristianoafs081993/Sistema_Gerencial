import { supabase } from '@/lib/supabase';
import {
  MODALIDADE_DISPENSA,
  buildDossieFornecedor,
  calcularFracionamentoArt75,
  formatCnpjCpf,
  normalizeDocumentNumber,
  type Contratacao14133,
  type DossieFornecedorResumo,
  type ItemContratacao14133,
  type ResultadoContratacao14133,
  type ResumoFracionamentoArt75,
} from '@/lib/contratacoes14133';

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

export type FracionamentoArt75Response = {
  ano: number;
  uasg: string;
  resumo: ResumoFracionamentoArt75;
  contratacoesDispensas: Contratacao14133[];
  totalItensLidos: number;
  totalResultadosLidos: number;
  lastSyncAt?: string | null;
  warnings?: string[];
};

export type ItensCompra14133Response = {
  itens: ItemContratacao14133[];
  resultados: ResultadoContratacao14133[];
  warnings?: string[];
};

export type ContratoFornecedorSiages = {
  id: string;
  numero: string;
  objeto: string | null;
  valorGlobal: number | null;
  vigenciaFim: string | null;
  situacaoDerivada: boolean | null;
  unidadeCodigo: string | null;
  unidadeNomeResumido: string | null;
};

export type AtaItemFornecedorSiages = {
  ataKey: string;
  numeroAta: string;
  unidadeGerenciadoraCodigo: string | null;
  numeroItem: number | null;
  codigoItem: string | null;
  descricaoItem: string | null;
  quantidadeHomologada: number | null;
  valorUnitario: number | null;
  valorTotal: number | null;
};

export type DossieFornecedorCompletoResponse = {
  ano: number;
  escopo: 'campus' | 'ifrn' | 'brasil';
  dossie: DossieFornecedorResumo;
  contratosSiages: ContratoFornecedorSiages[];
  atasItensSiages: AtaItemFornecedorSiages[];
  lastSyncAt?: string | null;
  warnings?: string[];
};

async function invokeContratacoesProxy<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('consultar-contratacoes-compras', { body });
  if (error) throw error;
  if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
    throw new Error((data as { error: string }).error);
  }
  return data as T;
}

async function fetchAllRows<T>(
  queryBuilder: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
  pageSize = 1000,
  maxPages = 8,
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

async function getLastSyncTimestamp(ano: number): Promise<string | null> {
  const { data } = await supabase
    .from('contratacoes_14133_sync_runs')
    .select('finished_at, started_at, status')
    .eq('ano', ano)
    .in('status', ['success', 'partial_success'])
    .order('started_at', { ascending: false })
    .limit(1);
  const row = (data ?? [])[0] as { finished_at?: string | null; started_at?: string | null } | undefined;
  return row?.finished_at ?? row?.started_at ?? null;
}

export const contratacoes14133Service = {
  async listar(params: {
    ano: number;
    modalidades: number[];
    unidadeOrgaoCodigoUnidade?: string;
    orgaoEntidadeCnpj?: string;
    escopo?: 'campus' | 'ifrn' | 'brasil';
    objetoCompra?: string;
  }): Promise<ListarContratacoes14133Response> {
    const uasg = params.unidadeOrgaoCodigoUnidade?.replace(/\D/g, '');
    const [rows, lastSyncAt] = await Promise.all([
      fetchAllRows<{ payload: Contratacao14133 }>((from, to) => {
        let q = supabase
          .from('contratacoes_14133')
          .select('payload')
          .eq('ano_compra', params.ano)
          .order('data_publicacao_pncp', { ascending: false, nullsFirst: false })
          .range(from, to);
        if (params.modalidades.length > 0) {
          q = q.in('modalidade_id', params.modalidades);
        }
        if (uasg && uasg.length === 6) {
          q = q.eq('uasg_codigo', uasg);
        }
        return q;
      }),
      getLastSyncTimestamp(params.ano),
    ]);

    const contratacoes = rows.map((r) => r.payload).filter(Boolean);
    const warnings: string[] = [];
    if (!lastSyncAt && contratacoes.length === 0) {
      warnings.push(`O ano ${params.ano} ainda não possui carga sincronizada no banco do SIAGES.`);
    }

    return {
      ano: params.ano,
      dataInicial: `${params.ano}-01-01`,
      dataFinal: `${params.ano}-12-31`,
      modalidades: params.modalidades,
      contratacoes,
      totalRegistros: contratacoes.length,
      lastSyncAt,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  },

  async getFracionamento(params: {
    ano: number;
    unidadeOrgaoCodigoUnidade: string;
  }): Promise<FracionamentoArt75Response> {
    const uasg = params.unidadeOrgaoCodigoUnidade.replace(/\D/g, '');

    const [dispensasRows, itensRows, resultadosRows, lastSyncAt] = await Promise.all([
      fetchAllRows<{ payload: Contratacao14133 }>((from, to) =>
        supabase
          .from('contratacoes_14133')
          .select('payload')
          .eq('ano_compra', params.ano)
          .eq('modalidade_id', MODALIDADE_DISPENSA)
          .eq('uasg_codigo', uasg)
          .order('data_publicacao_pncp', { ascending: false, nullsFirst: false })
          .range(from, to),
      ),
      fetchAllRows<{ payload: ItemContratacao14133 }>((from, to) =>
        supabase
          .from('contratacoes_14133_itens')
          .select('payload')
          .eq('ano_compra', params.ano)
          .eq('uasg_codigo', uasg)
          .range(from, to),
      ),
      fetchAllRows<{ payload: ResultadoContratacao14133 }>((from, to) =>
        supabase
          .from('contratacoes_14133_resultados')
          .select('payload')
          .eq('ano_compra', params.ano)
          .eq('uasg_codigo', uasg)
          .range(from, to),
      ),
      getLastSyncTimestamp(params.ano),
    ]);

    const contratacoesDispensas = dispensasRows.map((r) => r.payload).filter(Boolean);
    const itens = itensRows.map((r) => r.payload).filter(Boolean);
    const resultados = resultadosRows.map((r) => r.payload).filter(Boolean);

    const resumo = calcularFracionamentoArt75({
      ano: params.ano,
      contratacoes: contratacoesDispensas,
      itens,
      resultados,
    });

    return {
      ano: params.ano,
      uasg,
      resumo,
      contratacoesDispensas,
      totalItensLidos: itens.length,
      totalResultadosLidos: resultados.length,
      lastSyncAt,
    };
  },

  async getItensCompra(compra: Contratacao14133): Promise<ItensCompra14133Response> {
    const filters: string[] = [];
    if (compra.numeroControlePncp) filters.push(`numero_controle_pncp.eq.${compra.numeroControlePncp}`);
    if (compra.idCompra) filters.push(`id_compra.eq.${compra.idCompra}`);

    if (filters.length > 0) {
      const orClause = filters.join(',');
      const [itensRes, resultadosRes] = await Promise.all([
        supabase.from('contratacoes_14133_itens').select('payload').or(orClause).limit(500),
        supabase.from('contratacoes_14133_resultados').select('payload').or(orClause).limit(500),
      ]);

      const cachedItens = ((itensRes.data ?? []) as Array<{ payload: ItemContratacao14133 }>)
        .map((r) => r.payload)
        .filter(Boolean)
        .sort((a, b) => (a.numeroItem ?? 0) - (b.numeroItem ?? 0));
      const cachedResultados = ((resultadosRes.data ?? []) as Array<{ payload: ResultadoContratacao14133 }>)
        .map((r) => r.payload)
        .filter(Boolean);

      if (cachedItens.length > 0) {
        return {
          itens: cachedItens,
          resultados: cachedResultados,
        };
      }
    }

    // Fallback sob demanda somente para compras ainda sem itens no cache (o proxy ja persiste no Supabase)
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

  async getDossieFornecedor(params: {
    niFornecedor: string;
    ano: number;
    escopo: 'campus' | 'ifrn' | 'brasil';
    unidadeOrgaoCodigoUnidade?: string;
  }): Promise<DossieFornecedorCompletoResponse> {
    const cleanNi = normalizeDocumentNumber(params.niFornecedor);
    const formattedNi = formatCnpjCpf(cleanNi);
    const docVariants = Array.from(new Set([cleanNi, formattedNi].filter(Boolean)));
    const uasg = params.unidadeOrgaoCodigoUnidade?.replace(/\D/g, '');

    const dossiePromise =
      params.escopo === 'brasil'
        ? invokeContratacoesProxy<{
            ano: number;
            escopo: 'campus' | 'ifrn' | 'brasil';
            dossie: DossieFornecedorResumo;
            warnings?: string[];
          }>({
            action: 'dossie-fornecedor',
            niFornecedor: cleanNi,
            ano: params.ano,
            escopo: params.escopo,
            unidadeOrgaoCodigoUnidade: params.unidadeOrgaoCodigoUnidade,
          })
        : Promise.all([
            fetchAllRows<{ payload: ResultadoContratacao14133 }>((from, to) => {
              let q = supabase
                .from('contratacoes_14133_resultados')
                .select('payload')
                .eq('ni_fornecedor', cleanNi)
                .eq('ano_compra', params.ano)
                .range(from, to);
              if (params.escopo === 'campus' && uasg && uasg.length === 6) {
                q = q.eq('uasg_codigo', uasg);
              }
              return q;
            }),
            getLastSyncTimestamp(params.ano),
          ]).then(([rows, lastSyncAt]) => ({
            ano: params.ano,
            escopo: params.escopo,
            dossie: buildDossieFornecedor(
              cleanNi,
              rows.map((r) => r.payload).filter(Boolean),
            ),
            lastSyncAt,
            warnings: undefined as string[] | undefined,
          }));

    const [dossieRes, contratosRes, atasRes] = await Promise.all([
      dossiePromise,
      docVariants.length > 0
        ? supabase
            .from('contratos_api')
            .select('id, numero, objeto, valor_global, vigencia_fim_derivada, situacao_derivada, unidade_codigo, unidade_nome_resumido')
            .in('fornecedor_documento', docVariants)
            .order('vigencia_fim_derivada', { ascending: false, nullsFirst: false })
            .limit(40)
        : Promise.resolve({ data: [] }),
      docVariants.length > 0
        ? supabase
            .from('atas_registro_precos_itens')
            .select('ata_key, numero_ata, unidade_gerenciadora_codigo, numero_item, codigo_item, descricao_item, quantidade_homologada, valor_unitario, valor_total')
            .in('fornecedor_ni', docVariants)
            .limit(80)
        : Promise.resolve({ data: [] }),
    ]);

    const contratosSiages: ContratoFornecedorSiages[] = ((contratosRes.data ?? []) as Array<{
      id: string;
      numero: string;
      objeto: string | null;
      valor_global: number | null;
      vigencia_fim_derivada: string | null;
      situacao_derivada: boolean | null;
      unidade_codigo: string | null;
      unidade_nome_resumido: string | null;
    }>).map((row) => ({
      id: row.id,
      numero: row.numero,
      objeto: row.objeto,
      valorGlobal: row.valor_global !== null ? Number(row.valor_global) : null,
      vigenciaFim: row.vigencia_fim_derivada,
      situacaoDerivada: row.situacao_derivada,
      unidadeCodigo: row.unidade_codigo,
      unidadeNomeResumido: row.unidade_nome_resumido,
    }));

    const atasItensSiages: AtaItemFornecedorSiages[] = ((atasRes.data ?? []) as Array<{
      ata_key: string;
      numero_ata: string;
      unidade_gerenciadora_codigo: string | null;
      numero_item: number | null;
      codigo_item: string | null;
      descricao_item: string | null;
      quantidade_homologada: number | null;
      valor_unitario: number | null;
      valor_total: number | null;
    }>).map((row) => ({
      ataKey: row.ata_key,
      numeroAta: row.numero_ata,
      unidadeGerenciadoraCodigo: row.unidade_gerenciadora_codigo,
      numeroItem: row.numero_item,
      codigoItem: row.codigo_item,
      descricaoItem: row.descricao_item,
      quantidadeHomologada: row.quantidade_homologada !== null ? Number(row.quantidade_homologada) : null,
      valorUnitario: row.valor_unitario !== null ? Number(row.valor_unitario) : null,
      valorTotal: row.valor_total !== null ? Number(row.valor_total) : null,
    }));

    return {
      ano: dossieRes.ano,
      escopo: dossieRes.escopo,
      dossie: dossieRes.dossie,
      contratosSiages,
      atasItensSiages,
      lastSyncAt: 'lastSyncAt' in dossieRes ? dossieRes.lastSyncAt : null,
      warnings: dossieRes.warnings,
    };
  },

  async syncYear(ano: number) {
    return invokeContratacoesProxy<{
      status: string;
      ano: number;
      totalContratacoes: number;
      totalItens: number;
      totalResultados: number;
      warnings?: string[];
    }>({
      action: 'sync',
      ano,
      source: 'manual',
    });
  },
};
