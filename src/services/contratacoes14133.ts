import { supabase } from '@/lib/supabase';
import {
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
  warnings?: string[];
};

export type FracionamentoArt75Response = {
  ano: number;
  uasg: string;
  resumo: ResumoFracionamentoArt75;
  contratacoesDispensas: Contratacao14133[];
  totalItensLidos: number;
  totalResultadosLidos: number;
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

export const contratacoes14133Service = {
  async listar(params: {
    ano: number;
    modalidades: number[];
    unidadeOrgaoCodigoUnidade?: string;
    orgaoEntidadeCnpj?: string;
    escopo?: 'campus' | 'ifrn' | 'brasil';
    objetoCompra?: string;
  }): Promise<ListarContratacoes14133Response> {
    return invokeContratacoesProxy<ListarContratacoes14133Response>({
      action: 'listar',
      ...params,
    });
  },

  async getFracionamento(params: {
    ano: number;
    unidadeOrgaoCodigoUnidade: string;
  }): Promise<FracionamentoArt75Response> {
    return invokeContratacoesProxy<FracionamentoArt75Response>({
      action: 'fracionamento',
      ...params,
    });
  },

  async getItensCompra(compra: Contratacao14133): Promise<ItensCompra14133Response> {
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

    const [proxyRes, contratosRes, atasRes] = await Promise.all([
      invokeContratacoesProxy<{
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
      }),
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
      ano: proxyRes.ano,
      escopo: proxyRes.escopo,
      dossie: proxyRes.dossie,
      contratosSiages,
      atasItensSiages,
      warnings: proxyRes.warnings,
    };
  },
};
