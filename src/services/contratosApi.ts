import { supabase } from '@/lib/supabase';
import { isContratoApiCampusEmpenho } from '@/utils/contratosApiStatus';
import { normalizeContratoNumero } from '@/utils/contratosSync';
import { DEFAULT_IFRN_CAMPUS_UASG } from '@/lib/ifrnCampuses';
import { fetchAllSupabasePages } from '@/lib/supabasePagination';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchLiquidacoesPorEmpenhos, type ContratoApiPublicLiquidacaoRow } from '@/services/contratosLiquidacoes';


const DEFAULT_UASG = DEFAULT_IFRN_CAMPUS_UASG;
const DEFAULT_PUBLIC_LIQUIDACOES_UASGS = [DEFAULT_UASG, '158155'];
const CONTRATOS_API_SYNC_RUNS_SELECT = 'id,unidade_codigo,started_at,finished_at,status,contratos_ativos,contratos_inativos,contratos_upserted,empenhos_upserted,faturas_upserted,itens_upserted,historicos_upserted,fatura_itens_upserted,fatura_empenhos_upserted,arquivos_compras_upserted,recursos_complementares_upserted,error_message,details';
const CONTRATOS_API_SYNC_RUNS_LEGACY_SELECT = 'id,unidade_codigo,started_at,finished_at,status,contratos_ativos,contratos_inativos,contratos_upserted,empenhos_upserted,faturas_upserted,itens_upserted,historicos_upserted,fatura_itens_upserted,fatura_empenhos_upserted,error_message,details';
const CONTRATOS_API_HISTORICO_SELECT = 'id, contrato_api_id, api_historico_id, numero, tipo, qualificacao_termo, observacao, ug, codigo_unidade_origem, nome_unidade_origem, data_assinatura, data_publicacao, vigencia_inicio, vigencia_fim, valor_inicial, valor_global, num_parcelas, valor_parcela, novo_valor_global, novo_num_parcelas, novo_valor_parcela, data_inicio_novo_valor, retroativo, retroativo_valor, situacao_contrato';
const CONTRATOS_API_FATURA_SELECT = 'id, contrato_api_id, api_fatura_id, numero_instrumento_cobranca, mes_referencia, ano_referencia, situacao, valor_bruto, valor_liquido, data_emissao, data_vencimento, data_pagamento, data_ateste, data_protocolo, processo, chave_nfe, justificativa, informacao_complementar, repactuacao, juros, multa, glosa, raw_data';
const CONTRATOS_API_FATURA_LEGACY_SELECT = 'id, contrato_api_id, api_fatura_id, numero_instrumento_cobranca, mes_referencia, ano_referencia, situacao, valor_bruto, valor_liquido, data_emissao, data_vencimento, data_pagamento, raw_data';
// Versão enxuta para o painel de gasto mensal: o raw_data completo (itens faturados, referências,
// dados do fornecedor) é ~85% do tráfego e o gráfico só lê contratante, número, tipo e empenhos.
const RAW_DATA_RESUMO_KEYS = ['contratante', 'contratante_codigo', 'unidade_contrato', 'numero', 'tipolistafatura', 'tipo_lista_fatura', 'tipo_documento', 'tipo', 'dados_empenho'] as const;
const RAW_DATA_RESUMO_SELECT = RAW_DATA_RESUMO_KEYS.map((key) => `rd_${key}:raw_data->${key}`).join(', ');
const CONTRATOS_API_FATURA_RESUMO_SELECT = `id, contrato_api_id, api_fatura_id, numero_instrumento_cobranca, mes_referencia, ano_referencia, situacao, valor_bruto, valor_liquido, data_emissao, data_vencimento, data_pagamento, processo, justificativa, informacao_complementar, ${RAW_DATA_RESUMO_SELECT}`;
const CONTRATOS_API_FATURA_RESUMO_LEGACY_SELECT = `id, contrato_api_id, api_fatura_id, numero_instrumento_cobranca, mes_referencia, ano_referencia, situacao, valor_bruto, valor_liquido, data_emissao, data_vencimento, data_pagamento, ${RAW_DATA_RESUMO_SELECT}`;
const MIGRATION_REQUIRED_MESSAGE =
  'MIGRATION_REQUIRED: tabelas do módulo de contratos API ainda não existem no banco. Aplique as migrations do Supabase.';

