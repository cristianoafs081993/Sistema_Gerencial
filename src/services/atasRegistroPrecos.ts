import { supabase } from '@/lib/supabase';
import { DEFAULT_PNCP_UASGS } from '@/lib/licitacoesPncp';
import { normalizeAtaUasg, type AtaAdesaoItemConsulta, type AtaCaronaItem } from '@/lib/atasRegistroPrecos';
import { agruparAdesaoPorAta, agruparSaldoPorAta, type AtaAdesaoResumo, type AtaSaldoResumo } from '@/lib/atasSaldoView';
import { normalizeCatalogText } from '@/lib/priceCatalog';
import { findCatalogSuggestions } from '@/lib/priceCatalogClient';

const ATAS_SELECT = [
  'id',
  'ata_key',
  'numero_ata',
  'numero_compra',
  'ano_compra',
  'modalidade_codigo',
  'modalidade_nome',
  'unidade_gerenciadora_codigo',
  'unidade_gerenciadora_nome',
  'objeto',
  'data_assinatura',
  'data_vigencia_inicial',
  'data_vigencia_final',
  'raw_data',
  'updated_at',
  'total_itens',
  'unidades_participantes',
  'total_unidades_participantes',
  'unidades_aderentes',
  'total_adesoes',
].join(',');

const SYNC_RUNS_SELECT = 'id,started_at,finished_at,status,unidade_codigos,data_inicial,data_final,total_fetched,total_upserted,error_message,details';
const ITEMS_SELECT = 'id,item_key,ata_key,numero_item,codigo_item,tipo_item,descricao_item,fornecedor_nome,fornecedor_ni,quantidade_homologada,valor_unitario,valor_total';

export type AtaRegistroPrecoVinculoFilter = 'todos' | 'gerenciadora' | 'participante' | 'aderente' | 'qualquer-vinculo';
export type AtaVigenciaFilter = 'vigentes' | 'vencendo-30' | 'vencendo-90' | 'todas';

export type AtasRegistroPrecosListParams = {
  page?: number;
  pageSize?: number;
  uasgCodigo?: string;
  vinculo?: AtaRegistroPrecoVinculoFilter;
  search?: string;
  dataInicial?: string;
  dataFinal?: string;
  apenasVigentes?: boolean;
  vigencia?: AtaVigenciaFilter;
};

export type AtaRegistroPrecoRow = {
  id: string;
  ataKey: string;
  numeroAta: string;
  numeroCompra: string | null;
  anoCompra: number | null;
  modalidadeCodigo: string | null;
  modalidadeNome: string | null;
  unidadeGerenciadoraCodigo: string;
  unidadeGerenciadoraNome: string | null;
  objeto: string | null;
  dataAssinatura: string | null;
  dataVigenciaInicial: string | null;
  dataVigenciaFinal: string | null;
  rawData: Record<string, unknown>;
  updatedAt: string;
  totalItens: number;
  unidadesParticipantes: string[];
  totalUnidadesParticipantes: number;
  unidadesAderentes: string[];
  totalAdesoes: number;
  itemCorrespondente: AtaRegistroPrecoItemRow | null;
};

export type AtaRegistroPrecoItemRow = {
  id: string;
  itemKey: string;
  ataKey: string;
  numeroItem: string;
  codigoItem: string | null;
  tipoItem: string | null;
  descricaoItem: string | null;
  fornecedorNome: string | null;
  fornecedorNi: string | null;
  quantidadeHomologada: number | null;
  valorUnitario: number | null;
  valorTotal: number | null;
};

export type AtaRegistroPrecoUnidadeRow = {
  id: string;
  unidadeItemKey: string;
  itemKey: string;
  ataKey: string;
  unidadeCodigo: string;
  unidadeNome: string | null;
  quantidadeAutorizada: number | null;
  quantidadeUtilizada: number | null;
  saldoQuantidade: number | null;
  tipoUnidade: string | null;
  quantidadeRegistrada: number | null;
  saldoRemanejamento: number | null;
  numeroItem: string | null;
  rawData: Record<string, unknown>;
};

export type AtasRegistroPrecosSyncRun = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'success' | 'partial_success' | 'error';
  unidadeCodigos: string[];
  dataInicial: string;
  dataFinal: string;
  totalFetched: number;
  totalUpserted: number;
  errorMessage: string | null;
  details: Record<string, unknown>;
};

export type AtaVigenteMatch = {
  ataKey: string;
  numeroAta: string;
  numeroCompra: string | null;
  anoCompra: number | null;
  unidadeGerenciadoraCodigo: string;
  unidadeGerenciadoraNome: string | null;
  dataVigenciaInicial: string | null;
  dataVigenciaFinal: string | null;
  objeto: string | null;
  numeroItem: string;
  codigoItem: string | null;
  descricaoItem: string;
  fornecedorNome: string | null;
  fornecedorNi: string | null;
  quantidadeHomologada: number | null;
  valorUnitario: number | null;
};

export type AtasRegistroPrecosSyncResult = {
  runId: string;
  status: 'success' | 'partial_success' | 'error';
  fetched: number;
  upserted: number;
  counts?: Record<string, number>;
  errors?: Array<{ scope: string; message: string }>;
};

type DbRow = Record<string, unknown>;

function stringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  return normalized || null;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function recordOrEmpty(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

function escapeIlike(value: string) {
  return value.replace(/[%_]/g, (match) => `\\${match}`);
}

export function buildAtaSearchFilter(value: string) {
  const escaped = escapeIlike(value.trim());
  return [
    `numero_ata.ilike.%${escaped}%`,
    `numero_compra.ilike.%${escaped}%`,
    `objeto.ilike.%${escaped}%`,
    `unidade_gerenciadora_nome.ilike.%${escaped}%`,
    `itens_texto_pesquisa.ilike.%${escaped}%`,
  ].join(',');
}

export function buildAtaItemSearchFilter(value: string) {
  const escaped = escapeIlike(value.trim());
  return [
    `numero_item.ilike.%${escaped}%`,
    `codigo_item.ilike.%${escaped}%`,
    `descricao_item.ilike.%${escaped}%`,
    `fornecedor_nome.ilike.%${escaped}%`,
    `fornecedor_ni.ilike.%${escaped}%`,
  ].join(',');
}

function errorToMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return String(error ?? 'Erro desconhecido');
}

