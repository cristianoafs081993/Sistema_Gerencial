import { supabase } from '@/lib/supabase';
import {
  DEFAULT_PNCP_UASG,
  DEFAULT_PNCP_UASGS,
  IFRN_CNPJ,
  IFRN_UASG_CATALOG,
  buildComprasGovCompraKey,
  buildPncpCompraUrl,
} from '@/lib/licitacoesPncp';
import { getNumeroDaCompra, type IrpPregaoItem } from '@/lib/irpPregao';
import { variantesNumeroPregao } from '@/lib/pregaoNumero';

const SYNC_FUNCTION_UNAVAILABLE_MESSAGE = [
  'Nao foi possivel acessar a Edge Function sync-licitacoes-pncp.',
  'Verifique se a function foi publicada no Supabase remoto e se o preflight CORS responde HTTP 200.',
].join(' ');

const LICITACOES_SELECT = [
  'id',
  'numero_controle_pncp',
  'cnpj_orgao',
  'razao_social_orgao',
  'ano_compra',
  'sequencial_compra',
  'numero_compra',
  'processo',
  'objeto_compra',
  'modalidade_id',
  'modalidade_nome',
  'modo_disputa_id',
  'modo_disputa_nome',
  'situacao_compra_id',
  'situacao_compra_nome',
  'uasg_codigo',
  'uasg_nome',
  'unidade_uf',
  'unidade_municipio',
  'unidade_codigo_ibge',
  'valor_total_estimado',
  'valor_total_homologado',
  'srp',
  'data_publicacao_pncp',
  'data_abertura_proposta',
  'data_encerramento_proposta',
  'data_inclusao',
  'data_atualizacao',
  'data_atualizacao_global',
  'amparo_legal_codigo',
  'amparo_legal_nome',
  'amparo_legal_descricao',
  'tipo_instrumento_convocatorio_codigo',
  'tipo_instrumento_convocatorio_nome',
  'usuario_nome',
  'informacao_complementar',
  'link_sistema_origem',
  'link_processo_eletronico',
  'raw_data',
  'compras_gov_data',
  'updated_at',
].join(',');

const SYNC_RUNS_SELECT = 'id,started_at,finished_at,status,cnpj_orgao,unidade_codigos,data_inicial,data_final,modalidade_id,total_windows,total_fetched,total_upserted,error_message,details';

export type LicitacaoPncpProposalStatus = 'todos' | 'abertas' | 'encerradas' | 'futuras';
export type LicitacaoPncpSrpFilter = 'todos' | 'sim' | 'nao';

export type LicitacoesPncpListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  objetoBusca?: string;
  itemBusca?: string;
  uasgCodigo?: string;
  situacao?: string;
  srp?: LicitacaoPncpSrpFilter;
  proposalStatus?: LicitacaoPncpProposalStatus;
  dataInicial?: string;
  dataFinal?: string;
};

export type LicitacaoPncpRow = {
  id: string;
  numeroControlePncp: string;
  cnpjOrgao: string;
  razaoSocialOrgao: string | null;
  anoCompra: number;
  sequencialCompra: number;
  numeroCompra: string | null;
  processo: string | null;
  objetoCompra: string | null;
  modalidadeId: number | null;
  modalidadeNome: string | null;
  modoDisputaId: number | null;
  modoDisputaNome: string | null;
  situacaoCompraId: number | null;
  situacaoCompraNome: string | null;
  uasgCodigo: string | null;
  uasgNome: string | null;
  unidadeUf: string | null;
  unidadeMunicipio: string | null;
  unidadeCodigoIbge: string | null;
  valorTotalEstimado: number | null;
  valorTotalHomologado: number | null;
  srp: boolean | null;
  dataPublicacaoPncp: string | null;
  dataAberturaProposta: string | null;
  dataEncerramentoProposta: string | null;
  dataInclusao: string | null;
  dataAtualizacao: string | null;
  dataAtualizacaoGlobal: string | null;
  amparoLegalCodigo: number | null;
  amparoLegalNome: string | null;
  amparoLegalDescricao: string | null;
  tipoInstrumentoConvocatorioCodigo: number | null;
  tipoInstrumentoConvocatorioNome: string | null;
  usuarioNome: string | null;
  informacaoComplementar: string | null;
  linkSistemaOrigem: string | null;
  linkProcessoEletronico: string | null;
  rawData: Record<string, unknown>;
  comprasGovData: Record<string, unknown>;
  updatedAt: string;
};

export type LicitacaoPncpUasgOption = {
  codigo: string;
  nome: string | null;
};

export type LicitacoesPncpListResult = {
  rows: LicitacaoPncpRow[];
  count: number;
};

export type LicitacoesPncpSyncRun = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'success' | 'partial_success' | 'error';
  cnpjOrgao: string;
  unidadeCodigos: string[];
  dataInicial: string;
  dataFinal: string;
  modalidadeId: number;
  totalWindows: number;
  totalFetched: number;
  totalUpserted: number;
  errorMessage: string | null;
  details: Record<string, unknown>;
};

type DbLicitacaoRow = Record<string, unknown>;
type DbSyncRunRow = Record<string, unknown>;

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const normalized = String(value);
  return normalized.trim() ? normalized : null;
}