export interface ContratoApiRow {
  id: string;
  api_contrato_id: number;
  numero: string;
  fornecedor_nome: string | null;
  fornecedor_documento?: string | null;
  unidade_codigo: string | null;
  unidade_nome: string | null;
  unidade_origem_codigo: string | null;
  unidade_origem_nome: string | null;
  objeto: string | null;
  processo: string | null;
  vigencia_inicio: string | null;
  vigencia_fim: string | null;
  vigencia_inicio_derivada?: string | null;
  vigencia_fim_derivada?: string | null;
  valor_global: number | null;
  valor_acumulado: number | null;
  situacao: boolean | null;
  situacao_derivada?: boolean | null;
  situacao_derivada_motivo?: string | null;
  campus_scope_reason?: string | null;
  updated_at: string;
  categoria?: string | null;
  prorrogavel?: string | null;
  modalidade?: string | null;
  licitacao_numero?: string | null;
  unidade_compra?: string | null;
  pncp_sequencial?: number | null;
  pncp_ano?: number | null;
  pncp_control_number?: string | null;
  pncp_has_record?: boolean | null;
  pncp_documentos_checked_at?: string | null;
  pncp_documentos_count?: number | null;
  pncp_instrumentos_checked_at?: string | null;
  pncp_instrumentos_count?: number | null;
  pncp_sync_error?: string | null;
}

export interface ContratoApiEmpenhoRow {
  id: string;
  contrato_api_id: string;
  api_empenho_id: number;
  numero: string;
  unidade_gestora: string | null;
  gestao: string | null;
  data_emissao: string | null;
  credor: string | null;
  fonte_recurso: string | null;
  plano_interno: string | null;
  natureza_despesa: string | null;
  valor_empenhado: number | null;
  valor_a_liquidar: number | null;
  valor_liquidado: number | null;
  valor_pago: number | null;
  rp_inscrito: number | null;
  rp_a_liquidar?: number | null;
  rp_liquidado?: number | null;
  rp_pago?: number | null;
  rp_a_pagar: number | null;
  raw_data?: Record<string, unknown> | null;
}

export interface ContratoApiFaturaRow {
  id: string;
  contrato_api_id: string;
  api_fatura_id: number;
  numero_instrumento_cobranca: string | null;
  mes_referencia?: string | null;
  ano_referencia?: string | null;
  situacao: string | null;
  valor_bruto: number | null;
  valor_liquido: number | null;
  data_emissao: string | null;
  data_vencimento?: string | null;
  data_pagamento: string | null;
  data_ateste?: string | null;
  data_protocolo?: string | null;
  processo?: string | null;
  chave_nfe?: string | null;
  justificativa?: string | null;
  informacao_complementar?: string | null;
  repactuacao?: string | null;
  juros?: number | null;
  multa?: number | null;
  glosa?: number | null;
  raw_data?: Record<string, unknown> | null;
}

export interface ContratoApiItemRow {
  id: string;
  contrato_api_id: string;
  api_item_id: number;
  catmatseritem_id: string | null;
  descricao_complementar: string | null;
  quantidade: number | null;
  valor_unitario: number | null;
  valor_total: number | null;
  numero_item_compra: string | null;
  historico_item?: Array<Record<string, unknown>> | null;
}

export interface ContratoApiFaturaItemRow {
  id: string;
  contrato_api_id: string;
  contrato_api_fatura_id: string;
  contrato_api_item_id: string | null;
  api_item_id: number;
  quantidade_faturado: number | null;
  valor_unitario_faturado: number | null;
  valor_total_faturado: number | null;
}

export interface ContratoApiFaturaEmpenhoRow {
  id: string;
  contrato_api_id: string;
  contrato_api_fatura_id: string;
  contrato_api_empenho_id: string | null;
  api_empenho_id: number | null;
  numero_empenho: string | null;
  valor_empenho: number | null;
  subelemento: string | null;
}

export interface ContratoApiHistoricoRow {
  id: string;
  contrato_api_id: string;
  api_historico_id: number;
  numero: string | null;
  tipo: string | null;
  qualificacao_termo: Array<Record<string, unknown>> | null;
  observacao: string | null;
  ug: string | null;
  codigo_unidade_origem: string | null;
  nome_unidade_origem: string | null;
  data_assinatura: string | null;
  data_publicacao: string | null;
  vigencia_inicio: string | null;
  vigencia_fim: string | null;
  valor_inicial: number | null;
  valor_global: number | null;
  num_parcelas: number | null;
  valor_parcela: number | null;
  novo_valor_global: number | null;
  novo_num_parcelas: number | null;
  novo_valor_parcela: number | null;
  data_inicio_novo_valor: string | null;
  retroativo: string | null;
  retroativo_valor: number | null;
  situacao_contrato: string | null;
}

