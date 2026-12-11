import { supabase } from '@/lib/supabase';
import { contratosApiService, type ContratoApiRow } from '@/services/contratosApi';
import { convertSpreadsheetToPdfBytes } from '@/lib/spreadsheetToPdf';
import {
  buildSuapQueueDocumentIds,
  defaultPrazoEntrega,
  deriveCompetenciaStatus,
  formatCompetenciaLabel,
  formatSuapProcessNumber,
  generateSecurePortalToken,
  isSpreadsheetFile,
  normalizeCnpjDigits,
  normalizeSuapAccessIdentifier,
  normalizeSuapProcessKey,
  resolveSuapAssunto,
  sha256Hex,
  shouldAttachDocumentToSuap,
  type ImrChecklistModelo,
  type ImrCompetencia,
  type ImrCompetenciaDocumento,
  type ImrCompetenciaStatus,
  type ImrContrato,
  type ImrDocumentoEvento,
  type ImrFormatoAceito,
  type ImrItemPadraoInput,
  type ImrPlanilhaAcaoSuap,
  type ImrReviewStatus,
  type ImrSuapUploadBatch,
} from '@/lib/imrDocumentacao';

const IMR_BUCKET = 'imr-fornecedor-docs';

export interface SaveImrContratoInput {
  id?: string;
  campus_uasg?: string;
  contrato_api_id?: string | null;
  contrato_numero: string;
  objeto?: string;
  fornecedor_nome: string;
  fornecedor_cnpj?: string;
  fornecedor_cpfs_autorizados?: string[];
  preposto_nome?: string;
  preposto_email?: string;
  dia_vencimento_mensal?: number;
  suap_processo_padrao?: string;
  suap_processo_id_padrao?: string;
  ativo?: boolean;
}

export interface SuapProcessCandidate {
  id: string;
  suap_id: string;
  num_processo: string | null;
  assunto: string | null;
  beneficiario: string | null;
  contrato: string | null;
}

export interface ContratoApiPrepostoInfo {
  contrato: ContratoApiRow;
  prepostoNome: string;
  prepostoEmail: string;
}

export function buildPortalFornecedorUrl(rawToken: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.siages.com.br';
  return `${origin}/portal-fornecedor/imr/${encodeURIComponent(rawToken)}`;
}

async function getCurrentActorInfo() {
  const { data } = await supabase.auth.getUser();
  return {
    userId: data.user?.id || null,
    email: data.user?.email || null,
  };
}

async function recalculateCompetenciaStatus(competenciaId: string, currentStatus: ImrCompetenciaStatus) {
  const { data: docs, error } = await supabase
    .from('imr_competencia_documentos')
    .select('*')
    .eq('competencia_id', competenciaId)
    .order('sort_order', { ascending: true });

  if (error) throw error;
  const typedDocs = (docs || []) as ImrCompetenciaDocumento[];
  const nextStatus = deriveCompetenciaStatus(typedDocs, currentStatus);
  if (nextStatus !== currentStatus) {
    const { error: updateErr } = await supabase
      .from('imr_competencias')
      .update({ status: nextStatus })
      .eq('id', competenciaId);
    if (updateErr) throw updateErr;
  }
  return { docs: typedDocs, status: nextStatus };
}

