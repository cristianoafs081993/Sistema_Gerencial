import { DEFAULT_PNCP_UASGS } from '@/lib/licitacoesPncp';
import { supabase } from '@/lib/supabase';
import { getNumeroDaCompra, type IrpPregao, type IrpPregaoItem } from '@/lib/irpPregao';
import {
  buildIrpKey,
  type IrpDetalhe,
  type IrpItem,
  type IrpLocalEntregaItem,
  type IrpLocalEntregaManifestacao,
  type IrpManifestacao,
  type IrpManifestacaoSituacao,
  type IrpPageResult,
  type IrpParticipacaoResumo,
  type IrpResumo,
  type IrpSituacao,
  type IrpStatusEvento,
  type IrpTipoItem,
} from '@/lib/irpsCompras';

export type IrpIdentity = {
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
};

export type IrpsListParams = {
  escopoIfrn?: boolean;
  somenteNoPrazo?: boolean;
  uasgGerenciadora?: string;
  uf?: string;
  anoIrp?: number;
  sequencialIrp?: number;
  situacao?: IrpSituacao;
  tipoContratacao?: string;
  contratacao?: string;
  dataInicioRecebimentoDe?: string;
  dataInicioRecebimentoAte?: string;
  dataConclusaoEstimadaDe?: string;
  dataConclusaoEstimadaAte?: string;
  pagina?: number;
  tamanhoPagina?: number;
};

export type IrpsListResponse = IrpPageResult<IrpResumo> & {
  warnings?: string[];
};

export type IrpItensParams = IrpIdentity & {
  numeroItem?: number;
  codigoItem?: string;
  tipoItem?: IrpTipoItem;
  possuiBeneficio?: boolean;
  pagina?: number;
  tamanhoPagina?: number;
};

export type IrpLocaisItemParams = IrpIdentity & {
  numeroItem?: number;
  uasgEntrega?: string;
  uf?: string;
  municipio?: string;
  pagina?: number;
  tamanhoPagina?: number;
};

export type IrpManifestacoesParams = IrpIdentity & {
  idManifestacao?: number;
  numeroItem?: number;
  uasgParticipante?: string;
  situacao?: IrpManifestacaoSituacao;
  pagina?: number;
  tamanhoPagina?: number;
};

export type IrpLocaisManifestacaoParams = {
  idManifestacao: number;
  uasgEntrega?: string;
  uf?: string;
  municipio?: string;
  pagina?: number;
  tamanhoPagina?: number;
};

export type IrpParticipacoesParams = {
  uasgParticipante: string;
  anoIrp?: number;
  situacao?: IrpSituacao;
};

const PREGAO_COLUNAS = 'uasg_gerenciadora, ano_irp, sequencial_irp, id_compra, ligacao, processo_irp, publicado, modalidade, numero_controle_pncp, processo, objeto, situacao_compra, valor_estimado, valor_homologado, data_publicacao, data_abertura_propostas, data_encerramento_propostas, total_itens, itens_homologados, itens_desertos, itens_fracassados, itens_cancelados, verificado_em';

type IrpPregaoRow = {
  uasg_gerenciadora: string;
  ano_irp: number;
  sequencial_irp: number;
  id_compra: string | null;
  ligacao: IrpPregao['ligacao'];
  processo_irp: string | null;
  publicado: boolean;
  modalidade: string | null;
  numero_controle_pncp: string | null;
  processo: string | null;
  objeto: string | null;
  situacao_compra: string | null;
  valor_estimado: number | string | null;
  valor_homologado: number | string | null;
  data_publicacao: string | null;
  data_abertura_propostas: string | null;
  data_encerramento_propostas: string | null;
  total_itens: number;
  itens_homologados: number;
  itens_desertos: number;
  itens_fracassados: number;
  itens_cancelados: number;
  verificado_em: string | null;
};