export function mapAtaRegistroPrecoRow(row: DbRow): AtaRegistroPrecoRow {
  return {
    id: String(row.id),
    ataKey: String(row.ata_key),
    numeroAta: String(row.numero_ata),
    numeroCompra: stringOrNull(row.numero_compra),
    anoCompra: numberOrNull(row.ano_compra),
    modalidadeCodigo: stringOrNull(row.modalidade_codigo),
    modalidadeNome: stringOrNull(row.modalidade_nome),
    unidadeGerenciadoraCodigo: String(row.unidade_gerenciadora_codigo),
    unidadeGerenciadoraNome: stringOrNull(row.unidade_gerenciadora_nome),
    objeto: stringOrNull(row.objeto),
    dataAssinatura: stringOrNull(row.data_assinatura),
    dataVigenciaInicial: stringOrNull(row.data_vigencia_inicial),
    dataVigenciaFinal: stringOrNull(row.data_vigencia_final),
    rawData: recordOrEmpty(row.raw_data),
    updatedAt: String(row.updated_at),
    totalItens: Number(row.total_itens ?? 0),
    unidadesParticipantes: stringArray(row.unidades_participantes),
    totalUnidadesParticipantes: Number(row.total_unidades_participantes ?? 0),
    unidadesAderentes: stringArray(row.unidades_aderentes),
    totalAdesoes: Number(row.total_adesoes ?? 0),
    itemCorrespondente: null,
  };
}

export function mapAtaRegistroPrecoItemRow(row: DbRow): AtaRegistroPrecoItemRow {
  return {
    id: String(row.id),
    itemKey: String(row.item_key),
    ataKey: String(row.ata_key),
    numeroItem: String(row.numero_item),
    codigoItem: stringOrNull(row.codigo_item),
    tipoItem: stringOrNull(row.tipo_item),
    descricaoItem: stringOrNull(row.descricao_item),
    fornecedorNome: stringOrNull(row.fornecedor_nome),
    fornecedorNi: stringOrNull(row.fornecedor_ni),
    quantidadeHomologada: numberOrNull(row.quantidade_homologada),
    valorUnitario: numberOrNull(row.valor_unitario),
    valorTotal: numberOrNull(row.valor_total),
  };
}

export function mapAtaRegistroPrecoUnidadeRow(row: DbRow): AtaRegistroPrecoUnidadeRow {
  const raw = recordOrEmpty(row.raw_data);
  return {
    id: String(row.id),
    unidadeItemKey: String(row.unidade_item_key),
    itemKey: String(row.item_key),
    ataKey: String(row.ata_key),
    unidadeCodigo: String(row.unidade_codigo),
    unidadeNome: stringOrNull(row.unidade_nome),
    quantidadeAutorizada: numberOrNull(row.quantidade_autorizada),
    quantidadeUtilizada: numberOrNull(row.quantidade_utilizada),
    saldoQuantidade: numberOrNull(row.saldo_quantidade),
    tipoUnidade: stringOrNull(raw.tipoUnidade || raw.tipo_unidade),
    quantidadeRegistrada: numberOrNull(raw.quantidadeRegistrada || raw.quantidade_registrada) ?? numberOrNull(row.quantidade_autorizada),
    saldoRemanejamento: numberOrNull(raw.saldoRemanejamentoEmpenho || raw.saldo_remanejamento_empenho) ?? numberOrNull(row.saldo_quantidade),
    numeroItem: stringOrNull(raw.numeroItem || raw.numero_item),
    rawData: raw,
  };
}

export function mapAtaRegistroPrecoSyncRun(row: DbRow): AtasRegistroPrecosSyncRun {
  return {
    id: String(row.id),
    startedAt: String(row.started_at),
    finishedAt: stringOrNull(row.finished_at),
    status: String(row.status) as AtasRegistroPrecosSyncRun['status'],
    unidadeCodigos: stringArray(row.unidade_codigos),
    dataInicial: String(row.data_inicial),
    dataFinal: String(row.data_final),
    totalFetched: Number(row.total_fetched ?? 0),
    totalUpserted: Number(row.total_upserted ?? 0),
    errorMessage: stringOrNull(row.error_message),
    details: recordOrEmpty(row.details),
  };
}

const ITENS_SALDO_SELECT = [
  'linha_key',
  'item_key',
  'ata_key',
  'numero_ata',
  'numero_compra',
  'ano_compra',
  'unidade_gerenciadora_codigo',
  'unidade_gerenciadora_nome',
  'objeto',
  'data_vigencia_inicial',
  'data_vigencia_final',
  'dias_para_vencer',
  'vigente',
  'link_ata_pncp',
  'link_compra_pncp',
  'numero_item',
  'codigo_item',
  'tipo_item',
  'descricao_item',
  'fornecedor_nome',
  'fornecedor_ni',
  'valor_unitario',
  'quantidade_homologada',
  'maximo_adesao',
  'unidade_codigo',
  'unidade_nome',
  'tipo_unidade',
  'quantidade_registrada',
  'saldo_empenho',
  'saldo_adesoes',
  'qtd_limite_adesao',
  'aceita_adesao',
  'percentual_saldo',
  'valor_saldo',
].join(',');