export const imrDocumentacaoService = {
  async listContratosConfig(campusUasg?: string): Promise<ImrContrato[]> {
    let query = supabase
      .from('imr_contratos')
      .select(`
        *,
        itens:imr_contrato_itens_padrao (*)
      `)
      .order('contrato_numero', { ascending: true });

    if (campusUasg) {
      query = query.eq('campus_uasg', campusUasg);
    }

    const { data, error } = await query;
    if (error) throw error;

    return ((data || []) as ImrContrato[]).map((row) => ({
      ...row,
      itens: (row.itens || []).slice().sort((a, b) => a.sort_order - b.sort_order),
    }));
  },

  async listContratosApiParaConfig(campusUasg?: string): Promise<ContratoApiPrepostoInfo[]> {
    const contratos = await contratosApiService.getContratosApi(true, campusUasg);
    if (contratos.length === 0) return [];

    const ids = contratos.map((c) => c.id);
    const { data: prepostosRows } = await supabase
      .from('contratos_api_recursos')
      .select('contrato_api_id, titulo, descricao, raw_data')
      .in('contrato_api_id', ids)
      .eq('tipo_recurso', 'prepostos');

    const prepostoByContrato = new Map<string, { nome: string; email: string }>();
    for (const row of prepostosRows || []) {
      if (prepostoByContrato.has(row.contrato_api_id)) continue;
      const raw = (row.raw_data || {}) as Record<string, unknown>;
      const nome = String(raw.nome || row.titulo || '').trim();
      const email = String(raw.email || '').trim().toLowerCase();
      if (nome || email) {
        prepostoByContrato.set(row.contrato_api_id, { nome, email });
      }
    }

    return contratos.map((contrato) => {
      const preposto = prepostoByContrato.get(contrato.id);
      return {
        contrato,
        prepostoNome: preposto?.nome || '',
        prepostoEmail: preposto?.email || '',
      };
    });
  },

  async saveContratoConfig(input: SaveImrContratoInput, items: ImrItemPadraoInput[]): Promise<ImrContrato> {
    const payload = {
      ...(input.campus_uasg ? { campus_uasg: input.campus_uasg } : {}),
      contrato_api_id: input.contrato_api_id || null,
      contrato_numero: input.contrato_numero.trim(),
      objeto: String(input.objeto || '').trim(),
      fornecedor_nome: input.fornecedor_nome.trim(),
      fornecedor_cnpj: normalizeCnpjDigits(input.fornecedor_cnpj),
      fornecedor_cpfs_autorizados: Array.from(
        new Set(
          (input.fornecedor_cpfs_autorizados || [])
            .map((entry) => normalizeSuapAccessIdentifier(entry))
            .filter((entry) => entry.length >= 4 && entry.length <= 20),
        ),
      ),
      preposto_nome: String(input.preposto_nome || '').trim(),
      preposto_email: String(input.preposto_email || '').trim().toLowerCase(),
      dia_vencimento_mensal: Math.min(28, Math.max(1, Math.trunc(input.dia_vencimento_mensal || 5))),
      suap_processo_padrao: String(input.suap_processo_padrao || '').trim(),
      suap_processo_id_padrao: String(input.suap_processo_id_padrao || '').replace(/\D/g, ''),
      ativo: input.ativo ?? true,
    };

    let contratoId = input.id;
    if (contratoId) {
      const { data, error } = await supabase
        .from('imr_contratos')
        .update(payload)
        .eq('id', contratoId)
        .select('*')
        .single();
      if (error) throw error;
      contratoId = data.id;
    } else {
      const { data, error } = await supabase
        .from('imr_contratos')
        .insert(payload)
        .select('*')
        .single();
      if (error) throw error;
      contratoId = data.id;
    }

    const { data: existingItems, error: existingErr } = await supabase
      .from('imr_contrato_itens_padrao')
      .select('id')
      .eq('imr_contrato_id', contratoId);
    if (existingErr) throw existingErr;

    const keptIds = new Set(items.map((item) => item.id).filter((id): id is string => Boolean(id)));
    const removedIds = (existingItems || [])
      .map((row) => row.id as string)
      .filter((id) => !keptIds.has(id));

    if (removedIds.length > 0) {
      const { error: delErr } = await supabase
        .from('imr_contrato_itens_padrao')
        .delete()
        .in('id', removedIds);
      if (delErr) throw delErr;
    }

    const toUpdate = items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => Boolean(item.id));
    const toInsert = items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !item.id);

    for (const { item, idx } of toUpdate) {
      const { error: updErr } = await supabase
        .from('imr_contrato_itens_padrao')
        .update({
          sort_order: idx + 1,
          titulo: item.titulo.trim(),
          instrucoes: String(item.instrucoes || '').trim(),
          // Toda linha aceita PDF ou planilha; planilha sempre vira PDF no SUAP.
          formatos_aceitos: 'ambos',
          obrigatorio: true,
          anexar_no_suap: item.anexar_no_suap,
          planilha_acao_suap: 'converter_pdf',
          suap_tipo_conferencia: item.suap_tipo_conferencia.trim() || 'Cópia Simples',
          suap_tipo_documento: item.suap_tipo_documento.trim() || 'Documentação Complementar',
          suap_assunto_template: item.suap_assunto_template.trim() || '{documento} - {competencia}',
          ativo: item.ativo,
        })
        .eq('id', item.id!);
      if (updErr) throw updErr;
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase
        .from('imr_contrato_itens_padrao')
        .insert(
          toInsert.map(({ item, idx }) => ({
            imr_contrato_id: contratoId,
            sort_order: idx + 1,
            titulo: item.titulo.trim(),
            instrucoes: String(item.instrucoes || '').trim(),
            formatos_aceitos: 'ambos',
            obrigatorio: true,
            anexar_no_suap: item.anexar_no_suap,
            planilha_acao_suap: 'converter_pdf',
            suap_tipo_conferencia: item.suap_tipo_conferencia.trim() || 'Cópia Simples',
            suap_tipo_documento: item.suap_tipo_documento.trim() || 'Documentação Complementar',
            suap_assunto_template: item.suap_assunto_template.trim() || '{documento} - {competencia}',
            ativo: item.ativo,
          })),
        );
      if (insErr) throw insErr;
    }

    const { data: full, error: reloadErr } = await supabase
      .from('imr_contratos')
      .select('*, itens:imr_contrato_itens_padrao(*)')
      .eq('id', contratoId)
      .single();
    if (reloadErr) throw reloadErr;

    return {
      ...(full as ImrContrato),
      itens: ((full as ImrContrato).itens || []).slice().sort((a, b) => a.sort_order - b.sort_order),
    };
  },

  async deleteContratoConfig(id: string): Promise<void> {
    const { error } = await supabase.from('imr_contratos').delete().eq('id', id);
    if (error) throw error;
  },

  /** Configuração IMR e medições mais recentes de um contrato (aba Documentos do detalhe do contrato). */
  async getDocumentacaoDoContrato(
    contratoApiId: string,
    params: { campusUasg?: string; limit?: number } = {},
  ): Promise<{ contrato: ImrContrato | null; competencias: ImrCompetencia[] }> {
    let contratoQuery = supabase
      .from('imr_contratos')
      .select('*')
      .eq('contrato_api_id', contratoApiId);
    if (params.campusUasg) contratoQuery = contratoQuery.eq('campus_uasg', params.campusUasg);
    const { data: contratoRows, error: contratoError } = await contratoQuery
      .order('created_at', { ascending: true })
      .limit(1);
    if (contratoError) throw contratoError;
    const contratoRow = (contratoRows || [])[0] as ImrContrato | undefined;
    if (!contratoRow) return { contrato: null, competencias: [] };

    const { data, error } = await supabase
      .from('imr_competencias')
      .select(`
        *,
        documentos:imr_competencia_documentos (*)
      `)
      .eq('imr_contrato_id', contratoRow.id)
      .order('ano', { ascending: false })
      .order('mes', { ascending: false })
      .limit(params.limit ?? 12);
    if (error) throw error;

    return {
      contrato: contratoRow,
      competencias: ((data || []) as ImrCompetencia[]).map((comp) => ({
        ...comp,
        documentos: (comp.documentos || []).slice().sort((a, b) => a.sort_order - b.sort_order),
      })),
    };
  },

  async listChecklistModelos(campusUasg?: string): Promise<ImrChecklistModelo[]> {
    let query = supabase
      .from('imr_checklist_modelos')
      .select(`
        *,
        itens:imr_checklist_modelo_itens (*)
      `)
      .order('nome', { ascending: true });
    if (campusUasg) query = query.eq('campus_uasg', campusUasg);
    const { data, error } = await query;
    if (error) throw error;
    return ((data || []) as ImrChecklistModelo[]).map((row) => ({
      ...row,
      itens: (row.itens || []).slice().sort((a, b) => a.sort_order - b.sort_order),
    }));
  },

  /** Cria ou atualiza um modelo e substitui todos os seus itens. Marcar como padrão desmarca os outros do campus. */
  async saveChecklistModelo(
    input: { id?: string; nome: string; padrao: boolean; campus_uasg?: string },
    items: ImrItemPadraoInput[],
  ): Promise<ImrChecklistModelo> {
    const nome = input.nome.trim();
    if (!nome) throw new Error('Informe o nome do modelo.');
    const validItems = items.filter((item) => item.titulo.trim().length > 0);
    if (validItems.length === 0) throw new Error('Adicione pelo menos um documento ao modelo.');

    if (input.padrao) {
      let unset = supabase.from('imr_checklist_modelos').update({ padrao: false }).eq('padrao', true);
      if (input.campus_uasg) unset = unset.eq('campus_uasg', input.campus_uasg);
      if (input.id) unset = unset.neq('id', input.id);
      const { error: unsetErr } = await unset;
      if (unsetErr) throw unsetErr;
    }

    const payload = {
      ...(input.campus_uasg ? { campus_uasg: input.campus_uasg } : {}),
      nome,
      padrao: input.padrao,
    };
    let modeloId = input.id;
    if (modeloId) {
      const { error } = await supabase.from('imr_checklist_modelos').update(payload).eq('id', modeloId);
      if (error) throw error;
      const { error: delErr } = await supabase.from('imr_checklist_modelo_itens').delete().eq('modelo_id', modeloId);
      if (delErr) throw delErr;
    } else {
      const { data, error } = await supabase.from('imr_checklist_modelos').insert(payload).select('id').single();
      if (error) throw error;
      modeloId = data.id as string;
    }

    const { error: insErr } = await supabase.from('imr_checklist_modelo_itens').insert(
      validItems.map((item, idx) => ({
        modelo_id: modeloId,
        sort_order: idx + 1,
        titulo: item.titulo.trim(),
        anexar_no_suap: item.anexar_no_suap,
        suap_tipo_conferencia: item.suap_tipo_conferencia.trim() || 'Cópia Simples',
        suap_tipo_documento: item.suap_tipo_documento.trim() || 'Documentação Complementar',
        suap_assunto_template: item.suap_assunto_template.trim() || '{documento} - {competencia}',
      })),
    );
    if (insErr) throw insErr;

    const { data: full, error: reloadErr } = await supabase
      .from('imr_checklist_modelos')
      .select('*, itens:imr_checklist_modelo_itens(*)')
      .eq('id', modeloId)
      .single();
    if (reloadErr) throw reloadErr;
    const modelo = full as ImrChecklistModelo;
    return { ...modelo, itens: (modelo.itens || []).slice().sort((a, b) => a.sort_order - b.sort_order) };
  },

  async deleteChecklistModelo(id: string): Promise<void> {
    const { error } = await supabase.from('imr_checklist_modelos').delete().eq('id', id);
    if (error) throw error;
  },

  /** Tela do contrato no módulo IMR: configuração (com checklist) e todas as medições do contrato. */
  async getContratoImrDetalhe(
    imrContratoId: string,
  ): Promise<{ contrato: ImrContrato | null; competencias: ImrCompetencia[] }> {
    const { data: contratoRow, error: contratoError } = await supabase
      .from('imr_contratos')
      .select(`
        *,
        itens:imr_contrato_itens_padrao (*)
      `)
      .eq('id', imrContratoId)
      .maybeSingle();
    if (contratoError) throw contratoError;
    if (!contratoRow) return { contrato: null, competencias: [] };
    const contrato = contratoRow as ImrContrato;

    const { data, error } = await supabase
      .from('imr_competencias')
      .select(`
        *,
        documentos:imr_competencia_documentos (*)
      `)
      .eq('imr_contrato_id', imrContratoId)
      .order('ano', { ascending: false })
      .order('mes', { ascending: false });
    if (error) throw error;

    return {
      contrato: {
        ...contrato,
        itens: (contrato.itens || []).slice().sort((a, b) => a.sort_order - b.sort_order),
      },
      competencias: ((data || []) as ImrCompetencia[]).map((comp) => ({
        ...comp,
        contrato,
        documentos: (comp.documentos || []).slice().sort((a, b) => a.sort_order - b.sort_order),
      })),
    };
  },

  async listCompetencias(params: { ano: number; mes: number; campusUasg?: string }): Promise<ImrCompetencia[]> {
    let query = supabase
      .from('imr_competencias')
      .select(`
        *,
        contrato:imr_contratos (*),
        documentos:imr_competencia_documentos (*)
      `)
      .eq('ano', params.ano)
      .eq('mes', params.mes)
      .order('created_at', { ascending: false });

    if (params.campusUasg) {
      query = query.eq('campus_uasg', params.campusUasg);
    }

    const { data, error } = await query;
    if (error) throw error;

    return ((data || []) as ImrCompetencia[]).map((comp) => ({
      ...comp,
      documentos: (comp.documentos || []).slice().sort((a, b) => a.sort_order - b.sort_order),
    }));
  },

  async getCompetenciaDetalhe(competenciaId: string): Promise<{
    competencia: ImrCompetencia;
    eventos: ImrDocumentoEvento[];
    latestBatch: ImrSuapUploadBatch | null;
  }> {
    const [compRes, eventsRes, batchRes] = await Promise.all([
      supabase
        .from('imr_competencias')
        .select(`
          *,
          contrato:imr_contratos (*),
          documentos:imr_competencia_documentos (*)
        `)
        .eq('id', competenciaId)
        .single(),
      supabase
        .from('imr_documento_eventos')
        .select('*')
        .eq('competencia_id', competenciaId)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('imr_suap_upload_batches')
        .select('*')
        .eq('competencia_id', competenciaId)
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

    if (compRes.error) throw compRes.error;
    if (eventsRes.error) throw eventsRes.error;
    if (batchRes.error) throw batchRes.error;

    const competencia = compRes.data as ImrCompetencia;
    competencia.documentos = (competencia.documentos || []).slice().sort((a, b) => a.sort_order - b.sort_order);

    return {
      competencia,
      eventos: (eventsRes.data || []) as ImrDocumentoEvento[],
      latestBatch: ((batchRes.data || [])[0] as ImrSuapUploadBatch | undefined) || null,
    };
  },

  async openCompetencia(params: {
    imrContratoId: string;
    ano: number;
    mes: number;
    prazoEntrega?: string;
    suapProcessoNumero?: string;
    suapProcessoId?: string;
    requireCnpjCheck?: boolean;
    expiresInDays?: number;
  }): Promise<{ competencia: ImrCompetencia; portalUrl: string }> {
    const { data: contrato, error: contratoErr } = await supabase
      .from('imr_contratos')
      .select('*, itens:imr_contrato_itens_padrao(*)')
      .eq('id', params.imrContratoId)
      .single();
    if (contratoErr) throw contratoErr;

    const typedContrato = contrato as ImrContrato;
    const activeItems = (typedContrato.itens || [])
      .filter((item) => item.ativo)
      .sort((a, b) => a.sort_order - b.sort_order);

    const rawToken = generateSecurePortalToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresDays = params.expiresInDays ?? 45;
    const tokenExpiresAt = new Date(Date.now() + expiresDays * 86400 * 1000).toISOString();
    const prazoEntrega = params.prazoEntrega || defaultPrazoEntrega(params.ano, params.mes, typedContrato.dia_vencimento_mensal);
    const compLabel = formatCompetenciaLabel(params.ano, params.mes).short;

    const { data: created, error: createErr } = await supabase
      .from('imr_competencias')
      .insert({
        org_id: typedContrato.org_id,
        campus_uasg: typedContrato.campus_uasg,
        imr_contrato_id: typedContrato.id,
        ano: params.ano,
        mes: params.mes,
        prazo_entrega: prazoEntrega,
        status: 'aguardando_fornecedor',
        // Cada medição tem o seu processo de pagamento no SUAP: não herda o processo do contrato.
        suap_processo_numero: (params.suapProcessoNumero ?? '').trim(),
        suap_processo_id: String(params.suapProcessoId ?? '').replace(/\D/g, ''),
        access_token_hash: tokenHash,
        token_expires_at: tokenExpiresAt,
        require_cnpj_check: params.requireCnpjCheck ?? true,
      })
      .select('*')
      .single();
    if (createErr) throw createErr;

    if (activeItems.length > 0) {
      const { error: docsErr } = await supabase
        .from('imr_competencia_documentos')
        .insert(
          activeItems.map((item, idx) => ({
            competencia_id: created.id,
            item_padrao_id: item.id,
            sort_order: idx + 1,
            titulo: item.titulo,
            instrucoes: item.instrucoes,
            formatos_aceitos: 'ambos',
            obrigatorio: true,
            anexar_no_suap: item.anexar_no_suap,
            planilha_acao_suap: 'converter_pdf',
            suap_tipo_conferencia: item.suap_tipo_conferencia,
            suap_tipo_documento: item.suap_tipo_documento,
            suap_assunto: resolveSuapAssunto(item.suap_assunto_template, {
              documento: item.titulo,
              competencia: compLabel,
              contrato: typedContrato.contrato_numero,
              fornecedor: typedContrato.fornecedor_nome,
            }),
            review_status: 'pendente',
            suap_upload_status: item.anexar_no_suap ? 'pendente' : 'nao_aplicavel',
          })),
        );
      if (docsErr) throw docsErr;
    }

    const actor = await getCurrentActorInfo();
    await supabase.from('imr_documento_eventos').insert({
      competencia_id: created.id,
      event_type: 'link_gerado',
      actor_type: 'fiscal',
      actor_email: actor.email,
      actor_user_id: actor.userId,
      payload: {
        ano: params.ano,
        mes: params.mes,
        itens_criados: activeItems.length,
        expires_at: tokenExpiresAt,
      },
    });

    const portalUrl = buildPortalFornecedorUrl(rawToken);
    const { competencia } = await this.getCompetenciaDetalhe(created.id);
    return { competencia, portalUrl };
  },

  async openCompetenciasEmLote(params: {
    ano: number;
    mes: number;
    imrContratoIds: string[];
  }): Promise<{
    created: Array<{ competencia: ImrCompetencia; portalUrl: string }>;
    skippedCount: number;
  }> {
    const existing = await this.listCompetencias({ ano: params.ano, mes: params.mes });
    const existingContractIds = new Set(existing.map((c) => c.imr_contrato_id));
    const created: Array<{ competencia: ImrCompetencia; portalUrl: string }> = [];
    let skippedCount = 0;

    for (const contratoId of params.imrContratoIds) {
      if (existingContractIds.has(contratoId)) {
        skippedCount += 1;
        continue;
      }
      const opened = await this.openCompetencia({
        imrContratoId: contratoId,
        ano: params.ano,
        mes: params.mes,
      });
      created.push(opened);
    }

    return { created, skippedCount };
  },

  async regeneratePortalLink(
    competenciaId: string,
    options: { expiresInDays?: number; requireCnpjCheck?: boolean } = {},
  ): Promise<{ portalUrl: string; expiresAt: string }> {
    const rawToken = generateSecurePortalToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresDays = options.expiresInDays ?? 45;
    const expiresAt = new Date(Date.now() + expiresDays * 86400 * 1000).toISOString();

    const updatePayload: Record<string, unknown> = {
      access_token_hash: tokenHash,
      token_revoked_at: null,
      token_expires_at: expiresAt,
    };
    if (typeof options.requireCnpjCheck === 'boolean') {
      updatePayload.require_cnpj_check = options.requireCnpjCheck;
    }

    const { error } = await supabase
      .from('imr_competencias')
      .update(updatePayload)
      .eq('id', competenciaId);
    if (error) throw error;

    const actor = await getCurrentActorInfo();
    await supabase.from('imr_documento_eventos').insert({
      competencia_id: competenciaId,
      event_type: 'link_gerado',
      actor_type: 'fiscal',
      actor_email: actor.email,
      actor_user_id: actor.userId,
      payload: { expires_at: expiresAt, regenerated: true },
    });

    return { portalUrl: buildPortalFornecedorUrl(rawToken), expiresAt };
  },

  async revokePortalLink(competenciaId: string): Promise<void> {
    const { error } = await supabase
      .from('imr_competencias')
      .update({ token_revoked_at: new Date().toISOString() })
      .eq('id', competenciaId);
    if (error) throw error;

    const actor = await getCurrentActorInfo();
    await supabase.from('imr_documento_eventos').insert({
      competencia_id: competenciaId,
      event_type: 'link_revogado',
      actor_type: 'fiscal',
      actor_email: actor.email,
      actor_user_id: actor.userId,
      payload: {},
    });
  },

  async updateCompetenciaSuapProcess(
    competenciaId: string,
    params: { suapProcessoNumero: string; suapProcessoId: string },
  ): Promise<void> {
    const cleanId = String(params.suapProcessoId || '').replace(/\D/g, '');
    const key = normalizeSuapProcessKey(params.suapProcessoNumero);
    const formattedNumber = key ? formatSuapProcessNumber(key) : String(params.suapProcessoNumero || '').trim();

    const { error } = await supabase
      .from('imr_competencias')
      .update({
        suap_processo_numero: formattedNumber,
        suap_processo_id: cleanId,
      })
      .eq('id', competenciaId);
    if (error) throw error;
  },

  async reviewDocumento(
    documentoId: string,
    params: { status: Extract<ImrReviewStatus, 'aprovado' | 'rejeitado' | 'nao_se_aplica' | 'enviado'>; note?: string },
  ): Promise<{ docs: ImrCompetenciaDocumento[]; competenciaStatus: ImrCompetenciaStatus }> {
    const { data: doc, error: fetchErr } = await supabase
      .from('imr_competencia_documentos')
      .select('*, competencia:imr_competencias(id, status)')
      .eq('id', documentoId)
      .single();
    if (fetchErr) throw fetchErr;

    const typedDoc = doc as ImrCompetenciaDocumento & { competencia?: { id: string; status: ImrCompetenciaStatus } };
    if (params.status === 'rejeitado' && !String(params.note || '').trim()) {
      throw new Error('Informe o motivo do ajuste solicitado ao fornecedor.');
    }

    const actor = await getCurrentActorInfo();
    const attachable = shouldAttachDocumentToSuap({
      anexar_no_suap: typedDoc.anexar_no_suap,
      file_name: typedDoc.file_name,
      mime_type: typedDoc.mime_type,
      planilha_acao_suap: typedDoc.planilha_acao_suap,
      review_status: params.status,
    });

    const nextSuapStatus =
      params.status === 'nao_se_aplica' || !attachable
        ? 'nao_aplicavel'
        : typedDoc.suap_upload_status === 'anexado'
          ? 'anexado'
          : 'pendente';

    const { error: updErr } = await supabase
      .from('imr_competencia_documentos')
      .update({
        review_status: params.status,
        review_note: params.status === 'rejeitado' ? String(params.note || '').trim() : null,
        reviewed_by: actor.userId,
        reviewed_by_email: actor.email,
        reviewed_at: new Date().toISOString(),
        suap_upload_status: nextSuapStatus,
      })
      .eq('id', documentoId);
    if (updErr) throw updErr;

    const eventMap: Partial<Record<ImrReviewStatus, ImrDocumentoEvento['event_type']>> = {
      aprovado: 'fiscal_aprovou',
      rejeitado: 'fiscal_rejeitou',
      nao_se_aplica: 'fiscal_nao_aplica',
    };
    const eventType = eventMap[params.status];
    if (eventType) {
      await supabase.from('imr_documento_eventos').insert({
        competencia_id: typedDoc.competencia_id,
        documento_id: documentoId,
        event_type: eventType,
        actor_type: 'fiscal',
        actor_email: actor.email,
        actor_user_id: actor.userId,
        payload: params.note ? { note: params.note.trim() } : {},
      });
    }

    const currentCompStatus = typedDoc.competencia?.status || 'em_conferencia';
    const recalculated = await recalculateCompetenciaStatus(typedDoc.competencia_id, currentCompStatus);
    return { docs: recalculated.docs, competenciaStatus: recalculated.status };
  },

  async updateDocumentoSuapConfig(
    documentoId: string,
    patch: {
      anexar_no_suap?: boolean;
      planilha_acao_suap?: ImrPlanilhaAcaoSuap;
      suap_tipo_conferencia?: string;
      suap_tipo_documento?: string;
      suap_assunto?: string;
    },
  ): Promise<{ docs: ImrCompetenciaDocumento[]; competenciaStatus: ImrCompetenciaStatus }> {
    const { data: doc, error: fetchErr } = await supabase
      .from('imr_competencia_documentos')
      .select('*, competencia:imr_competencias(id, status)')
      .eq('id', documentoId)
      .single();
    if (fetchErr) throw fetchErr;

    const typedDoc = doc as ImrCompetenciaDocumento & { competencia?: { id: string; status: ImrCompetenciaStatus } };
    const nextAnexar = patch.anexar_no_suap ?? typedDoc.anexar_no_suap;
    const nextPlanilhaAcao = patch.planilha_acao_suap ?? typedDoc.planilha_acao_suap;
    const attachable = shouldAttachDocumentToSuap({
      anexar_no_suap: nextAnexar,
      file_name: typedDoc.file_name,
      mime_type: typedDoc.mime_type,
      planilha_acao_suap: nextPlanilhaAcao,
      review_status: typedDoc.review_status,
    });

    const nextSuapStatus =
      typedDoc.suap_upload_status === 'anexado'
        ? 'anexado'
        : attachable
          ? 'pendente'
          : 'nao_aplicavel';

    const { error: updErr } = await supabase
      .from('imr_competencia_documentos')
      .update({
        ...(typeof patch.anexar_no_suap === 'boolean' ? { anexar_no_suap: patch.anexar_no_suap } : {}),
        ...(patch.planilha_acao_suap ? { planilha_acao_suap: patch.planilha_acao_suap } : {}),
        ...(patch.suap_tipo_conferencia !== undefined ? { suap_tipo_conferencia: patch.suap_tipo_conferencia.trim() } : {}),
        ...(patch.suap_tipo_documento !== undefined ? { suap_tipo_documento: patch.suap_tipo_documento.trim() } : {}),
        ...(patch.suap_assunto !== undefined ? { suap_assunto: patch.suap_assunto.trim().slice(0, 200) } : {}),
        suap_upload_status: nextSuapStatus,
      })
      .eq('id', documentoId);
    if (updErr) throw updErr;

    const recalculated = await recalculateCompetenciaStatus(
      typedDoc.competencia_id,
      typedDoc.competencia?.status || 'em_conferencia',
    );
    return { docs: recalculated.docs, competenciaStatus: recalculated.status };
  },

  async addCompetenciaDocumentoAvulso(
    competenciaId: string,
    item: {
      titulo: string;
      instrucoes?: string;
      formatos_aceitos?: ImrFormatoAceito;
      obrigatorio?: boolean;
      anexar_no_suap?: boolean;
      planilha_acao_suap?: ImrPlanilhaAcaoSuap;
      suap_tipo_conferencia?: string;
      suap_tipo_documento?: string;
      suap_assunto?: string;
    },
  ): Promise<void> {
    const { data: comp, error: compErr } = await supabase
      .from('imr_competencias')
      .select('id, ano, mes, status, documentos:imr_competencia_documentos(sort_order)')
      .eq('id', competenciaId)
      .single();
    if (compErr) throw compErr;

    const existingOrders = ((comp.documentos || []) as Array<{ sort_order: number }>).map((d) => d.sort_order);
    const nextOrder = existingOrders.length > 0 ? Math.max(...existingOrders) + 1 : 1;
    const compShort = formatCompetenciaLabel(comp.ano, comp.mes).short;
    const anexar = item.anexar_no_suap ?? true;

    const { error: insErr } = await supabase.from('imr_competencia_documentos').insert({
      competencia_id: competenciaId,
      sort_order: nextOrder,
      titulo: item.titulo.trim(),
      instrucoes: String(item.instrucoes || '').trim(),
      formatos_aceitos: item.formatos_aceitos ?? 'ambos',
      obrigatorio: true,
      anexar_no_suap: anexar,
      planilha_acao_suap: item.planilha_acao_suap ?? 'converter_pdf',
      suap_tipo_conferencia: item.suap_tipo_conferencia?.trim() || 'Cópia Simples',
      suap_tipo_documento: item.suap_tipo_documento?.trim() || 'Documentação Complementar',
      suap_assunto: resolveSuapAssunto(item.suap_assunto || '{documento} - {competencia}', {
        documento: item.titulo.trim(),
        competencia: compShort,
      }),
      review_status: 'pendente',
      suap_upload_status: anexar ? 'pendente' : 'nao_aplicavel',
    });
    if (insErr) throw insErr;

    await recalculateCompetenciaStatus(competenciaId, comp.status as ImrCompetenciaStatus);
  },

  async removeCompetenciaDocumento(documentoId: string): Promise<void> {
    const { data: doc, error: fetchErr } = await supabase
      .from('imr_competencia_documentos')
      .select('competencia_id, competencia:imr_competencias(status)')
      .eq('id', documentoId)
      .single();
    if (fetchErr) throw fetchErr;

    const { error: delErr } = await supabase
      .from('imr_competencia_documentos')
      .delete()
      .eq('id', documentoId);
    if (delErr) throw delErr;

    const comp = Array.isArray(doc.competencia) ? doc.competencia[0] : doc.competencia;
    await recalculateCompetenciaStatus(doc.competencia_id, (comp?.status || 'em_conferencia') as ImrCompetenciaStatus);
  },

  async getDocumentoSignedUrl(storagePath: string): Promise<string> {
    const { data, error } = await supabase.storage.from(IMR_BUCKET).createSignedUrl(storagePath, 180);
    if (error || !data?.signedUrl) {
      throw error || new Error('Não foi possível abrir o arquivo.');
    }
    return data.signedUrl;
  },

  async downloadDocumentoArrayBuffer(storagePath: string): Promise<ArrayBuffer> {
    const { data, error } = await supabase.storage.from(IMR_BUCKET).download(storagePath);
    if (error || !data) {
      throw error || new Error('Não foi possível baixar o arquivo.');
    }
    return data.arrayBuffer();
  },

  async listSuapProcessCandidates(): Promise<SuapProcessCandidate[]> {
    const { data, error } = await supabase
      .from('processos')
      .select('id, suap_id, num_processo, assunto, beneficiario, contrato')
      .order('updated_at', { ascending: false })
      .limit(120);

    if (error) {
      console.warn('[imrDocumentacaoService] Falha ao listar processos SUAP:', error.message);
      return [];
    }
    return (data || []) as SuapProcessCandidate[];
  },

  async prepareAndStartSuapUploadBatch(
    competenciaId: string,
    options: { documentIds?: string[]; autoAdvanceStep1?: boolean } = {},
  ): Promise<{ batch: ImrSuapUploadBatch; convertedCount: number }> {
    const { competencia } = await this.getCompetenciaDetalhe(competenciaId);
    const docs = competencia.documentos || [];
    const compLabel = formatCompetenciaLabel(competencia.ano, competencia.mes).short;

    const suapProcessId = String(competencia.suap_processo_id || '').replace(/\D/g, '');
    const suapProcessKey = normalizeSuapProcessKey(competencia.suap_processo_numero);
    if (!suapProcessId && !suapProcessKey) {
      throw new Error('Informe o ID ou número do processo SUAP antes de iniciar a anexação.');
    }

    const eligibleIds = buildSuapQueueDocumentIds(docs);
    const targetIds = options.documentIds?.length
      ? options.documentIds.filter((id) => eligibleIds.includes(id))
      : eligibleIds;

    if (targetIds.length === 0) {
      throw new Error('Não há documentos aprovados e pendentes de anexação no SUAP.');
    }

    const docsById = new Map(docs.map((d) => [d.id, d]));
    let convertedCount = 0;

    // Converte planilhas configuradas com 'converter_pdf' antes de enfileirar para o SUAP
    for (const docId of targetIds) {
      const doc = docsById.get(docId);
      if (!doc || !doc.storage_path) continue;

      const needsPdfConversion =
        doc.file_name
        && isSpreadsheetFile(doc.file_name, doc.mime_type)
        && doc.planilha_acao_suap === 'converter_pdf'
        && !doc.suap_pdf_storage_path;

      if (needsPdfConversion) {
        const buffer = await this.downloadDocumentoArrayBuffer(doc.storage_path);
        const pdfBytes = convertSpreadsheetToPdfBytes(buffer, {
          title: doc.titulo,
          competencia: compLabel,
          contrato: competencia.contrato?.contrato_numero,
          fileName: doc.file_name || undefined,
        });

        const baseName = (doc.file_name || doc.titulo).replace(/\.[^.]+$/, '').slice(0, 120);
        const pdfFileName = `${baseName}.pdf`;
        const pdfStoragePath = `${competencia.org_id}/${competencia.imr_contrato_id}/${competencia.id}/${doc.id}/suap-pdf/${crypto.randomUUID()}.pdf`;

        const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
        const { error: uploadErr } = await supabase.storage
          .from(IMR_BUCKET)
          .upload(pdfStoragePath, pdfBlob, {
            contentType: 'application/pdf',
            upsert: true,
          });
        if (uploadErr) throw uploadErr;

        const { error: docUpdErr } = await supabase
          .from('imr_competencia_documentos')
          .update({
            suap_pdf_storage_path: pdfStoragePath,
            suap_pdf_file_name: pdfFileName,
            suap_pdf_byte_size: pdfBytes.length,
          })
          .eq('id', doc.id);
        if (docUpdErr) throw docUpdErr;

        convertedCount += 1;
      }
    }

    const { error: queueErr } = await supabase
      .from('imr_competencia_documentos')
      .update({ suap_upload_status: 'na_fila', suap_upload_error: null })
      .in('id', targetIds);
    if (queueErr) throw queueErr;

    // Cancela eventuais lotes anteriores ainda abertos desta competência
    await supabase
      .from('imr_suap_upload_batches')
      .update({ status: 'cancelled', open_requested: false })
      .eq('competencia_id', competencia.id)
      .in('status', ['pending', 'in_progress']);

    const { data: batch, error: batchErr } = await supabase
      .from('imr_suap_upload_batches')
      .insert({
        org_id: competencia.org_id,
        campus_uasg: competencia.campus_uasg,
        competencia_id: competencia.id,
        suap_processo_id: suapProcessId,
        suap_processo_key: suapProcessKey,
        suap_processo_numero: competencia.suap_processo_numero,
        document_ids: targetIds,
        auto_advance_step1: options.autoAdvanceStep1 ?? true,
        status: 'pending',
        open_requested: true,
      })
      .select('*')
      .single();
    if (batchErr) throw batchErr;

    await supabase
      .from('imr_competencias')
      .update({ status: 'anexando_suap' })
      .eq('id', competencia.id);

    const actor = await getCurrentActorInfo();
    await supabase.from('imr_documento_eventos').insert({
      competencia_id: competencia.id,
      event_type: 'suap_fila_iniciada',
      actor_type: 'fiscal',
      actor_email: actor.email,
      actor_user_id: actor.userId,
      payload: {
        batch_id: batch.id,
        total_documentos: targetIds.length,
        planilhas_convertidas_pdf: convertedCount,
      },
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('siages:imr-start-suap-upload', {
          detail: { batchId: batch.id },
        }),
      );
    }

    return { batch: batch as ImrSuapUploadBatch, convertedCount };
  },

  async notifyFornecedorEmail(params: {
    competenciaId: string;
    tipo: 'convite' | 'pendencias';
    portalUrl: string;
    recipientEmail: string;
    recipientName?: string;
    customMessage?: string;
  }): Promise<{ ok: boolean; sentTo: string }> {
    const { data, error } = await supabase.functions.invoke('imr-notificar-fornecedor', {
      body: params,
    });

    if (error) {
      throw new Error(error.message || 'Falha ao enviar e-mail ao fornecedor.');
    }
    if (data?.error) {
      throw new Error(String(data.error));
    }
    return { ok: true, sentTo: String(data?.sentTo || params.recipientEmail) };
  },
};