export interface ContratoApiDocumentoRow {
  id: string;
  contrato_api_id: string;
  sequencial_documento: number;
  titulo: string;
  tipo_documento_id?: number | null;
  tipo_documento_nome: string;
  url: string;
  uri?: string | null;
  data_publicacao_pncp?: string | null;
  tamanho?: number | null;
  raw_data?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export interface ContratoApiComprasDocumentoRow {
  id: string;
  contrato_api_id: string;
  api_arquivo_id: number;
  tipo?: string | null;
  processo?: string | null;
  descricao?: string | null;
  url: string;
  origem?: string | null;
  link_sei?: string | null;
  raw_data?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export type ContratoApiRecursoTipo =
  | 'cronograma' | 'garantias' | 'responsaveis' | 'prepostos'
  | 'ocorrencias' | 'despesas_acessorias' | 'terceirizados';

export interface ContratoApiRecursoRow {
  id: string;
  contrato_api_id: string;
  tipo_recurso: ContratoApiRecursoTipo;
  api_registro_id: number;
  titulo?: string | null;
  descricao?: string | null;
  situacao?: string | null;
  data_inicio?: string | null;
  data_fim?: string | null;
  vencimento?: string | null;
  valor?: number | null;
  raw_data?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export interface ContratoApiInstrumentoCobrancaRow {
  id: string;
  contrato_api_id: string;
  sequencial_instrumento_cobranca: number;
  tipo_id?: number | null;
  tipo_nome: string;
  tipo_descricao?: string | null;
  numero_instrumento_cobranca: string;
  data_emissao?: string | null;
  chave_nfe?: string | null;
  data_consulta_nfe?: string | null;
  status_response_nfe?: string | null;
  valor_nota_fiscal?: number | null;
  serie?: string | null;
  tipo_evento_mais_recente?: string | null;
  data_tipo_evento_mais_recente?: string | null;
  nome_fornecedor?: string | null;
  cnpj_fornecedor?: string | null;
  municipio_fornecedor?: string | null;
  itens?: Array<{
    numeroProduto: string;
    descricaoProdutoServico: string;
    codigoNcmSh?: string | null;
    ncmSh?: string | null;
    cfop?: string | null;
    quantidade: string | number;
    unidade: string;
    valorUnitario: string | number;
    valor: string | number;
  }>;
  eventos?: Array<{
    codigoEvento?: string;
    descricaoEvento?: string;
    dataEvento?: string;
    sequencialEvento?: number;
  }>;
  raw_data?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export interface ContratoApiDetails {
  historico: ContratoApiHistoricoRow[];
  empenhos: ContratoApiEmpenhoRow[];
  itens: ContratoApiItemRow[];
  faturas: ContratoApiFaturaRow[];
  faturaItens: ContratoApiFaturaItemRow[];
  faturaEmpenhos: ContratoApiFaturaEmpenhoRow[];
  documentos?: ContratoApiDocumentoRow[];
  documentosCompras?: ContratoApiComprasDocumentoRow[];
  recursos?: ContratoApiRecursoRow[];
  instrumentosCobranca?: ContratoApiInstrumentoCobrancaRow[];
}

export interface ContratoApiSyncRun {
  id: string;
  unidade_codigo: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  contratos_ativos: number;
  contratos_inativos: number;
  contratos_upserted: number;
  empenhos_upserted: number;
  faturas_upserted: number;
  itens_upserted?: number;
  historicos_upserted?: number;
  fatura_itens_upserted?: number;
  fatura_empenhos_upserted?: number;
  arquivos_compras_upserted?: number;
  recursos_complementares_upserted?: number;
  error_message: string | null;
  details: Record<string, unknown> | null;
}

export type { ContratoApiPublicLiquidacaoRow } from '@/services/contratosLiquidacoes';

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function normalizeUnidadeCodigos(raw: string | string[]) {
  const values = Array.isArray(raw) ? raw : [raw];
  return Array.from(new Set(values.map((value) => String(value ?? '').trim()).filter(Boolean)));
}

function getDisplayCampusFromLiquidacoesUnidades(unidadeCodigos: string | string[]) {
  return normalizeUnidadeCodigos(unidadeCodigos).find((codigo) => codigo !== '158155') ?? DEFAULT_UASG;
}

export type ContratoApiFaturasPeriod = {
  dataEmissaoInicio?: string;
  dataEmissaoFim?: string;
};

export type ContratoApiFaturasOptions = {
  /** Traz só os campos do raw_data que o painel de gasto mensal usa, em vez do JSON inteiro. */
  resumo?: boolean;
};

/** Remonta o raw_data a partir das colunas `rd_<chave>` da consulta enxuta. */
function rebuildResumoRawData(row: Record<string, unknown>): ContratoApiFaturaRow {
  const rawData: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key.startsWith('rd_')) {
      if (value !== null && value !== undefined) rawData[key.slice(3)] = value;
    } else {
      rest[key] = value;
    }
  }
  return { ...rest, raw_data: rawData } as unknown as ContratoApiFaturaRow;
}

function getFaturaContratanteCodigo(rawFatura: unknown) {
  if (!rawFatura || typeof rawFatura !== 'object') return null;
  const record = rawFatura as Record<string, unknown>;
  const value = record.contratante ?? record.contratante_codigo ?? record.unidade_contrato;
  const match = String(value ?? '').match(/\b\d{6}\b/);
  return match?.[0] ?? null;
}

function isFaturaVisibleForDisplayUnidade(rawFatura: unknown, unidadeCodigo: string = DEFAULT_UASG) {
  const codigoContratante = getFaturaContratanteCodigo(rawFatura);
  return !codigoContratante || codigoContratante === unidadeCodigo;
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string; details?: string; status?: number };
  return (
    e.status === 404 ||
    e.code === 'PGRST205' ||
    e.message?.toLowerCase().includes('could not find the table') === true ||
    e.message?.toLowerCase().includes('relation') === true ||
    e.details?.toLowerCase().includes('does not exist') === true
  );
}

function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string; details?: string };
  const message = `${e.message ?? ''} ${e.details ?? ''}`.toLowerCase();
  return (
    e.code === '42703' ||
    (message.includes('column') && message.includes('does not exist'))
  );
}