function recordOrEmpty(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function escapeIlike(value: string) {
  return value.replace(/[%_]/g, (match) => `\\${match}`);
}

function normalizeUasgCodigo(value?: string) {
  const normalized = value?.replace(/\D/g, '') ?? '';
  return normalized || null;
}

function getUnknownRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

export function normalizeLicitacoesPncpSyncError(error: unknown): Error {
  const record = getUnknownRecord(error);
  const message = error instanceof Error ? error.message : stringOrNull(record?.message) ?? String(error);
  const name = stringOrNull(record?.name);
  const context = getUnknownRecord(record?.context);
  const status = Number(context?.status ?? record?.status);

  if (
    name === 'FunctionsFetchError'
    || status === 404
    || /failed to fetch|fetch failed|networkerror|cors/i.test(message)
  ) {
    return new Error(SYNC_FUNCTION_UNAVAILABLE_MESSAGE);
  }

  return error instanceof Error ? error : new Error(message);
}

export function mapLicitacaoPncpRow(row: DbLicitacaoRow): LicitacaoPncpRow {
  const match = String(row.numero_controle_pncp || '').match(/^(\d{14})-\d+-(\d+)\/(\d{4})/);
  const cnpjFromCtrl = match ? match[1] : '';
  const seqFromCtrl = match ? Number(match[2]) : 0;
  const yearFromCtrl = match ? Number(match[3]) : 0;

  return {
    id: String(row.id),
    numeroControlePncp: String(row.numero_controle_pncp),
    cnpjOrgao: (row.cnpj_orgao && String(row.cnpj_orgao) !== 'null')
      ? String(row.cnpj_orgao)
      : (cnpjFromCtrl || IFRN_CNPJ),
    razaoSocialOrgao: stringOrNull(row.razao_social_orgao),
    anoCompra: Number(row.ano_compra) || yearFromCtrl,
    sequencialCompra: Number(row.sequencial_compra) || seqFromCtrl,
    numeroCompra: stringOrNull(row.numero_compra),
    processo: stringOrNull(row.processo),
    objetoCompra: stringOrNull(row.objeto_compra),
    modalidadeId: numberOrNull(row.modalidade_id),
    modalidadeNome: stringOrNull(row.modalidade_nome),
    modoDisputaId: numberOrNull(row.modo_disputa_id),
    modoDisputaNome: stringOrNull(row.modo_disputa_nome),
    situacaoCompraId: numberOrNull(row.situacao_compra_id),
    situacaoCompraNome: stringOrNull(row.situacao_compra_nome),
    uasgCodigo: stringOrNull(row.uasg_codigo),
    uasgNome: stringOrNull(row.uasg_nome),
    unidadeUf: stringOrNull(row.unidade_uf),
    unidadeMunicipio: stringOrNull(row.unidade_municipio),
    unidadeCodigoIbge: stringOrNull(row.unidade_codigo_ibge),
    valorTotalEstimado: numberOrNull(row.valor_total_estimado),
    valorTotalHomologado: numberOrNull(row.valor_total_homologado),
    srp: typeof row.srp === 'boolean' ? row.srp : null,
    dataPublicacaoPncp: stringOrNull(row.data_publicacao_pncp),
    dataAberturaProposta: stringOrNull(row.data_abertura_proposta),
    dataEncerramentoProposta: stringOrNull(row.data_encerramento_proposta),
    dataInclusao: stringOrNull(row.data_inclusao),
    dataAtualizacao: stringOrNull(row.data_atualizacao),
    dataAtualizacaoGlobal: stringOrNull(row.data_atualizacao_global),
    amparoLegalCodigo: numberOrNull(row.amparo_legal_codigo),
    amparoLegalNome: stringOrNull(row.amparo_legal_nome),
    amparoLegalDescricao: stringOrNull(row.amparo_legal_descricao),
    tipoInstrumentoConvocatorioCodigo: numberOrNull(row.tipo_instrumento_convocatorio_codigo),
    tipoInstrumentoConvocatorioNome: stringOrNull(row.tipo_instrumento_convocatorio_nome),
    usuarioNome: stringOrNull(row.usuario_nome),
    informacaoComplementar: stringOrNull(row.informacao_complementar),
    linkSistemaOrigem: stringOrNull(row.link_sistema_origem),
    linkProcessoEletronico: stringOrNull(row.link_processo_eletronico),
    rawData: recordOrEmpty(row.raw_data),
    comprasGovData: recordOrEmpty(row.compras_gov_data),
    updatedAt: String(row.updated_at),
  };
}

export function mapLicitacaoPncpSyncRun(row: DbSyncRunRow): LicitacoesPncpSyncRun {
  return {
    id: String(row.id),
    startedAt: String(row.started_at),
    finishedAt: stringOrNull(row.finished_at),
    status: String(row.status) as LicitacoesPncpSyncRun['status'],
    cnpjOrgao: String(row.cnpj_orgao),
    unidadeCodigos: Array.isArray(row.unidade_codigos) ? row.unidade_codigos.map(String) : [],
    dataInicial: String(row.data_inicial),
    dataFinal: String(row.data_final),
    modalidadeId: Number(row.modalidade_id),
    totalWindows: Number(row.total_windows ?? 0),
    totalFetched: Number(row.total_fetched ?? 0),
    totalUpserted: Number(row.total_upserted ?? 0),
    errorMessage: stringOrNull(row.error_message),
    details: recordOrEmpty(row.details),
  };
}

const PREGOES_LIST_SELECT = [
  'id', 'numero_controle_pncp', 'cnpj_orgao', 'ano_compra', 'sequencial_compra', 'numero_compra', 'processo',
  'objeto_compra', 'modalidade_id', 'modo_disputa_nome', 'situacao_compra_id', 'situacao_compra_nome',
  'uasg_codigo', 'uasg_nome', 'valor_total_estimado', 'valor_total_homologado', 'srp', 'data_publicacao_pncp',
  'data_abertura_proposta', 'data_encerramento_proposta', 'data_atualizacao_global', 'link_sistema_origem',
  'amparo_legal_nome', 'itens_sincronizados_em', 'updated_at',
].join(',');

const PREGAO_ITENS_SELECT = 'numero_item,descricao,material_ou_servico,unidade_medida,quantidade,valor_unitario_estimado,valor_total_estimado,situacao_item,criterio_julgamento,tipo_beneficio,tem_resultado';
const PREGAO_RESULTADOS_SELECT = 'numero_item,sequencial_resultado,fornecedor_ni,fornecedor_nome,porte_fornecedor,quantidade_homologada,valor_unitario_homologado,valor_total_homologado,percentual_desconto,data_resultado,situacao';

export type PregaoFaseFiltro = 'todas' | 'propostas' | 'julgamento' | 'homologado' | 'cancelado';

export type PregoesListParams = {
  unidadeCodigo: string | null;
  fase: PregaoFaseFiltro;
  search?: string;
  srp?: boolean;
  page?: number;
  pageSize?: number;
};

export type PregoesIndicadores = {
  sessoesProximos15Dias: number;
  recebendoPropostas: number;
  emJulgamento: number;
  homologados12Meses: number;
  economia12Meses: number;
  percentualEconomia12Meses: number | null;
};

export type PregoesSyncStatus = {
  ultimaExecucao: LicitacoesPncpSyncRun | null;
  ultimoSucesso: LicitacoesPncpSyncRun | null;
};

export type PregaoItemResultado = {
  fornecedorNi: string | null;
  fornecedorNome: string | null;
  porteFornecedor: string | null;
  quantidadeHomologada: number | null;
  valorUnitarioHomologado: number | null;
  valorTotalHomologado: number | null;
  percentualDesconto: number | null;
  dataResultado: string | null;
};

export type PregaoItem = {
  numeroItem: number;
  descricao: string | null;
  materialOuServico: string | null;
  unidadeMedida: string | null;
  quantidade: number | null;
  valorUnitarioEstimado: number | null;
  valorTotalEstimado: number | null;
  situacaoItem: string | null;
  criterioJulgamento: string | null;
  tipoBeneficio: string | null;
  temResultado: boolean;
  resultados: PregaoItemResultado[];
  valorTotalHomologado: number | null;
};

export type PregaoAta = {
  ataKey: string;
  numeroAta: string;
  dataVigenciaInicial: string | null;
  dataVigenciaFinal: string | null;
  vigente: boolean;
  linkAtaPncp: string | null;
  fornecedores: number;
};

export type PregaoContrato = {
  id: string;
  numero: string;
  fornecedorNome: string | null;
  fornecedorDocumento: string | null;
  objeto: string | null;
  valorGlobal: number | null;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  ativo: boolean | null;
};

export type PregaoEmpenho = {
  empenho: string;
  empenhoResumido: string | null;
  ugEmitente: string | null;
  dataEmissao: string | null;
  valor: number | null;
  observacao: string | null;
  favorecidoNome: string | null;
  valorLiquidado: number | null;
  valorPago: number | null;
  naBaseLocal: boolean;
  /** exato: NE registrada no Contratos.gov com a licitação; provavel: citada no texto da NE no SIAFI. */
  origem: 'exato' | 'provavel';
  /** Contrato do Contratos.gov em que a NE está registrada, quando houver. */
  contrato: string | null;
};

export type PregaoExecucao = {
  fonte: string;
  sincronizadoEm: string | null;
  empenhado: number;
  liquidado: number;
  pago: number;
  aEmpenhar: number | null;
  empenhos: PregaoEmpenho[];
};

export function mapPregaoExecucao(data: unknown): PregaoExecucao {
  const record = recordOrEmpty(data);
  const empenhado = Number(record.empenhado ?? 0);
  const homologado = numberOrNull(record.valorHomologado);
  return {
    fonte: String(record.fonte ?? ''),
    sincronizadoEm: stringOrNull(record.sincronizadoEm),
    empenhado,
    liquidado: Number(record.liquidado ?? 0),
    pago: Number(record.pago ?? 0),
    aEmpenhar: homologado && homologado > 0 ? Math.max(homologado - empenhado, 0) : null,
    empenhos: (Array.isArray(record.empenhos) ? record.empenhos : []).map((item) => {
      const row = recordOrEmpty(item);
      return {
        empenho: String(row.empenho ?? ''),
        empenhoResumido: stringOrNull(row.empenhoResumido),
        ugEmitente: stringOrNull(row.ugEmitente),
        dataEmissao: stringOrNull(row.dataEmissao),
        valor: numberOrNull(row.valor),
        observacao: stringOrNull(row.observacao),
        favorecidoNome: stringOrNull(row.favorecidoNome),
        valorLiquidado: numberOrNull(row.valorLiquidado),
        valorPago: numberOrNull(row.valorPago),
        naBaseLocal: row.naBaseLocal === true,
        origem: row.origem === 'provavel' ? 'provavel' : 'exato',
        contrato: stringOrNull(row.contrato),
      };
    }),
  };
}

export type PregaoDetalhe = {
  itens: PregaoItem[];
  atas: PregaoAta[];
  contratos: PregaoContrato[];
};

export function mergePregaoItens(itens: Record<string, unknown>[], resultados: Record<string, unknown>[]): PregaoItem[] {
  const porItem = new Map<number, PregaoItemResultado[]>();
  for (const row of resultados) {
    const numero = Number(row.numero_item);
    const list = porItem.get(numero) ?? [];
    list.push({
      fornecedorNi: stringOrNull(row.fornecedor_ni),
      fornecedorNome: stringOrNull(row.fornecedor_nome),
      porteFornecedor: stringOrNull(row.porte_fornecedor),
      quantidadeHomologada: numberOrNull(row.quantidade_homologada),
      valorUnitarioHomologado: numberOrNull(row.valor_unitario_homologado),
      valorTotalHomologado: numberOrNull(row.valor_total_homologado),
      percentualDesconto: numberOrNull(row.percentual_desconto),
      dataResultado: stringOrNull(row.data_resultado),
    });
    porItem.set(numero, list);
  }
  return itens.map((row) => {
    const numeroItem = Number(row.numero_item);
    const itemResultados = porItem.get(numeroItem) ?? [];
    const homologados = itemResultados.map((r) => r.valorTotalHomologado).filter((v): v is number => v !== null);
    return {
      numeroItem,
      descricao: stringOrNull(row.descricao),
      materialOuServico: stringOrNull(row.material_ou_servico),
      unidadeMedida: stringOrNull(row.unidade_medida),
      quantidade: numberOrNull(row.quantidade),
      valorUnitarioEstimado: numberOrNull(row.valor_unitario_estimado),
      valorTotalEstimado: numberOrNull(row.valor_total_estimado),
      situacaoItem: stringOrNull(row.situacao_item),
      criterioJulgamento: stringOrNull(row.criterio_julgamento),
      tipoBeneficio: stringOrNull(row.tipo_beneficio),
      temResultado: row.tem_resultado === true,
      resultados: itemResultados,
      valorTotalHomologado: homologados.length ? homologados.reduce((a, b) => a + b, 0) : null,
    };
  });
}

const NUMERO_CONTROLE_PNCP = /^\d{14}-\d+-\d+\/\d{4}$/;
const IRP_PREGAO_SELECT = 'uasg_gerenciadora,ano_irp,sequencial_irp,id_compra,modalidade,numero_controle_pncp,processo,objeto,situacao_compra,valor_estimado,valor_homologado,data_publicacao,data_abertura_propostas,data_encerramento_propostas,verificado_em';

/** Pregão de outro órgão, aberto a partir de uma IRP: não tem minutas nem atas no SIAGES. */
export function isPregaoDeOutroOrgao(row: Pick<LicitacaoPncpRow, 'uasgCodigo'>): boolean {
  return Boolean(row.uasgCodigo) && !DEFAULT_PNCP_UASGS.includes(row.uasgCodigo as string);
}

/** `irp_pregoes` guarda o horário de Brasília sem fuso; a tela espera esse relógio como UTC (`formatSessaoPregao`). */
function relogioComoUtc(value: unknown): string | null {
  const texto = stringOrNull(value);
  return texto ? `${texto.slice(0, 19)}Z` : null;
}

/** Linha de `irp_pregoes` no formato da tela de Pregões. */
export function mapIrpPregaoParaLicitacao(row: DbLicitacaoRow, uasgNome: string | null): LicitacaoPncpRow {
  const situacao = String(row.situacao_compra ?? '');
  const idCompra = stringOrNull(row.id_compra);
  const [numeroCompra, anoCompra] = getNumeroDaCompra(idCompra)?.split('/') ?? [null, null];
  return mapLicitacaoPncpRow({
    id: `irp-${row.uasg_gerenciadora}-${row.ano_irp}-${row.sequencial_irp}`,
    numero_controle_pncp: row.numero_controle_pncp,
    numero_compra: numeroCompra,
    ano_compra: anoCompra,
    processo: row.processo,
    objeto_compra: row.objeto,
    modalidade_id: 6,
    modalidade_nome: row.modalidade,
    situacao_compra_id: /revogad/i.test(situacao) ? 2 : /anulad/i.test(situacao) ? 3 : /suspens/i.test(situacao) ? 4 : 1,
    situacao_compra_nome: row.situacao_compra,
    uasg_codigo: row.uasg_gerenciadora,
    uasg_nome: uasgNome,
    valor_total_estimado: row.valor_estimado,
    valor_total_homologado: row.valor_homologado,
    srp: true,
    data_publicacao_pncp: relogioComoUtc(row.data_publicacao),
    data_abertura_proposta: relogioComoUtc(row.data_abertura_propostas),
    data_encerramento_proposta: relogioComoUtc(row.data_encerramento_propostas),
    link_sistema_origem: idCompra
      ? `https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/public/compras/acompanhamento-compra?compra=${idCompra}`
      : null,
    updated_at: row.verificado_em,
  });
}

export function mapIrpPregaoItens(itens: IrpPregaoItem[]): PregaoItem[] {
  const vezes = (a: number | null, b: number | null) => (a === null || b === null ? null : a * b);
  return itens.map((item) => {
    const quantidadeHomologada = item.quantidadeHomologada ?? item.quantidade;
    const valorTotalHomologado = item.valorTotalHomologado ?? vezes(quantidadeHomologada, item.valorUnitarioHomologado);
    return {
      numeroItem: item.numero,
      descricao: item.descricao,
      materialOuServico: null,
      unidadeMedida: item.unidade ?? null,
      quantidade: item.quantidade,
      valorUnitarioEstimado: item.valorUnitarioEstimado,
      valorTotalEstimado: vezes(item.quantidade, item.valorUnitarioEstimado),
      situacaoItem: item.situacao,
      criterioJulgamento: null,
      tipoBeneficio: null,
      temResultado: item.fornecedor !== null,
      resultados: item.fornecedor === null ? [] : [{
        fornecedorNi: item.fornecedorNi ?? null,
        fornecedorNome: item.fornecedor,
        porteFornecedor: null,
        quantidadeHomologada,
        valorUnitarioHomologado: item.valorUnitarioHomologado,
        valorTotalHomologado,
        percentualDesconto: null,
        dataResultado: null,
      }],
      valorTotalHomologado: item.fornecedor === null ? null : valorTotalHomologado,
    };
  });
}

async function getPregaoDeIrp(numeroControlePncp: string): Promise<LicitacaoPncpRow | null> {
  const { data, error } = await supabase.from('irp_pregoes').select(IRP_PREGAO_SELECT)
    .eq('numero_controle_pncp', numeroControlePncp).limit(1);
  if (error) throw error;
  const row = (data ?? [])[0] as unknown as DbLicitacaoRow | undefined;
  if (!row) return null;
  const { data: irps } = await supabase.from('irp_participacoes_ifrn').select('nome_uasg_gerenciadora')
    .eq('uasg_gerenciadora', String(row.uasg_gerenciadora)).not('nome_uasg_gerenciadora', 'is', null).limit(1);
  const nome = (irps ?? [])[0] as { nome_uasg_gerenciadora: string } | undefined;
  return mapIrpPregaoParaLicitacao(row, nome?.nome_uasg_gerenciadora ?? null);
}

function mapPregaoAta(row: Record<string, unknown>): PregaoAta {
  return {
    ataKey: String(row.ataKey ?? ''),
    numeroAta: String(row.numeroAta ?? ''),
    dataVigenciaInicial: stringOrNull(row.dataVigenciaInicial),
    dataVigenciaFinal: stringOrNull(row.dataVigenciaFinal),
    vigente: row.vigente === true,
    linkAtaPncp: stringOrNull(row.linkAtaPncp),
    fornecedores: Number(row.fornecedores ?? 0),
  };
}

function mapPregaoContrato(row: Record<string, unknown>): PregaoContrato {
  return {
    id: String(row.id ?? ''),
    numero: String(row.numero ?? ''),
    fornecedorNome: stringOrNull(row.fornecedorNome),
    fornecedorDocumento: stringOrNull(row.fornecedorDocumento),
    objeto: stringOrNull(row.objeto),
    valorGlobal: numberOrNull(row.valorGlobal),
    vigenciaInicio: stringOrNull(row.vigenciaInicio),
    vigenciaFim: stringOrNull(row.vigenciaFim),
    ativo: typeof row.ativo === 'boolean' ? row.ativo : null,
  };
}

export function getProposalStatus(row: Pick<LicitacaoPncpRow, 'dataAberturaProposta' | 'dataEncerramentoProposta'>, now = new Date()) {
  const abertura = row.dataAberturaProposta ? new Date(row.dataAberturaProposta) : null;
  const encerramento = row.dataEncerramentoProposta ? new Date(row.dataEncerramentoProposta) : null;

  if (abertura && now < abertura) return 'Futura';
  if (abertura && encerramento && now >= abertura && now <= encerramento) return 'Aberta';
  if (encerramento && now > encerramento) return 'Encerrada';
  return 'Sem prazo';
}

export function getLicitacaoLinks(row: LicitacaoPncpRow) {
  const pncpUrl = buildPncpCompraUrl(row.cnpjOrgao || IFRN_CNPJ, row.anoCompra, row.sequencialCompra);
  const comprasKey = buildComprasGovCompraKey(row.uasgCodigo, row.modalidadeId, row.numeroCompra, row.anoCompra);

  return {
    pncpUrl,
    comprasGovUrl: row.linkSistemaOrigem,
    comprasKey,
  };
}

export const licitacoesPncpService = {
  async list(params: LicitacoesPncpListParams = {}): Promise<LicitacoesPncpListResult> {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.max(10, params.pageSize ?? 20);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = supabase
      .from('licitacoes_pncp')
      .select(LICITACOES_SELECT, { count: 'exact' });

    const uasgCodigo = normalizeUasgCodigo(params.uasgCodigo);
    if (uasgCodigo) {
      query = query.eq('uasg_codigo', uasgCodigo);
    }

    if (params.situacao && params.situacao !== 'todos') {
      query = query.eq('situacao_compra_nome', params.situacao);
    }

    if (params.srp === 'sim') query = query.eq('srp', true);
    if (params.srp === 'nao') query = query.eq('srp', false);

    if (params.dataInicial) {
      query = query.gte('data_publicacao_pncp', `${params.dataInicial}T00:00:00.000Z`);
    }
    if (params.dataFinal) {
      query = query.lte('data_publicacao_pncp', `${params.dataFinal}T23:59:59.999Z`);
    }

    const now = new Date().toISOString();
    if (params.proposalStatus === 'abertas') {
      query = query.lte('data_abertura_proposta', now).gte('data_encerramento_proposta', now);
    } else if (params.proposalStatus === 'encerradas') {
      query = query.lt('data_encerramento_proposta', now);
    } else if (params.proposalStatus === 'futuras') {
      query = query.gt('data_abertura_proposta', now);
    }

    const objetoBusca = params.objetoBusca?.trim();
    if (objetoBusca) {
      query = query.ilike('objeto_compra', `%${escapeIlike(objetoBusca)}%`);
    }

    const itemBusca = params.itemBusca?.trim();
    if (itemBusca) {
      query = query.filter('raw_data->>itens', 'ilike', `%${escapeIlike(itemBusca)}%`);
    }

    const search = params.search?.trim();
    if (search) {
      const escaped = escapeIlike(search);
      query = query.or([
        `numero_controle_pncp.ilike.%${escaped}%`,
        `numero_compra.ilike.%${escaped}%`,
        `processo.ilike.%${escaped}%`,
        `uasg_nome.ilike.%${escaped}%`,
      ].join(','));
    }

    const { data, error, count } = await query
      .order('data_publicacao_pncp', { ascending: false, nullsFirst: false })
      .range(from, to);

    if (error) throw error;
    return {
      rows: (data ?? []).map((row) => mapLicitacaoPncpRow(row as unknown as DbLicitacaoRow)),
      count: count ?? 0,
    };
  },

  async listUasgs(): Promise<LicitacaoPncpUasgOption[]> {
    const { data, error } = await supabase
      .from('licitacoes_pncp')
      .select('uasg_codigo,uasg_nome')
      .not('uasg_codigo', 'is', null)
      .order('uasg_codigo');

    if (error) throw error;

    const options = new Map<string, LicitacaoPncpUasgOption>();
    for (const row of data ?? []) {
      const codigo = stringOrNull((row as DbLicitacaoRow).uasg_codigo);
      if (!codigo) continue;
      if (!options.has(codigo)) {
        options.set(codigo, {
          codigo,
          nome: stringOrNull((row as DbLicitacaoRow).uasg_nome),
        });
      }
    }

    if (!options.has(DEFAULT_PNCP_UASG)) {
      options.set(DEFAULT_PNCP_UASG, {
        codigo: DEFAULT_PNCP_UASG,
        nome: 'Campus Currais Novos',
      });
    }

    for (const item of IFRN_UASG_CATALOG) {
      if (!options.has(item.codigo)) {
        options.set(item.codigo, {
          codigo: item.codigo,
          nome: item.aliases?.length ? `${item.nome} (${item.aliases.join(', ')})` : item.nome,
        });
      }
    }

    return Array.from(options.values()).sort((a, b) => a.codigo.localeCompare(b.codigo));
  },

  async listSituacoes(): Promise<string[]> {
    const { data, error } = await supabase
      .from('licitacoes_pncp')
      .select('situacao_compra_nome')
      .not('situacao_compra_nome', 'is', null)
      .order('situacao_compra_nome');

    if (error) throw error;

    return Array.from(new Set((data ?? [])
      .map((row) => stringOrNull((row as DbLicitacaoRow).situacao_compra_nome))
      .filter(Boolean) as string[]));
  },

  async getLastSyncRun(): Promise<LicitacoesPncpSyncRun | null> {
    const { data, error } = await supabase
      .from('licitacoes_pncp_sync_runs')
      .select(SYNC_RUNS_SELECT)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return data ? mapLicitacaoPncpSyncRun(data as DbSyncRunRow) : null;
  },

  async sync(input: {
    unidadeCodigos?: string[];
    objetoBusca?: string;
    itemBusca?: string;
    dataInicial?: string;
    dataFinal?: string;
    source?: string;
  } = {}) {
    const unidadeCodigos = input.unidadeCodigos
      ?.map((codigo) => normalizeUasgCodigo(codigo))
      .filter(Boolean) as string[] | undefined;

    const { data, error } = await supabase.functions.invoke('sync-licitacoes-pncp', {
      body: {
        unidadeCodigos: unidadeCodigos?.length ? unidadeCodigos : undefined,
        objetoBusca: input.objetoBusca?.trim() || undefined,
        itemBusca: input.itemBusca?.trim() || undefined,
        dataInicial: input.dataInicial,
        dataFinal: input.dataFinal,
        source: input.source ?? 'frontend-manual',
      },
    });

    if (error) throw normalizeLicitacoesPncpSyncError(error);
    const result = data as {
      runId: string;
      status: string;
      fetched: number;
      uniqueRows: number;
      matchedRows?: number;
      upserted: number;
      errors?: Array<{ scope: string; message: string }>;
    };
    if (result.status === 'error') {
      const firstError = result.errors?.[0];
      throw new Error(firstError
        ? `Falha ao buscar no PNCP (${firstError.scope}): ${firstError.message}`
        : 'Falha ao buscar no PNCP.');
    }
    return result;
  },

  async syncInternalUasgs(input: {
    dataInicial?: string;
    dataFinal?: string;
    source?: string;
  } = {}) {
    const results = [];
    for (const unidadeCodigo of DEFAULT_PNCP_UASGS) {
      results.push(await this.sync({
        unidadeCodigos: [unidadeCodigo],
        dataInicial: input.dataInicial,
        dataFinal: input.dataFinal,
        source: input.source ?? 'frontend-ifrn-cache',
      }));
    }

    const errors = results.flatMap((result) => result.errors ?? []);
    const hasPartial = results.some((result) => result.status === 'partial_success');
    return {
      runId: results.at(-1)?.runId ?? '',
      status: errors.length || hasPartial ? 'partial_success' : 'success',
      fetched: results.reduce((sum, result) => sum + result.fetched, 0),
      uniqueRows: results.reduce((sum, result) => sum + result.uniqueRows, 0),
      matchedRows: results.reduce((sum, result) => sum + (result.matchedRows ?? 0), 0),
      upserted: results.reduce((sum, result) => sum + result.upserted, 0),
      errors,
    };
  },

  async enrichExistingItems() {
    const { data, error } = await supabase.functions.invoke('sync-licitacoes-pncp', {
      body: {
        enrichExistingItems: true,
      },
    });

    if (error) throw normalizeLicitacoesPncpSyncError(error);
    return data as {
      status: string;
      totalChecked: number;
      totalEligible: number;
      enrichedCount: number;
      errors?: Array<{ numeroControle: string; message: string }>;
    };
  },

  /**
   * Localiza a licitação de origem de um contrato (UASG da compra + "00007/2016").
   * Devolve null quando a compra não está sincronizada do PNCP.
   */
  async findLicitacaoDeOrigem(uasgCompra: string | null | undefined, licitacaoNumero: string | null | undefined) {
    const uasg = normalizeUasgCodigo(uasgCompra ?? undefined);
    const match = String(licitacaoNumero ?? '').trim().match(/^0*(\d+)\/(\d{4})$/);
    if (!uasg || !match) return null;
    const { data, error } = await supabase
      .from('licitacoes_pncp')
      .select('numero_controle_pncp, numero_compra, ano_compra, srp, modalidade_nome')
      .eq('uasg_codigo', uasg)
      .eq('ano_compra', Number(match[2]))
      .in('numero_compra', [match[1], match[1].padStart(5, '0')])
      .ilike('modalidade_nome', 'Preg%')
      .limit(1);
    if (error) throw error;
    const row = data?.[0] as { numero_controle_pncp: string; srp: boolean | null; modalidade_nome: string | null } | undefined;
    return row ? { numeroControlePncp: row.numero_controle_pncp, srp: Boolean(row.srp), modalidadeNome: row.modalidade_nome } : null;
  },

  /**
   * Pregões da UASG com o número informado, para gerar ata e contrato. Primeiro o número exato; sem ele,
   * o equivalente do Compras.gov (90014 para 14), que a tela mostra para a pessoa confirmar.
   */
  async buscarPregoesPorNumero({ uasg, numero, ano }: { uasg: string; numero: string; ano: string }): Promise<LicitacaoPncpRow[]> {
    const { exatas, equivalentes } = variantesNumeroPregao(numero);
    const { data, error } = await supabase
      .from('licitacoes_pncp')
      .select(LICITACOES_SELECT)
      .eq('uasg_codigo', uasg)
      .eq('ano_compra', Number(ano))
      .in('numero_compra', [...exatas, ...equivalentes])
      .ilike('modalidade_nome', 'Preg%')
      .limit(10);
    if (error) throw error;
    const rows = (data ?? []).map((row) => mapLicitacaoPncpRow(row as unknown as DbLicitacaoRow));
    const iguais = rows.filter((row) => exatas.includes(row.numeroCompra ?? ''));
    return iguais.length ? iguais : rows;
  },

  /** Pregões cujo processo é o informado (com barra ou ponto antes do ano). */
  async buscarPregoesDoProcesso(processo: string): Promise<LicitacaoPncpRow[]> {
    const d = processo.replace(/\D/g, '');
    if (d.length !== 17) return [];
    const inicio = `${d.slice(0, 5)}.${d.slice(5, 11)}`;
    const fim = `${d.slice(11, 15)}-${d.slice(15)}`;
    const { data, error } = await supabase
      .from('licitacoes_pncp')
      .select(LICITACOES_SELECT)
      .in('processo', [`${inicio}.${fim}`, `${inicio}/${fim}`, d])
      .ilike('modalidade_nome', 'Preg%')
      .limit(10);
    if (error) throw error;
    return (data ?? []).map((row) => mapLicitacaoPncpRow(row as unknown as DbLicitacaoRow));
  },

  async listPregoes(params: PregoesListParams): Promise<LicitacoesPncpListResult> {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(Math.max(10, params.pageSize ?? 25), 5000);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = supabase.from('licitacoes_pncp').select(PREGOES_LIST_SELECT, { count: 'exact' });
    const unidade = normalizeUasgCodigo(params.unidadeCodigo ?? undefined);
    if (unidade) query = query.eq('uasg_codigo', unidade);
    if (params.srp) query = query.eq('srp', true);

    const now = new Date().toISOString();
    if (params.fase === 'propostas') {
      query = query.or('situacao_compra_id.is.null,situacao_compra_id.eq.1').gt('data_encerramento_proposta', now)
        .or('valor_total_homologado.is.null,valor_total_homologado.eq.0');
    } else if (params.fase === 'julgamento') {
      query = query.or('situacao_compra_id.is.null,situacao_compra_id.eq.1').lte('data_encerramento_proposta', now)
        .or('valor_total_homologado.is.null,valor_total_homologado.eq.0');
    } else if (params.fase === 'homologado') {
      query = query.gt('valor_total_homologado', 0).not('situacao_compra_id', 'in', '(2,3,4)');
    } else if (params.fase === 'cancelado') {
      query = query.in('situacao_compra_id', [2, 3, 4]);
    }

    const search = params.search?.trim();
    if (search) {
      const escaped = escapeIlike(search).replace(/[,()]/g, ' ');
      const filtros = [
        `objeto_compra.ilike.%${escaped}%`,
        `numero_compra.ilike.%${escaped}%`,
        `processo.ilike.%${escaped}%`,
        `numero_controle_pncp.ilike.%${escaped}%`,
      ];
      // Também encontra pelo item: "botijão" acha o pregão cujo objeto fala em "gás".
      const { data: itens } = await supabase
        .from('licitacoes_pncp_itens')
        .select('numero_controle_pncp')
        .ilike('descricao', `%${escapeIlike(search)}%`)
        .limit(300);
      const controles = Array.from(new Set((itens ?? []).map((row) => String((row as { numero_controle_pncp: string }).numero_controle_pncp))));
      if (controles.length) filtros.push(`numero_controle_pncp.in.(${controles.map((c) => `"${c}"`).join(',')})`);
      query = query.or(filtros.join(','));
    }

    const ascending = params.fase === 'propostas';
    const orderColumn = params.fase === 'propostas' || params.fase === 'julgamento' ? 'data_encerramento_proposta' : 'data_publicacao_pncp';
    const { data, error, count } = await query
      .order(orderColumn, { ascending, nullsFirst: false })
      .range(from, to);
    if (error) throw error;
    // Link vindo da IRP (?pncp=): o pregão de outro órgão só existe em irp_pregoes
    // e não pertence a nenhum campus, então vale com qualquer campus selecionado.
    if (!count && search && params.fase === 'todas' && NUMERO_CONTROLE_PNCP.test(search)) {
      const pregao = await getPregaoDeIrp(search);
      if (pregao) return { rows: [pregao], count: 1 };
    }
    return { rows: (data ?? []).map((row) => mapLicitacaoPncpRow(row as unknown as DbLicitacaoRow)), count: count ?? 0 };
  },

  /** Sessões públicas (encerramento das propostas) nos próximos dias. */
  async listAgenda(unidadeCodigo: string | null, dias = 15): Promise<LicitacaoPncpRow[]> {
    const now = new Date();
    const ate = new Date(now.getTime() + dias * 24 * 60 * 60 * 1000);
    let query = supabase
      .from('licitacoes_pncp')
      .select(PREGOES_LIST_SELECT)
      .gte('data_encerramento_proposta', now.toISOString())
      .lte('data_encerramento_proposta', ate.toISOString())
      .or('situacao_compra_id.is.null,situacao_compra_id.in.(1,4)');
    const unidade = normalizeUasgCodigo(unidadeCodigo ?? undefined);
    if (unidade) query = query.eq('uasg_codigo', unidade);
    const { data, error } = await query.order('data_encerramento_proposta', { ascending: true }).limit(50);
    if (error) throw error;
    return (data ?? []).map((row) => mapLicitacaoPncpRow(row as unknown as DbLicitacaoRow));
  },

  async getIndicadores(unidadeCodigo: string | null): Promise<PregoesIndicadores> {
    const { data, error } = await supabase.rpc('licitacoes_pncp_indicadores', { p_unidade: normalizeUasgCodigo(unidadeCodigo ?? undefined) });
    if (error) throw error;
    const record = recordOrEmpty(data);
    const estimado = Number(record.estimadoHomologado12Meses ?? 0);
    const homologado = Number(record.valorHomologado12Meses ?? 0);
    return {
      sessoesProximos15Dias: Number(record.sessoesProximos15Dias ?? 0),
      recebendoPropostas: Number(record.recebendoPropostas ?? 0),
      emJulgamento: Number(record.emJulgamento ?? 0),
      homologados12Meses: Number(record.homologados12Meses ?? 0),
      economia12Meses: estimado - homologado,
      percentualEconomia12Meses: estimado > 0 ? (estimado - homologado) / estimado : null,
    };
  },

  async getSyncStatus(): Promise<PregoesSyncStatus> {
    const [ultima, sucesso] = await Promise.all([
      supabase.from('licitacoes_pncp_sync_runs').select(SYNC_RUNS_SELECT).neq('status', 'running')
        .order('started_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('licitacoes_pncp_sync_runs').select(SYNC_RUNS_SELECT).in('status', ['success', 'partial_success'])
        .order('started_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (ultima.error) throw ultima.error;
    if (sucesso.error) throw sucesso.error;
    return {
      ultimaExecucao: ultima.data ? mapLicitacaoPncpSyncRun(ultima.data as DbSyncRunRow) : null,
      ultimoSucesso: sucesso.data ? mapLicitacaoPncpSyncRun(sucesso.data as DbSyncRunRow) : null,
    };
  },

  /** Empenhos ligados ao pregão (Portal da Transparência), com liquidado/pago do SIAFI quando houver. */
  /** Um pregão pelo número de controle, do IFRN ou de outro órgão. Busca exata: bem mais rápida que a pesquisa da lista. */
  async getPregao(numeroControlePncp: string): Promise<LicitacaoPncpRow | null> {
    const { data, error } = await supabase.from('licitacoes_pncp').select(PREGOES_LIST_SELECT)
      .eq('numero_controle_pncp', numeroControlePncp).limit(1);
    if (error) throw error;
    const [row] = (data ?? []) as unknown as DbLicitacaoRow[];
    return row ? mapLicitacaoPncpRow(row) : getPregaoDeIrp(numeroControlePncp);
  },

  async getExecucao(numeroControlePncp: string): Promise<PregaoExecucao> {
    const { data, error } = await supabase.rpc('licitacao_pncp_execucao', { p_numero_controle: numeroControlePncp });
    if (error) throw error;
    return mapPregaoExecucao(data);
  },

  /** Itens com resultado, atas geradas e contratos firmados a partir do pregão. */
  async getDetalhe(numeroControlePncp: string): Promise<PregaoDetalhe> {
    const [itensRes, resultadosRes, desdobramentosRes] = await Promise.all([
      supabase.from('licitacoes_pncp_itens').select(PREGAO_ITENS_SELECT).eq('numero_controle_pncp', numeroControlePncp).order('numero_item'),
      supabase.from('licitacoes_pncp_resultados').select(PREGAO_RESULTADOS_SELECT).eq('numero_controle_pncp', numeroControlePncp).order('numero_item').order('sequencial_resultado'),
      supabase.rpc('licitacao_pncp_desdobramentos', { p_numero_controle: numeroControlePncp }),
    ]);
    if (itensRes.error) throw itensRes.error;
    if (resultadosRes.error) throw resultadosRes.error;
    if (desdobramentosRes.error) throw desdobramentosRes.error;
    const desdobramentos = recordOrEmpty(desdobramentosRes.data);
    let itens = mergePregaoItens(
      (itensRes.data ?? []) as unknown as DbLicitacaoRow[],
      (resultadosRes.data ?? []) as unknown as DbLicitacaoRow[],
    );
    if (itens.length === 0) {
      const { data, error } = await supabase.from('irp_pregoes').select('itens').eq('numero_controle_pncp', numeroControlePncp).limit(1);
      if (error) throw error;
      const [row] = (data ?? []) as unknown as Array<{ itens: IrpPregaoItem[] | null }>;
      itens = mapIrpPregaoItens(row?.itens ?? []);
    }
    return {
      itens,
      atas: (Array.isArray(desdobramentos.atas) ? desdobramentos.atas : []).map((ata) => mapPregaoAta(recordOrEmpty(ata))),
      contratos: (Array.isArray(desdobramentos.contratos) ? desdobramentos.contratos : []).map((c) => mapPregaoContrato(recordOrEmpty(c))),
    };
  },
};