function mapPregaoRow(row: IrpPregaoRow): IrpPregao {
  return {
    irpKey: buildIrpKey(row.uasg_gerenciadora, row.ano_irp, row.sequencial_irp),
    numero: getNumeroDaCompra(row.id_compra),
    ligacao: row.ligacao,
    processoIrp: row.processo_irp,
    publicado: row.publicado,
    modalidade: row.modalidade,
    numeroControlePncp: row.numero_controle_pncp,
    processo: row.processo,
    objeto: row.objeto,
    situacaoCompra: row.situacao_compra,
    valorEstimado: row.valor_estimado === null ? null : Number(row.valor_estimado),
    valorHomologado: row.valor_homologado === null ? null : Number(row.valor_homologado),
    dataPublicacao: row.data_publicacao,
    dataAberturaPropostas: row.data_abertura_propostas,
    dataEncerramentoPropostas: row.data_encerramento_propostas,
    totalItens: row.total_itens,
    itensHomologados: row.itens_homologados,
    itensDesertos: row.itens_desertos,
    itensFracassados: row.itens_fracassados,
    itensCancelados: row.itens_cancelados,
    verificadoEm: row.verificado_em,
  };
}

type IrpParticipacaoRow = {
  uasg_gerenciadora: string;
  ano_irp: number;
  sequencial_irp: number;
  numero_irp: string | null;
  nome_uasg_gerenciadora: string | null;
  contratacao: string | null;
  tipo_contratacao: string | null;
  titulo: string | null;
  valor_estimado: number | string | null;
  data_abertura: string | null;
  data_conclusao_estimada: string | null;
  data_fim_validade_ata: string | null;
  situacao: string | null;
  total_manifestacoes: number;
  itens_manifestados: number;
  aceitas: number;
  em_analise: number;
  recusadas: number;
  quantidade_total: number | string;
  ultima_avaliacao: string | null;
  ultimo_registro: string | null;
};

function mapParticipacaoRow(row: IrpParticipacaoRow): IrpParticipacaoResumo {
  return {
    irp: {
      key: buildIrpKey(row.uasg_gerenciadora, row.ano_irp, row.sequencial_irp),
      uasgGerenciadora: row.uasg_gerenciadora,
      nomeUasgGerenciadora: row.nome_uasg_gerenciadora,
      anoIrp: row.ano_irp,
      sequencialIrp: row.sequencial_irp,
      numeroIrp: row.numero_irp ?? `${row.sequencial_irp}/${row.ano_irp}`,
      quantidadeArtefatosDigitais: 0,
      artefatosDigitais: [],
      contratacao: row.contratacao,
      tipoContratacao: row.tipo_contratacao,
      titulo: row.titulo,
      valorEstimado: row.valor_estimado === null ? null : Number(row.valor_estimado),
      dataAbertura: row.data_abertura,
      dataConclusaoEstimada: row.data_conclusao_estimada,
      dataFimValidadeAta: row.data_fim_validade_ata,
      situacao: row.situacao,
    },
    origem: DEFAULT_PNCP_UASGS.includes(row.uasg_gerenciadora) ? 'ifrn' : 'externa',
    totalManifestacoes: row.total_manifestacoes,
    itensManifestados: row.itens_manifestados,
    aceitas: row.aceitas,
    emAnalise: row.em_analise,
    recusadas: row.recusadas,
    quantidadeTotal: Number(row.quantidade_total),
    ultimaAvaliacao: row.ultima_avaliacao,
    ultimoRegistro: row.ultimo_registro,
  };
}

export type IrpParticipacoesResponse = {
  resultado: IrpParticipacaoResumo[];
  totalVerificadas: number;
  warnings?: string[];
};

type IrpStatusEventoRow = {
  id: string;
  campus_uasg: string;
  uasg_gerenciadora: string;
  ano_irp: number;
  sequencial_irp: number;
  numero_irp: string;
  nome_uasg_gerenciadora: string | null;
  titulo: string | null;
  situacao_anterior: string | null;
  situacao_nova: string;
  detected_at: string;
};

function mapStatusEventoRow(row: IrpStatusEventoRow): IrpStatusEvento {
  return {
    id: row.id,
    key: buildIrpKey(row.uasg_gerenciadora, row.ano_irp, row.sequencial_irp),
    campusUasg: row.campus_uasg,
    uasgGerenciadora: row.uasg_gerenciadora,
    anoIrp: row.ano_irp,
    sequencialIrp: row.sequencial_irp,
    numeroIrp: row.numero_irp,
    nomeUasgGerenciadora: row.nome_uasg_gerenciadora,
    titulo: row.titulo,
    situacaoAnterior: row.situacao_anterior,
    situacaoNova: row.situacao_nova,
    detectedAt: row.detected_at,
  };
}

