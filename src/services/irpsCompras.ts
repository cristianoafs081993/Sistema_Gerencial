import { supabase } from '@/lib/supabase';
import {
  buildIrpKey,
  type IrpAcompanhamento,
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
  type IrpTipoItem,
} from '@/lib/irpsCompras';

export type IrpIdentity = {
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
};

export type IrpsListParams = {
  escopoIfrn?: boolean;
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
  acompanhadas?: IrpAcompanhamento[];
};

export type IrpParticipacoesResponse = {
  resultado: IrpParticipacaoResumo[];
  totalVerificadas: number;
  warnings?: string[];
};

export type SeguirIrpInput = {
  campusUasg: string;
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
  numeroIrp?: string | null;
  nomeUasgGerenciadora?: string | null;
  titulo?: string | null;
  observacao?: string | null;
  orgId?: string | null;
};

type IrpAcompanhamentoRow = {
  id: string;
  campus_uasg: string;
  uasg_gerenciadora: string;
  ano_irp: number;
  sequencial_irp: number;
  numero_irp: string | null;
  nome_uasg_gerenciadora: string | null;
  titulo: string | null;
  observacao: string | null;
  created_at: string;
};

function mapAcompanhamentoRow(row: IrpAcompanhamentoRow): IrpAcompanhamento {
  return {
    id: row.id,
    key: buildIrpKey(row.uasg_gerenciadora, row.ano_irp, row.sequencial_irp),
    campusUasg: row.campus_uasg,
    uasgGerenciadora: row.uasg_gerenciadora,
    anoIrp: row.ano_irp,
    sequencialIrp: row.sequencial_irp,
    numeroIrp: row.numero_irp ?? `${row.sequencial_irp}/${row.ano_irp}`,
    nomeUasgGerenciadora: row.nome_uasg_gerenciadora,
    titulo: row.titulo,
    observacao: row.observacao,
    createdAt: row.created_at,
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
      acompanhadas: (params.acompanhadas ?? []).map((item) => ({
        uasgGerenciadora: item.uasgGerenciadora,
        anoIrp: item.anoIrp,
        sequencialIrp: item.sequencialIrp,
        numeroIrp: item.numeroIrp,
        nomeUasgGerenciadora: item.nomeUasgGerenciadora,
        titulo: item.titulo,
      })),
    });
  },

  async listAcompanhamentos(campusUasg: string): Promise<IrpAcompanhamento[]> {
    const { data, error } = await supabase
      .from('irp_acompanhamentos')
      .select('id, campus_uasg, uasg_gerenciadora, ano_irp, sequencial_irp, numero_irp, nome_uasg_gerenciadora, titulo, observacao, created_at')
      .eq('campus_uasg', campusUasg)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as IrpAcompanhamentoRow[]).map(mapAcompanhamentoRow);
  },

  async seguirIrp(input: SeguirIrpInput): Promise<IrpAcompanhamento> {
    const payload: Record<string, unknown> = {
      campus_uasg: input.campusUasg,
      uasg_gerenciadora: input.uasgGerenciadora,
      ano_irp: input.anoIrp,
      sequencial_irp: input.sequencialIrp,
      numero_irp: input.numeroIrp ?? `${input.sequencialIrp}/${input.anoIrp}`,
      nome_uasg_gerenciadora: input.nomeUasgGerenciadora ?? null,
      titulo: input.titulo ?? null,
      observacao: input.observacao ?? null,
    };
    if (input.orgId) payload.org_id = input.orgId;

    const { data, error } = await supabase
      .from('irp_acompanhamentos')
      .upsert(payload, { onConflict: 'org_id,campus_uasg,uasg_gerenciadora,ano_irp,sequencial_irp' })
      .select('id, campus_uasg, uasg_gerenciadora, ano_irp, sequencial_irp, numero_irp, nome_uasg_gerenciadora, titulo, observacao, created_at')
      .single();
    if (error) throw error;
    return mapAcompanhamentoRow(data as IrpAcompanhamentoRow);
  },

  async deixarDeSeguirIrp(input: {
    campusUasg: string;
    uasgGerenciadora: string;
    anoIrp: number;
    sequencialIrp: number;
  }): Promise<void> {
    const { error } = await supabase
      .from('irp_acompanhamentos')
      .delete()
      .eq('campus_uasg', input.campusUasg)
      .eq('uasg_gerenciadora', input.uasgGerenciadora)
      .eq('ano_irp', input.anoIrp)
      .eq('sequencial_irp', input.sequencialIrp);
    if (error) throw error;
  },
};