function throwMigrationRequired(error: unknown): never {
  if (isMissingTableError(error)) {
    throw new Error(MIGRATION_REQUIRED_MESSAGE);
  }
  throw error;
}

async function isContratoApiVisibleForCampus(contratoApiId: string, campusUasg: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('contratos_api_campus_scope')
    .select('contrato_api_id')
    .eq('contrato_api_id', contratoApiId)
    .eq('campus_uasg', campusUasg)
    .maybeSingle();

  if (!error) return Boolean(data);
  if (isMissingTableError(error)) return true;
  throwMigrationRequired(error);
}

async function getFaturasForContratoDetails(contratoApiId: string) {
  const primary = await supabase
    .from('contratos_api_faturas')
    .select(CONTRATOS_API_FATURA_SELECT)
    .eq('contrato_api_id', contratoApiId)
    .order('data_emissao', { ascending: false });

  if (!isMissingColumnError(primary.error)) return primary;

  return supabase
    .from('contratos_api_faturas')
    .select(CONTRATOS_API_FATURA_LEGACY_SELECT)
    .eq('contrato_api_id', contratoApiId)
    .order('data_emissao', { ascending: false });
}

export const contratosApiService = {
  async getContratosApi(
    onlyVigentes = true,
    campusUasg = DEFAULT_UASG,
    client: SupabaseClient = supabase,
  ): Promise<ContratoApiRow[]> {
    const today = new Date().toISOString().slice(0, 10);
    let query = client
      .from('contratos_api')
      .select('id, api_contrato_id, numero, fornecedor_nome, fornecedor_documento, unidade_codigo, unidade_nome, unidade_origem_codigo, unidade_origem_nome, objeto, processo, vigencia_inicio, vigencia_fim, vigencia_inicio_derivada, vigencia_fim_derivada, valor_global, valor_acumulado, situacao, situacao_derivada, situacao_derivada_motivo, campus_scope_reason, updated_at, categoria, prorrogavel:raw_data->>prorrogavel, modalidade:raw_data->>modalidade, licitacao_numero:raw_data->>licitacao_numero, unidade_compra:raw_data->>unidade_compra, pncp_sequencial, pncp_ano, pncp_control_number, pncp_has_record, pncp_documentos_checked_at, pncp_documentos_count, pncp_instrumentos_checked_at, pncp_instrumentos_count, pncp_sync_error')
      .order('numero', { ascending: true });

    const { data: scopeRows, error: scopeError } = await client
      .from('contratos_api_campus_scope')
      .select('contrato_api_id')
      .eq('campus_uasg', campusUasg);

    if (!scopeError) {
      const ids = Array.from(new Set((scopeRows ?? []).map((row) => row.contrato_api_id).filter(Boolean)));
      if (ids.length === 0) return [];
      query = query.in('id', ids);
    } else if (isMissingTableError(scopeError)) {
      query = query.in('campus_scope_reason', ['ug_campus', 'reitoria_com_empenho_campus', 'reitoria_com_fatura_campus']);
    } else {
      throwMigrationRequired(scopeError);
    }

    if (onlyVigentes) {
      const hundredTwentyDaysAgo = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      query = query.or(
        `situacao_derivada.eq.true,and(vigencia_fim_derivada.gte.${hundredTwentyDaysAgo},vigencia_fim_derivada.lt.${today})`
      );
    }

    const { data, error } = await query;

    if (error) throwMigrationRequired(error);
    return (data ?? []) as ContratoApiRow[];
  },

  async getContratoApiByNumeroOrId(numeroOrId: string, campusUasg = DEFAULT_UASG): Promise<ContratoApiRow | null> {
    const clean = String(numeroOrId || '').trim();
    if (!clean) return null;

    // 1. Tenta encontrar por UUID
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) {
      const { data } = await supabase
        .from('contratos_api')
        .select('id, api_contrato_id, numero, fornecedor_nome, fornecedor_documento, unidade_codigo, unidade_nome, unidade_origem_codigo, unidade_origem_nome, objeto, processo, vigencia_inicio, vigencia_fim, vigencia_inicio_derivada, vigencia_fim_derivada, valor_global, valor_acumulado, situacao, situacao_derivada, situacao_derivada_motivo, campus_scope_reason, updated_at, categoria, prorrogavel:raw_data->>prorrogavel, modalidade:raw_data->>modalidade, licitacao_numero:raw_data->>licitacao_numero, unidade_compra:raw_data->>unidade_compra')
        .eq('id', clean)
        .maybeSingle();
      if (data && await isContratoApiVisibleForCampus(String(data.id), campusUasg)) return data as ContratoApiRow;
    }

    // 2. Tenta por número normalizado (ex: 00280/2024 ou 280/2024)
    const normalized = normalizeContratoNumero(clean);
    const { data: byNumero } = await supabase
      .from('contratos_api')
      .select('id, api_contrato_id, numero, fornecedor_nome, fornecedor_documento, unidade_codigo, unidade_nome, unidade_origem_codigo, unidade_origem_nome, objeto, processo, vigencia_inicio, vigencia_fim, vigencia_inicio_derivada, vigencia_fim_derivada, valor_global, valor_acumulado, situacao, situacao_derivada, situacao_derivada_motivo, campus_scope_reason, updated_at, categoria, prorrogavel:raw_data->>prorrogavel, modalidade:raw_data->>modalidade, licitacao_numero:raw_data->>licitacao_numero, unidade_compra:raw_data->>unidade_compra')
      .or(`numero.eq.${normalized},numero.eq.${clean},numero.ilike.%${clean}%`)
      .limit(1)
      .maybeSingle();

    if (byNumero && await isContratoApiVisibleForCampus(String(byNumero.id), campusUasg)) return byNumero as ContratoApiRow;

    return null;
  },

  async getEmpenhosApi(
    contratoApiIds?: string[],
    campusUasg = DEFAULT_UASG,
    client: SupabaseClient = supabase,
  ): Promise<ContratoApiEmpenhoRow[]> {

    let query = client
      .from('contratos_api_empenhos')
      .select('id, contrato_api_id, api_empenho_id, numero, unidade_gestora, gestao, data_emissao, credor, fonte_recurso, plano_interno, natureza_despesa, valor_empenhado, valor_a_liquidar, valor_liquidado, valor_pago, rp_inscrito, rp_a_pagar, raw_data');

    if (contratoApiIds && contratoApiIds.length > 0 && contratoApiIds.length <= 100) {
      query = query.in('contrato_api_id', contratoApiIds);
    }

    const { data, error } = await query;

    if (error) throwMigrationRequired(error);
    const all = (data ?? []) as ContratoApiEmpenhoRow[];
    const visible = all.filter((row) => isContratoApiCampusEmpenho(row, campusUasg));
    if (!contratoApiIds || contratoApiIds.length === 0 || contratoApiIds.length <= 100) return visible;
    const set = new Set(contratoApiIds);
    return visible.filter((row) => set.has(row.contrato_api_id));
  },

  async getHistoricosApi(contratoApiIds?: string[]): Promise<ContratoApiHistoricoRow[]> {
    let query = supabase
      .from('contratos_api_historico')
      .select(CONTRATOS_API_HISTORICO_SELECT)
      .order('data_assinatura', { ascending: true, nullsFirst: false });

    if (contratoApiIds && contratoApiIds.length > 0 && contratoApiIds.length <= 100) {
      query = query.in('contrato_api_id', contratoApiIds);
    }

    const { data, error } = await query;

    if (error) throwMigrationRequired(error);
    const all = (data ?? []) as ContratoApiHistoricoRow[];
    if (!contratoApiIds || contratoApiIds.length === 0 || contratoApiIds.length <= 100) return all;
    const set = new Set(contratoApiIds);
    return all.filter((row) => set.has(row.contrato_api_id));
  },

  async getFaturasApi(
    contratoApiIds?: string[],
    period?: ContratoApiFaturasPeriod,
    campusUasg = DEFAULT_UASG,
    options: ContratoApiFaturasOptions = {},
  ): Promise<ContratoApiFaturaRow[]> {
    // O PostgREST corta cada resposta em 1000 linhas. Campi com muitos contratos (Reitoria,
    // Natal Central) passam de 100 contratos e de 1000 faturas no ano: consultar em lotes de
    // ids e paginar cada lote evita que o total saia cortado sem erro. Os lotes correm em
    // paralelo: em série, cada lote somava uma ida e volta inteira ao banco.
    const idChunks = contratoApiIds && contratoApiIds.length > 0 ? chunk(contratoApiIds, 100) : [undefined];

    const fetchRows = async (select: string) => {
      const results = await Promise.all(
        idChunks.map((ids) =>
          fetchAllSupabasePages<ContratoApiFaturaRow>((from, to) => {
            let query = supabase.from('contratos_api_faturas').select(select);
            if (ids) query = query.in('contrato_api_id', ids);
            if (period?.dataEmissaoInicio) query = query.gte('data_emissao', period.dataEmissaoInicio);
            if (period?.dataEmissaoFim) query = query.lte('data_emissao', period.dataEmissaoFim);
            return query.order('id', { ascending: true }).range(from, to) as unknown as PromiseLike<{
              data: ContratoApiFaturaRow[] | null;
              error: unknown;
            }>;
          }),
        ),
      );
      const rows: ContratoApiFaturaRow[] = [];
      for (const result of results) {
        if (result.error) return { data: null, error: result.error };
        rows.push(...result.data);
      }
      return { data: rows, error: null };
    };

    const [select, legacySelect] = options.resumo
      ? [CONTRATOS_API_FATURA_RESUMO_SELECT, CONTRATOS_API_FATURA_RESUMO_LEGACY_SELECT]
      : [CONTRATOS_API_FATURA_SELECT, CONTRATOS_API_FATURA_LEGACY_SELECT];

    let { data, error } = await fetchRows(select);

    if (isMissingColumnError(error)) {
      ({ data, error } = await fetchRows(legacySelect));
    }

    if (error) throwMigrationRequired(error);
    const rows = options.resumo
      ? (data ?? []).map((row) => rebuildResumoRawData(row as unknown as Record<string, unknown>))
      : data ?? [];
    return rows.filter((row) => isFaturaVisibleForDisplayUnidade(row.raw_data ?? row, campusUasg));
  },

  async getDocumentosApi(contratoApiIds?: string[]): Promise<ContratoApiDocumentoRow[]> {
    let query = supabase
      .from('contratos_api_documentos')
      .select('id, contrato_api_id, sequencial_documento, titulo, tipo_documento_id, tipo_documento_nome, url, uri, data_publicacao_pncp, tamanho, raw_data, created_at, updated_at')
      .order('sequencial_documento', { ascending: true });

    if (contratoApiIds && contratoApiIds.length > 0 && contratoApiIds.length <= 100) {
      query = query.in('contrato_api_id', contratoApiIds);
    }

    const { data, error } = await query;

    if (error) throwMigrationRequired(error);
    const all = (data ?? []) as ContratoApiDocumentoRow[];
    if (!contratoApiIds || contratoApiIds.length === 0 || contratoApiIds.length <= 100) return all;
    const set = new Set(contratoApiIds);
    return all.filter((row) => set.has(row.contrato_api_id));
  },

  async getContratoApiDetails(contratoApiId: string, campusUasg = DEFAULT_UASG): Promise<ContratoApiDetails> {
    if (!(await isContratoApiVisibleForCampus(contratoApiId, campusUasg))) {
      throw new Error('Contrato não está disponível para o campus selecionado.');
    }

    const [historicoResult, empenhosResult, itensResult, faturasResult, faturaItensResult, faturaEmpenhosResult, documentosResult, documentosComprasResult, recursosResult, instrumentosResult] = await Promise.all([
      supabase
        .from('contratos_api_historico')
        .select(CONTRATOS_API_HISTORICO_SELECT)
        .eq('contrato_api_id', contratoApiId)
        .order('data_assinatura', { ascending: true, nullsFirst: false }),
      supabase
        .from('contratos_api_empenhos')
        .select('id, contrato_api_id, api_empenho_id, numero, unidade_gestora, gestao, data_emissao, credor, fonte_recurso, plano_interno, natureza_despesa, valor_empenhado, valor_a_liquidar, valor_liquidado, valor_pago, rp_inscrito, rp_a_pagar, raw_data')
        .eq('contrato_api_id', contratoApiId)
        .order('data_emissao', { ascending: false, nullsFirst: false }),
      supabase
        .from('contratos_api_itens')
        .select('id, contrato_api_id, api_item_id, catmatseritem_id, descricao_complementar, quantidade, valor_unitario, valor_total, numero_item_compra, historico_item')
        .eq('contrato_api_id', contratoApiId)
        .order('numero_item_compra', { ascending: true }),
      getFaturasForContratoDetails(contratoApiId),
      supabase
        .from('contratos_api_fatura_itens')
        .select('id, contrato_api_id, contrato_api_fatura_id, contrato_api_item_id, api_item_id, quantidade_faturado, valor_unitario_faturado, valor_total_faturado')
        .eq('contrato_api_id', contratoApiId),
      supabase
        .from('contratos_api_fatura_empenhos')
        .select('id, contrato_api_id, contrato_api_fatura_id, contrato_api_empenho_id, api_empenho_id, numero_empenho, valor_empenho, subelemento')
        .eq('contrato_api_id', contratoApiId),
      supabase
        .from('contratos_api_documentos')
        .select('id, contrato_api_id, sequencial_documento, titulo, tipo_documento_id, tipo_documento_nome, url, uri, data_publicacao_pncp, tamanho, raw_data, created_at, updated_at')
        .eq('contrato_api_id', contratoApiId)
        .order('sequencial_documento', { ascending: true }),
      supabase
        .from('contratos_api_compras_documentos')
        .select('id, contrato_api_id, api_arquivo_id, tipo, processo, descricao, url, origem, link_sei, raw_data, created_at, updated_at')
        .eq('contrato_api_id', contratoApiId)
        .order('api_arquivo_id', { ascending: true }),
      supabase
        .from('contratos_api_recursos')
        .select('id, contrato_api_id, tipo_recurso, api_registro_id, titulo, descricao, situacao, data_inicio, data_fim, vencimento, valor, raw_data, created_at, updated_at')
        .eq('contrato_api_id', contratoApiId)
        .order('tipo_recurso', { ascending: true }),
      supabase
        .from('contratos_api_instrumentos_cobranca')
        .select('id, contrato_api_id, sequencial_instrumento_cobranca, tipo_id, tipo_nome, tipo_descricao, numero_instrumento_cobranca, data_emissao, chave_nfe, data_consulta_nfe, status_response_nfe, valor_nota_fiscal, serie, tipo_evento_mais_recente, data_tipo_evento_mais_recente, nome_fornecedor, cnpj_fornecedor, municipio_fornecedor, itens, eventos, raw_data, created_at, updated_at')
        .eq('contrato_api_id', contratoApiId)
        .order('sequencial_instrumento_cobranca', { ascending: true }),
    ]);

    const requiredError =
      historicoResult.error ||
      empenhosResult.error ||
      itensResult.error ||
      faturasResult.error ||
      faturaItensResult.error ||
      faturaEmpenhosResult.error ||
      documentosResult.error ||
      instrumentosResult.error;
    if (requiredError) throwMigrationRequired(requiredError);

    if (documentosComprasResult.error && !isMissingTableError(documentosComprasResult.error)) {
      throwMigrationRequired(documentosComprasResult.error);
    }
    if (recursosResult.error && !isMissingTableError(recursosResult.error)) {
      throwMigrationRequired(recursosResult.error);
    }
    const empenhos = ((empenhosResult.data ?? []) as ContratoApiEmpenhoRow[])
      .filter((row) => isContratoApiCampusEmpenho(row, campusUasg));
    const empenhoIds = new Set(empenhos.map((empenho) => empenho.id));
    const apiEmpenhoIds = new Set(empenhos.map((empenho) => Number(empenho.api_empenho_id)));

    const faturaEmpenhos = ((faturaEmpenhosResult.data ?? []) as ContratoApiFaturaEmpenhoRow[]).filter((row) =>
      (row.contrato_api_empenho_id != null && empenhoIds.has(row.contrato_api_empenho_id)) ||
      (row.api_empenho_id != null && apiEmpenhoIds.has(Number(row.api_empenho_id))),
    );
    const linkedFaturaIds = new Set(faturaEmpenhos.map((fe) => fe.contrato_api_fatura_id));

    const faturas = ((faturasResult.data ?? []) as ContratoApiFaturaRow[]).filter((fatura) =>
      isFaturaVisibleForDisplayUnidade(fatura.raw_data ?? fatura, campusUasg) || linkedFaturaIds.has(fatura.id)
    );
    const faturaIds = new Set(faturas.map((fatura) => fatura.id));
    const faturaItens = ((faturaItensResult.data ?? []) as ContratoApiFaturaItemRow[]).filter((item) =>
      faturaIds.has(item.contrato_api_fatura_id),
    );

    return {
      historico: (historicoResult.data ?? []) as ContratoApiHistoricoRow[],
      empenhos,
      itens: (itensResult.data ?? []) as ContratoApiItemRow[],
      faturas,
      faturaItens,
      faturaEmpenhos: faturaEmpenhos.filter((row) => faturaIds.has(row.contrato_api_fatura_id)),
      documentos: (documentosResult.data ?? []) as ContratoApiDocumentoRow[],
      documentosCompras: (documentosComprasResult.data ?? []) as ContratoApiComprasDocumentoRow[],
      recursos: (recursosResult.data ?? []) as ContratoApiRecursoRow[],
      instrumentosCobranca: (instrumentosResult.data ?? []) as ContratoApiInstrumentoCobrancaRow[],
    };
  },

  async getLiquidacoesPublicasPorEmpenhos(
    numerosEmpenho: string[],
    unidadeCodigos: string | string[] = DEFAULT_PUBLIC_LIQUIDACOES_UASGS,
    client: SupabaseClient = supabase,
  ): Promise<ContratoApiPublicLiquidacaoRow[]> {
    const numeros = Array.from(new Set(numerosEmpenho.map((numero) => String(numero ?? '').trim()).filter(Boolean)));
    if (numeros.length === 0) return [];
    return fetchLiquidacoesPorEmpenhos(client, numeros, getDisplayCampusFromLiquidacoesUnidades(unidadeCodigos));
  },

  async getLiquidacoesPublicasPorEmpenho(
    numeroEmpenho: string,
    unidadeCodigos: string | string[] = DEFAULT_PUBLIC_LIQUIDACOES_UASGS,
    client: SupabaseClient = supabase,
  ): Promise<ContratoApiPublicLiquidacaoRow[]> {
    return contratosApiService.getLiquidacoesPublicasPorEmpenhos([numeroEmpenho], unidadeCodigos, client);
  },

  async getLastSyncRun(unidadeCodigo = DEFAULT_UASG): Promise<ContratoApiSyncRun | null> {
    const fetchRun = async (onlySuccessful: boolean): Promise<ContratoApiSyncRun | null> => {
      const buildQuery = (columns: string) => {
        let query = supabase
          .from('contratos_api_sync_runs')
          .select(columns)
          .order('started_at', { ascending: false })
          .limit(1);

        if (unidadeCodigo) {
          query = query.eq('unidade_codigo', unidadeCodigo);
        }
        if (onlySuccessful) {
          query = query.in('status', ['success', 'partial_success']);
        }
        return query;
      };

      let { data, error } = await buildQuery(CONTRATOS_API_SYNC_RUNS_SELECT).maybeSingle();

      if (isMissingColumnError(error)) {
        ({ data, error } = await buildQuery(CONTRATOS_API_SYNC_RUNS_LEGACY_SELECT).maybeSingle());
      }

      if (error) throwMigrationRequired(error);
      return (data as ContratoApiSyncRun | null) ?? null;
    };

    const latestRun = await fetchRun(false);
    if (latestRun?.status === 'error') {
      const lastSuccessfulRun = await fetchRun(true);
      if (lastSuccessfulRun) return lastSuccessfulRun;
    }

    return latestRun;
  },
};