export type AtaItemSaldoEscopo = 'campus' | 'ifrn';
export type AtaItemSaldoSituacao = 'todos' | 'com-saldo' | 'saldo-baixo' | 'sem-saldo' | 'vencendo-90' | 'vencendo-30';
export type AtaItemSaldoOrdem = 'vencimento' | 'valor-saldo' | 'descricao' | 'menor-preco';

export type AtaItemSaldoParams = {
  escopo: AtaItemSaldoEscopo;
  unidadeCodigo?: string;
  ifrnUasgs?: string[];
  search?: string;
  situacao?: AtaItemSaldoSituacao;
  incluirVencidas?: boolean;
  ordem?: AtaItemSaldoOrdem;
  page?: number;
  pageSize?: number;
};

export type AtaItemSaldoRow = {
  linhaKey: string;
  itemKey: string;
  ataKey: string;
  numeroAta: string;
  numeroCompra: string | null;
  anoCompra: number | null;
  unidadeGerenciadoraCodigo: string;
  unidadeGerenciadoraNome: string | null;
  objeto: string | null;
  dataVigenciaInicial: string | null;
  dataVigenciaFinal: string | null;
  diasParaVencer: number | null;
  vigente: boolean;
  linkAtaPncp: string | null;
  linkCompraPncp: string | null;
  numeroItem: string;
  codigoItem: string | null;
  tipoItem: string | null;
  descricaoItem: string | null;
  fornecedorNome: string | null;
  fornecedorNi: string | null;
  valorUnitario: number | null;
  quantidadeHomologada: number | null;
  maximoAdesao: number | null;
  unidadeCodigo: string | null;
  unidadeNome: string | null;
  tipoUnidade: string | null;
  quantidadeRegistrada: number | null;
  saldoEmpenho: number | null;
  saldoAdesoes: number | null;
  qtdLimiteAdesao: number | null;
  aceitaAdesao: boolean | null;
  percentualSaldo: number | null;
  valorSaldo: number | null;
};

/** NE ligada a uma ata (ver função ata_registro_precos_empenhos). */
export type AtaEmpenhoVinculo = {
  numeroItem: string | null;
  empenho: string;
  ugEmitente: string | null;
  origem: 'exato' | 'provavel';
  /** Contrato do Contratos.gov em que a NE está registrada, quando houver. */
  contrato: string | null;
  dataEmissao: string | null;
  quantidade: number | null;
  valorItem: number | null;
  valorEmpenho: number | null;
  valorLiquidado: number | null;
  valorPago: number | null;
  naBaseSiafi: boolean;
};

export function mapAtaEmpenhos(data: unknown): AtaEmpenhoVinculo[] {
  return (Array.isArray(data) ? data : []).map((item): AtaEmpenhoVinculo => {
    const row = recordOrEmpty(item);
    return {
      numeroItem: stringOrNull(row.numeroItem),
      empenho: String(row.empenho ?? ''),
      ugEmitente: stringOrNull(row.ugEmitente),
      origem: row.origem === 'provavel' ? 'provavel' : 'exato',
      contrato: stringOrNull(row.contrato),
      dataEmissao: stringOrNull(row.dataEmissao),
      quantidade: numberOrNull(row.quantidade),
      valorItem: numberOrNull(row.valorItem),
      valorEmpenho: numberOrNull(row.valorEmpenho),
      valorLiquidado: numberOrNull(row.valorLiquidado),
      valorPago: numberOrNull(row.valorPago),
      naBaseSiafi: row.naBaseSiafi === true,
    };
  }).filter((row) => row.empenho);
}

export type AtasIndicadores = {
  atasVigentes: number;
  itensComSaldo: number;
  itensSaldoBaixo: number;
  atasVencendo90: number;
  valorSaldo: number;
  valorEmpenhado: number;
};

export type AtasSyncStatus = {
  ultimaExecucao: AtasRegistroPrecosSyncRun | null;
  ultimoSucesso: AtasRegistroPrecosSyncRun | null;
};

export type AtasCaronaResult = {
  codigos: string[];
  itens: AtaCaronaItem[];
  errors: Array<{ scope: string; message: string }>;
};

export function mapAtaItemSaldoRow(row: DbRow): AtaItemSaldoRow {
  return {
    linhaKey: String(row.linha_key),
    itemKey: String(row.item_key),
    ataKey: String(row.ata_key),
    numeroAta: String(row.numero_ata ?? ''),
    numeroCompra: stringOrNull(row.numero_compra),
    anoCompra: numberOrNull(row.ano_compra),
    unidadeGerenciadoraCodigo: String(row.unidade_gerenciadora_codigo ?? ''),
    unidadeGerenciadoraNome: stringOrNull(row.unidade_gerenciadora_nome),
    objeto: stringOrNull(row.objeto),
    dataVigenciaInicial: stringOrNull(row.data_vigencia_inicial),
    dataVigenciaFinal: stringOrNull(row.data_vigencia_final),
    diasParaVencer: numberOrNull(row.dias_para_vencer),
    vigente: row.vigente !== false,
    linkAtaPncp: stringOrNull(row.link_ata_pncp),
    linkCompraPncp: stringOrNull(row.link_compra_pncp),
    numeroItem: String(row.numero_item ?? ''),
    codigoItem: stringOrNull(row.codigo_item),
    tipoItem: stringOrNull(row.tipo_item),
    descricaoItem: stringOrNull(row.descricao_item),
    fornecedorNome: stringOrNull(row.fornecedor_nome),
    fornecedorNi: stringOrNull(row.fornecedor_ni),
    valorUnitario: numberOrNull(row.valor_unitario),
    quantidadeHomologada: numberOrNull(row.quantidade_homologada),
    maximoAdesao: numberOrNull(row.maximo_adesao),
    unidadeCodigo: stringOrNull(row.unidade_codigo),
    unidadeNome: stringOrNull(row.unidade_nome),
    tipoUnidade: stringOrNull(row.tipo_unidade),
    quantidadeRegistrada: numberOrNull(row.quantidade_registrada),
    saldoEmpenho: numberOrNull(row.saldo_empenho),
    saldoAdesoes: numberOrNull(row.saldo_adesoes),
    qtdLimiteAdesao: numberOrNull(row.qtd_limite_adesao),
    aceitaAdesao: typeof row.aceita_adesao === 'boolean' ? row.aceita_adesao : null,
    percentualSaldo: numberOrNull(row.percentual_saldo),
    valorSaldo: numberOrNull(row.valor_saldo),
  };
}