async function invokeIrpProxy<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('consultar-irps-compras', { body });
  if (error) throw error;
  if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
    throw new Error((data as { error: string }).error);
  }
  return data as T;
}

export const irpsComprasService = {
  async list(params: IrpsListParams = {}): Promise<IrpsListResponse> {
    return invokeIrpProxy<IrpsListResponse>({
      action: 'listar',
      escopoIfrn: params.escopoIfrn === true,
      somenteNoPrazo: params.somenteNoPrazo === true,
      uasgGerenciadora: params.uasgGerenciadora?.trim() || undefined,
      uf: params.uf?.trim().toUpperCase() || undefined,
      anoIrp: params.anoIrp,
      sequencialIrp: params.sequencialIrp,
      situacao: params.situacao,
      tipoContratacao: params.tipoContratacao?.trim() || undefined,
      contratacao: params.contratacao?.trim() || undefined,
      dataInicioRecebimentoDe: params.dataInicioRecebimentoDe || undefined,
      dataInicioRecebimentoAte: params.dataInicioRecebimentoAte || undefined,
      dataConclusaoEstimadaDe: params.dataConclusaoEstimadaDe || undefined,
      dataConclusaoEstimadaAte: params.dataConclusaoEstimadaAte || undefined,
      pagina: params.pagina ?? 1,
      tamanhoPagina: params.tamanhoPagina ?? 25,
    });
  },

  async getDetalhe(identity: IrpIdentity): Promise<IrpDetalhe | null> {
    const data = await invokeIrpProxy<{ detalhe: IrpDetalhe | null }>({
      action: 'detalhe',
      uasgGerenciadora: identity.uasgGerenciadora,
      anoIrp: identity.anoIrp,
      sequencialIrp: identity.sequencialIrp,
    });
    return data?.detalhe ?? null;
  },

  async listItens(params: IrpItensParams): Promise<IrpPageResult<IrpItem>> {
    return invokeIrpProxy<IrpPageResult<IrpItem>>({
      action: 'itens',
      uasgGerenciadora: params.uasgGerenciadora,
      anoIrp: params.anoIrp,
      sequencialIrp: params.sequencialIrp,
      numeroItem: params.numeroItem,
      codigoItem: params.codigoItem?.trim() || undefined,
      tipoItem: params.tipoItem,
      possuiBeneficio: params.possuiBeneficio,
      pagina: params.pagina ?? 1,
      tamanhoPagina: params.tamanhoPagina ?? 100,
    });
  },

  async listLocaisEntregaItem(params: IrpLocaisItemParams): Promise<IrpPageResult<IrpLocalEntregaItem>> {
    return invokeIrpProxy<IrpPageResult<IrpLocalEntregaItem>>({
      action: 'locais-item',
      uasgGerenciadora: params.uasgGerenciadora,
      anoIrp: params.anoIrp,
      sequencialIrp: params.sequencialIrp,
      numeroItem: params.numeroItem,
      uasgEntrega: params.uasgEntrega?.trim() || undefined,
      uf: params.uf?.trim() || undefined,
      municipio: params.municipio?.trim() || undefined,
      pagina: params.pagina ?? 1,
      tamanhoPagina: params.tamanhoPagina ?? 100,
    });
  },

  async listManifestacoes(params: IrpManifestacoesParams): Promise<IrpPageResult<IrpManifestacao>> {
    return invokeIrpProxy<IrpPageResult<IrpManifestacao>>({
      action: 'manifestacoes',
      uasgGerenciadora: params.uasgGerenciadora,
      anoIrp: params.anoIrp,
      sequencialIrp: params.sequencialIrp,
      idManifestacao: params.idManifestacao,
      numeroItem: params.numeroItem,
      uasgParticipante: params.uasgParticipante?.trim() || undefined,
      situacao: params.situacao,
      pagina: params.pagina ?? 1,
      tamanhoPagina: params.tamanhoPagina ?? 100,
    });
  },

  async listLocaisEntregaManifestacao(params: IrpLocaisManifestacaoParams): Promise<IrpPageResult<IrpLocalEntregaManifestacao>> {
    return invokeIrpProxy<IrpPageResult<IrpLocalEntregaManifestacao>>({
      action: 'locais-manifestacao',
      idManifestacao: params.idManifestacao,
      uasgEntrega: params.uasgEntrega?.trim() || undefined,
      uf: params.uf?.trim() || undefined,
      municipio: params.municipio?.trim() || undefined,
      pagina: params.pagina ?? 1,
      tamanhoPagina: params.tamanhoPagina ?? 100,
    });
  },

  async listParticipacoes(params: IrpParticipacoesParams): Promise<IrpParticipacoesResponse> {
    return invokeIrpProxy<IrpParticipacoesResponse>({
      action: 'participacoes',
      uasgParticipante: params.uasgParticipante,
      anoIrp: params.anoIrp,
      situacao: params.situacao,
    });
  },

  /** Participacoes em IRPs de qualquer orgao, gravadas pela varredura diaria (`sync-irp-participacoes`). */
  async listParticipacoesGravadas(
    params: Pick<IrpParticipacoesParams, 'uasgParticipante' | 'anoIrp' | 'situacao'>,
  ): Promise<IrpParticipacaoResumo[]> {
    let participacoes = supabase
      .from('irp_participacoes_ifrn')
      .select('uasg_gerenciadora, ano_irp, sequencial_irp, numero_irp, nome_uasg_gerenciadora, contratacao, tipo_contratacao, titulo, valor_estimado, data_abertura, data_conclusao_estimada, data_fim_validade_ata, situacao, total_manifestacoes, itens_manifestados, aceitas, em_analise, recusadas, quantidade_total, ultima_avaliacao, ultimo_registro')
      .eq('uasg_participante', params.uasgParticipante);
    if (params.anoIrp) participacoes = participacoes.eq('ano_irp', params.anoIrp);
    if (params.situacao) participacoes = participacoes.eq('situacao', params.situacao);

    const { data, error } = await participacoes;
    if (error) throw error;
    return ((data ?? []) as IrpParticipacaoRow[]).map(mapParticipacaoRow);
  },

  /** Pregoes das IRPs finalizadas geridas por estas UASGs (so os ja consultados pela rotina). */
  async listPregoes(uasgsGerenciadoras: string[], anoIrp?: number): Promise<IrpPregao[]> {
    if (uasgsGerenciadoras.length === 0) return [];
    let query = supabase
      .from('irp_pregoes')
      .select(PREGAO_COLUNAS)
      .in('uasg_gerenciadora', uasgsGerenciadoras)
      .not('verificado_em', 'is', null);
    if (anoIrp) query = query.eq('ano_irp', anoIrp);
    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as unknown as IrpPregaoRow[]).map(mapPregaoRow);
  },

  async getPregao(identity: IrpIdentity): Promise<{ pregao: IrpPregao; itens: IrpPregaoItem[] }> {
    const { data, error } = await supabase
      .from('irp_pregoes')
      .select(`${PREGAO_COLUNAS}, itens`)
      .eq('uasg_gerenciadora', identity.uasgGerenciadora)
      .eq('ano_irp', identity.anoIrp)
      .eq('sequencial_irp', identity.sequencialIrp)
      .single();
    if (error) throw error;
    const row = data as unknown as IrpPregaoRow & { itens: IrpPregaoItem[] | null };
    return { pregao: mapPregaoRow(row), itens: row.itens ?? [] };
  },

  async listStatusEventos(campusUasg: string, limit = 20): Promise<IrpStatusEvento[]> {
    const { data, error } = await supabase
      .from('irp_status_eventos')
      .select('id, campus_uasg, uasg_gerenciadora, ano_irp, sequencial_irp, numero_irp, nome_uasg_gerenciadora, titulo, situacao_anterior, situacao_nova, detected_at')
      .eq('campus_uasg', campusUasg)
      .order('detected_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as IrpStatusEventoRow[]).map(mapStatusEventoRow);
  },
};