export function buildItemSaldoSearchFilter(value: string) {
  const escaped = escapeIlike(value.trim()).replace(/[,()]/g, ' ');
  return [
    `descricao_item.ilike.%${escaped}%`,
    `codigo_item.ilike.%${escaped}%`,
    `fornecedor_nome.ilike.%${escaped}%`,
    `numero_ata.ilike.%${escaped}%`,
    `objeto.ilike.%${escaped}%`,
  ].join(',');
}

/** Filtro restrito aos campos do item (descrição, código, fornecedor e número do item) para revelar matches na ata. */
export function buildItemOnlySaldoSearchFilter(value: string) {
  const escaped = escapeIlike(value.trim()).replace(/[,()]/g, ' ');
  return [
    `descricao_item.ilike.%${escaped}%`,
    `codigo_item.ilike.%${escaped}%`,
    `fornecedor_nome.ilike.%${escaped}%`,
    `fornecedor_ni.ilike.%${escaped}%`,
    `numero_item.ilike.%${escaped}%`,
  ].join(',');
}

export const atasRegistroPrecosService = {
  async listItensSaldo(params: AtaItemSaldoParams) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.max(10, params.pageSize ?? 25);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = supabase
      .from('atas_registro_precos_itens_saldo')
      .select(ITENS_SALDO_SELECT, { count: 'exact' });

    if (params.escopo === 'campus') {
      const unidade = normalizeAtaUasg(params.unidadeCodigo);
      if (!unidade) return { rows: [] as AtaItemSaldoRow[], count: 0 };
      // Itens em que o campus nao registrou quantidade (ex.: gerenciador que so registrou para outros campi) nao entram no saldo do campus.
      query = query.eq('unidade_codigo', unidade).gt('quantidade_registrada', 0);
    } else {
      // Uma linha por item (linha_principal): a da gerenciadora, a primeira participante quando a gerenciadora
      // nao registrou quantidade, ou a linha sem unidade quando o saldo ainda nao foi sincronizado.
      const uasgs = (params.ifrnUasgs?.length ? params.ifrnUasgs : DEFAULT_PNCP_UASGS);
      query = query
        .in('unidade_gerenciadora_codigo', uasgs)
        .eq('linha_principal', true);
    }

    if (!params.incluirVencidas) query = query.eq('vigente', true);

    switch (params.situacao) {
      case 'com-saldo':
        query = query.gt('saldo_empenho', 0);
        break;
      case 'saldo-baixo':
        query = query.gt('saldo_empenho', 0).lt('percentual_saldo', 0.2);
        break;
      case 'sem-saldo':
        // So o que o campus registrou e ja consumiu; linhas com quantidade registrada 0 nao sao "sem saldo".
        query = query.lte('saldo_empenho', 0).gt('quantidade_registrada', 0);
        break;
      case 'vencendo-90':
        query = query.gte('dias_para_vencer', 0).lte('dias_para_vencer', 90);
        break;
      case 'vencendo-30':
        query = query.gte('dias_para_vencer', 0).lte('dias_para_vencer', 30);
        break;
      default:
        break;
    }

    const search = params.search?.trim();
    if (search) query = query.or(buildItemSaldoSearchFilter(search));

    switch (params.ordem) {
      case 'valor-saldo':
        query = query.order('valor_saldo', { ascending: false, nullsFirst: false });
        break;
      case 'descricao':
        query = query.order('descricao_item', { ascending: true, nullsFirst: false });
        break;
      case 'menor-preco':
        query = query.order('valor_unitario', { ascending: true, nullsFirst: false });
        break;
      default:
        query = query.order('dias_para_vencer', { ascending: true, nullsFirst: false });
        break;
    }

    const { data, error, count } = await query
      .order('numero_ata', { ascending: true })
      .order('numero_item', { ascending: true })
      .range(from, to);

    if (error) throw error;
    return {
      rows: (data ?? []).map((row) => mapAtaItemSaldoRow(row as unknown as DbRow)),
      count: count ?? 0,
    };
  },

  async listAdesaoResumoDasAtas(ataKeys: string[]): Promise<Record<string, AtaAdesaoResumo>> {
    if (ataKeys.length === 0) return {};
    const { data, error } = await supabase
      .from('atas_registro_precos_itens_saldo')
      .select('ata_key,item_key,aceita_adesao,qtd_limite_adesao,saldo_adesoes')
      .in('ata_key', ataKeys)
      .eq('linha_principal', true)
      .limit(2500);
    if (error) throw error;
    const rows = (data ?? []).map((raw) => {
      const row = raw as DbRow;
      return {
        ataKey: String(row.ata_key ?? ''),
        itemKey: String(row.item_key ?? ''),
        aceitaAdesao: typeof row.aceita_adesao === 'boolean' ? row.aceita_adesao : null,
        qtdLimiteAdesao: numberOrNull(row.qtd_limite_adesao),
        saldoAdesoes: numberOrNull(row.saldo_adesoes),
      };
    });
    return agruparAdesaoPorAta(rows);
  },

  async listSaldoResumoDasAtas(ataKeys: string[], unidadeCodigo: string): Promise<Record<string, AtaSaldoResumo>> {
    const unidade = normalizeAtaUasg(unidadeCodigo);
    if (!unidade || ataKeys.length === 0) return {};
    const { data, error } = await supabase
      .from('atas_registro_precos_itens_saldo')
      .select('ata_key,quantidade_registrada,saldo_empenho,valor_saldo,valor_unitario')
      .in('ata_key', ataKeys)
      .eq('unidade_codigo', unidade)
      .gt('quantidade_registrada', 0)
      .limit(2500);
    if (error) throw error;
    const rows = (data ?? []).map((raw) => {
      const row = raw as DbRow;
      return {
        ataKey: String(row.ata_key ?? ''),
        quantidadeRegistrada: numberOrNull(row.quantidade_registrada),
        saldoEmpenho: numberOrNull(row.saldo_empenho),
        valorSaldo: numberOrNull(row.valor_saldo),
        valorUnitario: numberOrNull(row.valor_unitario),
      };
    });
    return agruparSaldoPorAta(rows);
  },

  async listItensCorrespondentesDasAtas(params: {
    ataKeys: string[];
    search: string;
    unidadeCodigo?: string | null;
  }): Promise<Record<string, AtaItemSaldoRow[]>> {
    const search = params.search.trim();
    if (!search || params.ataKeys.length === 0) return {};
    const unidade = normalizeAtaUasg(params.unidadeCodigo ?? undefined);

    let query = supabase
      .from('atas_registro_precos_itens_saldo')
      .select(ITENS_SALDO_SELECT)
      .in('ata_key', params.ataKeys)
      .or(buildItemOnlySaldoSearchFilter(search));

    if (unidade) {
      // Prefere a linha do campus selecionado; se o campus não registrou quantidade no item, mantém a linha principal para não ocultar o match.
      query = query.or(`unidade_codigo.eq.${unidade},linha_principal.is.true`);
    } else {
      query = query.eq('linha_principal', true);
    }

    const { data, error } = await query
      .order('numero_item', { ascending: true })
      .limit(1000);
    if (error) throw error;

    const porItem = new Map<string, AtaItemSaldoRow>();
    for (const raw of data ?? []) {
      const mapped = mapAtaItemSaldoRow(raw as unknown as DbRow);
      const existente = porItem.get(mapped.itemKey);
      if (unidade) {
        if (mapped.unidadeCodigo === unidade) {
          porItem.set(mapped.itemKey, mapped);
        } else if (!existente) {
          // Linha de outra unidade serve apenas como fallback de exibição do item, sem atribuir saldo de outro campus.
          porItem.set(mapped.itemKey, {
            ...mapped,
            unidadeCodigo: null,
            unidadeNome: null,
            tipoUnidade: null,
            quantidadeRegistrada: 0,
            saldoEmpenho: 0,
            percentualSaldo: 0,
            valorSaldo: 0,
          });
        }
      } else if (!existente) {
        porItem.set(mapped.itemKey, mapped);
      }
    }

    const agrupado: Record<string, AtaItemSaldoRow[]> = {};
    for (const item of porItem.values()) {
      const lista = agrupado[item.ataKey] ?? [];
      lista.push(item);
      agrupado[item.ataKey] = lista;
    }
    return agrupado;
  },

  async listItensSaldoDaAta(ataKey: string): Promise<AtaItemSaldoRow[]> {
    if (!ataKey) return [];
    const { data, error } = await supabase
      .from('atas_registro_precos_itens_saldo')
      .select(ITENS_SALDO_SELECT)
      .eq('ata_key', ataKey)
      .order('numero_item', { ascending: true })
      .order('unidade_codigo', { ascending: true, nullsFirst: true })
      .limit(2000);
    if (error) throw error;
    return (data ?? []).map((row) => mapAtaItemSaldoRow(row as unknown as DbRow));
  },

  async listEmpenhosDaAta(ataKey: string): Promise<AtaEmpenhoVinculo[]> {
    if (!ataKey) return [];
    const { data, error } = await supabase.rpc('ata_registro_precos_empenhos', { p_ata_key: ataKey });
    if (error) throw error;
    return mapAtaEmpenhos(data);
  },

  async getIndicadores(unidadeCodigo: string): Promise<AtasIndicadores> {
    const unidade = normalizeAtaUasg(unidadeCodigo);
    const empty = { atasVigentes: 0, itensComSaldo: 0, itensSaldoBaixo: 0, atasVencendo90: 0, valorSaldo: 0, valorEmpenhado: 0 };
    if (!unidade) return empty;
    const { data, error } = await supabase.rpc('atas_registro_precos_indicadores', { p_unidade: unidade });
    if (error) throw error;
    const record = recordOrEmpty(data);
    return {
      atasVigentes: Number(record.atasVigentes ?? 0),
      itensComSaldo: Number(record.itensComSaldo ?? 0),
      itensSaldoBaixo: Number(record.itensSaldoBaixo ?? 0),
      atasVencendo90: Number(record.atasVencendo90 ?? 0),
      valorSaldo: Number(record.valorSaldo ?? 0),
      valorEmpenhado: Number(record.valorEmpenhado ?? 0),
    };
  },

  async getSyncStatus(): Promise<AtasSyncStatus> {
    const [ultima, sucesso] = await Promise.all([
      supabase
        .from('atas_registro_precos_sync_runs')
        .select(SYNC_RUNS_SELECT)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('atas_registro_precos_sync_runs')
        .select(SYNC_RUNS_SELECT)
        .in('status', ['success', 'partial_success'])
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (ultima.error) throw ultima.error;
    if (sucesso.error) throw sucesso.error;
    return {
      ultimaExecucao: ultima.data ? mapAtaRegistroPrecoSyncRun(ultima.data as DbRow) : null,
      ultimoSucesso: sucesso.data ? mapAtaRegistroPrecoSyncRun(sucesso.data as DbRow) : null,
    };
  },

  /**
   * Busca itens de atas vigentes de qualquer orgao (carona). Aceita codigo CATMAT/CATSER ou texto:
   * com texto, combina o catalogo oficial CATMAT/CATSER local com os codigos das atas do IFRN (ate 5 codigos)
   * e repassa os termos da busca para filtrar as descricoes retornadas pelo Compras.gov.br.
   */
  async buscarCarona(search: string): Promise<AtasCaronaResult> {
    const termo = search.trim();
    if (!termo) return { codigos: [], itens: [], errors: [] };

    let codigos: string[] = [];
    let termos: string[] = [];

    if (/^\d{3,}$/.test(termo)) {
      codigos = [termo];
    } else {
      const [localResult, matSuggestions, srvSuggestions] = await Promise.all([
        supabase
          .from('atas_registro_precos_itens')
          .select('codigo_item')
          .ilike('descricao_item', `%${escapeIlike(termo)}%`)
          .not('codigo_item', 'is', null)
          .limit(500),
        findCatalogSuggestions(termo, 'material', 8).catch(() => []),
        findCatalogSuggestions(termo, 'service', 5).catch(() => []),
      ]);
      if (localResult.error) throw localResult.error;

      const frequencia = new Map<string, number>();
      for (const row of localResult.data ?? []) {
        const codigo = stringOrNull((row as DbRow).codigo_item);
        if (codigo) frequencia.set(codigo, (frequencia.get(codigo) ?? 0) + 1);
      }

      const localCodes = Array.from(frequencia.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([codigo]) => codigo);

      const catalogCodes = [...matSuggestions, ...srvSuggestions]
        .sort((a, b) => (b.rawScore ?? b.score) - (a.rawScore ?? a.score))
        .map((s) => s.code);

      const seen = new Set<string>();
      const merged: string[] = [];
      for (const code of [...catalogCodes, ...localCodes]) {
        if (!code || seen.has(code)) continue;
        seen.add(code);
        merged.push(code);
        if (merged.length >= 5) break;
      }
      codigos = merged;
      termos = normalizeCatalogText(termo)
        .split(' ')
        .filter((word) => word.length >= 3)
        .slice(0, 5);
    }

    if (codigos.length === 0) return { codigos: [], itens: [], errors: [] };

    const { data, error } = await supabase.functions.invoke('sync-atas-registro-precos', {
      body: {
        mode: 'carona',
        codigoItens: codigos,
        termos: termos.length > 0 ? termos : undefined,
        source: 'frontend-carona',
      },
    });
    if (error) throw error;
    const result = recordOrEmpty(data);
    return {
      codigos: stringArray(result.codigos),
      itens: Array.isArray(result.itens) ? result.itens as AtaCaronaItem[] : [],
      errors: Array.isArray(result.errors) ? result.errors as AtasCaronaResult['errors'] : [],
    };
  },

  /** Consulta sob demanda os dados de adesao (aceitaAdesao, qtdLimiteAdesao, saldoAdesoes) de um item encontrado na busca de carona. */
  async consultarAdesaoCarona(input: {
    numeroAta: string;
    unidadeGerenciadoraCodigo: string;
    numeroItem: string;
    fornecedorNi?: string | null;
  }): Promise<AtaAdesaoItemConsulta> {
    const { data, error } = await supabase.functions.invoke('sync-atas-registro-precos', {
      body: {
        mode: 'adesao-item',
        numeroAta: input.numeroAta,
        unidadeGerenciadora: input.unidadeGerenciadoraCodigo,
        numeroItem: input.numeroItem,
        fornecedorNi: input.fornecedorNi ?? null,
        source: 'frontend-carona-adesao',
      },
    });
    if (error) throw error;
    const result = recordOrEmpty(data);
    return {
      aceitaAdesao: typeof result.aceitaAdesao === 'boolean' ? result.aceitaAdesao : null,
      qtdLimiteAdesao: numberOrNull(result.qtdLimiteAdesao),
      saldoAdesoes: numberOrNull(result.saldoAdesoes),
      dataHoraAtualizacao: stringOrNull(result.dataHoraAtualizacao),
    };
  },

  /** Sincroniza agora as atas (com saldos por unidade) da UASG informada. */
  async syncUnidade(unidadeCodigo: string): Promise<AtasRegistroPrecosSyncResult> {
    const unidade = normalizeAtaUasg(unidadeCodigo);
    if (!unidade) throw new Error('Selecione um campus para sincronizar.');
    return this.sync({
      unidadeCodigos: [unidade],
      includeParticipantes: true,
      apenasVigentes: true,
      janelaDoisAnos: true,
      source: 'frontend-sincronizar-agora',
    });
  },

  async list(params: AtasRegistroPrecosListParams = {}) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.max(10, params.pageSize ?? 20);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const uasgCodigo = normalizeAtaUasg(params.uasgCodigo);

    let query = supabase
      .from('atas_registro_precos_resumo')
      .select(ATAS_SELECT, { count: 'exact' });

    if (uasgCodigo) {
      if (params.vinculo === 'gerenciadora') {
        query = query.eq('unidade_gerenciadora_codigo', uasgCodigo);
      } else if (params.vinculo === 'participante') {
        query = query.contains('unidades_participantes', [uasgCodigo]);
      } else if (params.vinculo === 'aderente') {
        query = query.contains('unidades_aderentes', [uasgCodigo]);
      } else if (params.vinculo === 'qualquer-vinculo') {
        query = query.or([
          `unidade_gerenciadora_codigo.eq.${uasgCodigo}`,
          `unidades_participantes.cs.{${uasgCodigo}}`,
          `unidades_aderentes.cs.{${uasgCodigo}}`,
        ].join(','));
      }
    }

    if (params.dataInicial) query = query.gte('data_vigencia_inicial', `${params.dataInicial}T00:00:00.000Z`);
    if (params.dataFinal) query = query.lte('data_vigencia_inicial', `${params.dataFinal}T23:59:59.999Z`);

    const vigencia = params.vigencia ?? (params.apenasVigentes ? 'vigentes' : 'todas');
    if (vigencia === 'vigentes' || vigencia === 'vencendo-30' || vigencia === 'vencendo-90') {
      const todayDate = new Date();
      const today = todayDate.toISOString().slice(0, 10);
      query = query.gte('data_vigencia_final', `${today}T00:00:00.000Z`);
      if (vigencia === 'vencendo-30' || vigencia === 'vencendo-90') {
        const dias = vigencia === 'vencendo-30' ? 30 : 90;
        const limitDate = new Date(todayDate.getTime() + dias * 86_400_000).toISOString().slice(0, 10);
        query = query.lte('data_vigencia_final', `${limitDate}T23:59:59.999Z`);
      }
    }

    const search = params.search?.trim();
    if (search) {
      query = query.or(buildAtaSearchFilter(search));
    }

    const orderColumn = vigencia === 'vencendo-30' || vigencia === 'vencendo-90'
      ? 'data_vigencia_final'
      : 'data_vigencia_inicial';
    const orderAscending = vigencia === 'vencendo-30' || vigencia === 'vencendo-90';

    const { data, error, count } = await query
      .order(orderColumn, { ascending: orderAscending, nullsFirst: false })
      .range(from, to);

    if (error) throw error;
    let rows = (data ?? []).map((row) => mapAtaRegistroPrecoRow(row as unknown as DbRow));
    if (search && rows.length > 0) {
      const { data: matchedItems, error: matchedItemsError } = await supabase
        .from('atas_registro_precos_itens')
        .select(ITEMS_SELECT)
        .in('ata_key', rows.map((row) => row.ataKey))
        .or(buildAtaItemSearchFilter(search))
        .order('numero_item');

      if (matchedItemsError) throw matchedItemsError;

      const firstMatchByAta = new Map<string, AtaRegistroPrecoItemRow>();
      for (const rawItem of matchedItems ?? []) {
        const item = mapAtaRegistroPrecoItemRow(rawItem as DbRow);
        if (!firstMatchByAta.has(item.ataKey)) {
          firstMatchByAta.set(item.ataKey, item);
        }
      }

      rows = rows.map((row) => ({
        ...row,
        itemCorrespondente: firstMatchByAta.get(row.ataKey) ?? null,
      }));
    }

    return {
      rows,
      count: count ?? 0,
    };
  },

  async listItems(ataKey: string): Promise<AtaRegistroPrecoItemRow[]> {
    const { data, error } = await supabase
      .from('atas_registro_precos_itens')
      .select(ITEMS_SELECT)
      .eq('ata_key', ataKey)
      .order('numero_item');

    if (error) throw error;
    return (data ?? []).map((row) => mapAtaRegistroPrecoItemRow(row as DbRow));
  },

  async listUnidades(ataKey: string): Promise<AtaRegistroPrecoUnidadeRow[]> {
    if (!ataKey) return [];
    const { data, error } = await supabase
      .from('atas_registro_precos_unidades')
      .select('id,unidade_item_key,item_key,ata_key,unidade_codigo,unidade_nome,quantidade_autorizada,quantidade_utilizada,saldo_quantidade,raw_data')
      .eq('ata_key', ataKey);

    if (error) throw error;
    return (data ?? []).map((row) => mapAtaRegistroPrecoUnidadeRow(row as DbRow));
  },

  async getLastSyncRun(): Promise<AtasRegistroPrecosSyncRun | null> {
    const { data, error } = await supabase
      .from('atas_registro_precos_sync_runs')
      .select(SYNC_RUNS_SELECT)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return data ? mapAtaRegistroPrecoSyncRun(data as DbRow) : null;
  },

  async sync(input: {
    unidadeCodigos?: string[];
    dataInicial?: string;
    dataFinal?: string;
    objetoBusca?: string;
    numeroAta?: string;
    includeDetalhes?: boolean;
    includeParticipantes?: boolean;
    includeAdesoes?: boolean;
    adesaoUnidadeCodigos?: string[];
    apenasVigentes?: boolean;
    janelaDoisAnos?: boolean;
    source?: string;
  } = {}): Promise<AtasRegistroPrecosSyncResult> {
    const unidadeCodigos = input.unidadeCodigos
      ?.map((codigo) => normalizeAtaUasg(codigo))
      .filter(Boolean) as string[] | undefined;
    const adesaoUnidadeCodigos = input.adesaoUnidadeCodigos
      ?.map((codigo) => normalizeAtaUasg(codigo))
      .filter(Boolean) as string[] | undefined;

    const { data, error } = await supabase.functions.invoke('sync-atas-registro-precos', {
      body: {
        unidadeCodigos: unidadeCodigos?.length ? unidadeCodigos : undefined,
        adesaoUnidadeCodigos: adesaoUnidadeCodigos?.length ? adesaoUnidadeCodigos : undefined,
        dataInicial: input.dataInicial,
        dataFinal: input.dataFinal,
        objetoBusca: input.objetoBusca?.trim() || undefined,
        numeroAta: input.numeroAta?.trim() || undefined,
        includeDetalhes: input.includeDetalhes,
        includeParticipantes: input.includeParticipantes,
        includeAdesoes: input.includeAdesoes,
        apenasVigentes: input.apenasVigentes,
        janelaDoisAnos: input.janelaDoisAnos,
        source: input.source ?? 'frontend-manual',
      },
    });

    if (error) throw error;
    const result = data as AtasRegistroPrecosSyncResult;
    return result;
  },

  async syncInternalUasgs(input: {
    dataInicial?: string;
    dataFinal?: string;
    objetoBusca?: string;
    includeParticipantes?: boolean;
    includeAdesoes?: boolean;
    adesaoUnidadeCodigos?: string[];
    source?: string;
  } = {}) {
    const results = [];
    for (const unidadeCodigo of DEFAULT_PNCP_UASGS) {
      try {
        results.push(await this.sync({
          unidadeCodigos: [unidadeCodigo],
          dataInicial: input.dataInicial,
          dataFinal: input.dataFinal,
          objetoBusca: input.objetoBusca,
          adesaoUnidadeCodigos: input.adesaoUnidadeCodigos,
          includeDetalhes: false,
          includeParticipantes: input.includeParticipantes,
          includeAdesoes: input.includeAdesoes,
          source: input.source ?? 'frontend-ifrn-cache',
        }));
      } catch (error) {
        results.push({
          runId: '',
          status: 'error' as const,
          fetched: 0,
          upserted: 0,
          counts: {} as Record<string, number>,
          errors: [{
            scope: `${unidadeCodigo}:invoke`,
            message: errorToMessage(error),
          }],
        });
      }
    }

    const errors = results.flatMap((result) => result.errors ?? []);
    const hasPartial = results.some((result) => result.status === 'partial_success');
    return {
      runId: results.at(-1)?.runId ?? '',
      status: errors.length || hasPartial ? 'partial_success' : 'success',
      fetched: results.reduce((sum, result) => sum + result.fetched, 0),
      upserted: results.reduce((sum, result) => sum + result.upserted, 0),
      counts: results.reduce<Record<string, number>>((acc, result) => {
        for (const [key, value] of Object.entries(result.counts ?? {})) {
          acc[key] = (acc[key] ?? 0) + Number(value);
        }
        return acc;
      }, {}),
      errors,
    };
  },

  /**
   * Busca rapida (somente leitura em Postgres) de itens em Atas de Registro de Precos
   * vigentes do IFRN para exibir o alerta "Ja existe Ata vigente no IFRN?" na Pesquisa de Precos.
   */
  async findVigentesParaPesquisa(input: {
    query?: string;
    catalogCode?: string;
    limit?: number;
  }): Promise<AtaVigenteMatch[]> {
    const cleanCode = (input.catalogCode || '').replace(/\D/g, '').trim();
    const cleanQuery = (input.query || '').trim();
    const limit = Math.min(Math.max(input.limit ?? 8, 1), 20);
    if (!cleanCode && cleanQuery.length < 3) return [];

    const todayIso = new Date().toISOString().slice(0, 10);
    const { data: vigentesAtas, error: atasError } = await supabase
      .from('atas_registro_precos')
      .select('ata_key,numero_ata,numero_compra,ano_compra,unidade_gerenciadora_codigo,unidade_gerenciadora_nome,data_vigencia_inicial,data_vigencia_final,objeto')
      .gte('data_vigencia_final', todayIso)
      .limit(500);

    if (atasError || !vigentesAtas || vigentesAtas.length === 0) return [];

    const ataByKey = new Map<string, DbRow>();
    const ataKeys: string[] = [];
    for (const row of vigentesAtas as DbRow[]) {
      const key = stringOrNull(row.ata_key);
      if (key) {
        ataByKey.set(key, row);
        ataKeys.push(key);
      }
    }
    if (ataKeys.length === 0) return [];

    let itemQuery = supabase
      .from('atas_registro_precos_itens')
      .select('ata_key,numero_item,codigo_item,descricao_item,fornecedor_nome,fornecedor_ni,quantidade_homologada,valor_unitario')
      .in('ata_key', ataKeys.slice(0, 200))
      .gt('valor_unitario', 0)
      .order('valor_unitario', { ascending: true })
      .limit(limit * 3);

    if (cleanCode.length >= 4) {
      itemQuery = itemQuery.eq('codigo_item', cleanCode);
    } else {
      const keywords = normalizeCatalogText(cleanQuery)
        .split(' ')
        .filter((word) => word.length >= 3)
        .slice(0, 3);
      if (keywords.length === 0) return [];
      for (const kw of keywords) {
        itemQuery = itemQuery.ilike('descricao_item', `%${escapeIlike(kw)}%`);
      }
    }

    const { data: matchedItems, error: itemsError } = await itemQuery;
    if (itemsError || !matchedItems) return [];

    const seen = new Set<string>();
    const matches: AtaVigenteMatch[] = [];
    for (const raw of matchedItems as DbRow[]) {
      const ataKey = stringOrNull(raw.ata_key);
      if (!ataKey) continue;
      const ata = ataByKey.get(ataKey);
      if (!ata) continue;
      const numeroItem = stringOrNull(raw.numero_item) || '1';
      const dedupeKey = `${ataKey}::${numeroItem}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      matches.push({
        ataKey,
        numeroAta: stringOrNull(ata.numero_ata) || ataKey,
        numeroCompra: stringOrNull(ata.numero_compra),
        anoCompra: numberOrNull(ata.ano_compra),
        unidadeGerenciadoraCodigo: stringOrNull(ata.unidade_gerenciadora_codigo) || '',
        unidadeGerenciadoraNome: stringOrNull(ata.unidade_gerenciadora_nome),
        dataVigenciaInicial: stringOrNull(ata.data_vigencia_inicial),
        dataVigenciaFinal: stringOrNull(ata.data_vigencia_final),
        objeto: stringOrNull(ata.objeto),
        numeroItem,
        codigoItem: stringOrNull(raw.codigo_item),
        descricaoItem: stringOrNull(raw.descricao_item) || 'Item da Ata',
        fornecedorNome: stringOrNull(raw.fornecedor_nome),
        fornecedorNi: stringOrNull(raw.fornecedor_ni),
        quantidadeHomologada: numberOrNull(raw.quantidade_homologada),
        valorUnitario: numberOrNull(raw.valor_unitario),
      });
      if (matches.length >= limit) break;
    }

    return matches;
  },
};
