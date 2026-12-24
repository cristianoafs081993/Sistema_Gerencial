import { supabase } from '@/lib/supabase';
import {
  BOLSA_PDF_MAX_BYTES,
  bolsaDocumentoStoragePath,
  type BolsaBolsista,
  type BolsaBolsistaResumo,
  type BolsaCompetencia,
  type BolsaCompetenciaDocumento,
  type BolsaDocumentoModelo,
  type BolsaLote,
  type BolsaParcela,
  type BolsaProjeto,
} from '@/lib/bolsas';

export const BOLSAS_BUCKET = 'bolsas-docs';

const PROJETO_COLUNAS =
  'id,org_id,campus_uasg,titulo,tipo,edital,processo_suap,empenho,vigencia_inicio,vigencia_fim,orientador_user_id,orientador_nome,orientador_matricula,orientador_email,orcamento_total,situacao,observacoes,created_at,updated_at';
const BOLSISTA_COLUNAS =
  'id,projeto_id,nome,matricula,cpf,email,recebe_bolsa,valor_mensal,numero_parcelas,primeira_parcela,banco,agencia,conta,chave_pix,situacao,desligado_em';
const PARCELA_COLUNAS = 'id,bolsista_id,projeto_id,numero,valor,situacao,competencia_id,lote_id,ob_numero,pago_em';
const COMPETENCIA_COLUNAS = 'id,projeto_id,numero,prazo,situacao,enviado_em,avaliado_em,observacao';
const DOCUMENTO_COLUNAS =
  'id,competencia_id,projeto_id,titulo,instrucoes,obrigatorio,anexar_no_suap,ordem,storage_path,nome_arquivo,tamanho_bytes,enviado_em,avaliacao,nota,anexado_suap_em,apagar_em,apagado_em';
const LOTE_COLUNAS =
  'id,empenho,processo_suap,total,situacao,despachos_gerados_em,lista_gerada_em,enviado_cofin_em,ob_numero,pago_em,created_at';

const numero = (valor: unknown) => Number(valor) || 0;

function normalizarProjeto(row: Record<string, unknown>): BolsaProjeto {
  return { ...(row as BolsaProjeto), orcamento_total: numero(row.orcamento_total) };
}
function normalizarBolsista(row: Record<string, unknown>): BolsaBolsista {
  return { ...(row as BolsaBolsista), valor_mensal: numero(row.valor_mensal), primeira_parcela: numero(row.primeira_parcela) || 1 };
}
function normalizarParcela(row: Record<string, unknown>): BolsaParcela {
  return { ...(row as BolsaParcela), valor: numero(row.valor) };
}
function normalizarLote(row: Record<string, unknown>): BolsaLote {
  return { ...(row as BolsaLote), total: numero(row.total) };
}

async function sha256DoArquivo(arquivo: Blob) {
  const buffer = await arquivo.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export type ProjetoInput = Omit<BolsaProjeto, 'id' | 'org_id' | 'campus_uasg' | 'created_at' | 'updated_at' | 'orientador_user_id'>;
export type BolsistaInput = Omit<BolsaBolsista, 'id' | 'projeto_id'>;
export type DocumentoModeloInput = Omit<BolsaDocumentoModelo, 'id' | 'projeto_id'>;

export type ParcelaComContexto = BolsaParcela & {
  bolsista: Pick<BolsaBolsista, 'nome' | 'matricula' | 'cpf' | 'chave_pix' | 'banco' | 'agencia' | 'conta'> | null;
  projeto: Pick<BolsaProjeto, 'id' | 'titulo' | 'tipo' | 'edital' | 'processo_suap' | 'empenho' | 'orientador_nome'> | null;
};

export type CompetenciaParaAvaliar = BolsaCompetencia & {
  projeto: Pick<BolsaProjeto, 'id' | 'titulo' | 'tipo' | 'orientador_nome'> | null;
};

/** ID do processo no SUAP: só dígitos, ou extraído de um endereço como .../processo_eletronico/processo/123456/. */
export function idDoProcessoSuap(valor: string): string {
  const texto = valor.trim();
  const daUrl = texto.match(/\/processo(?:_eletronico\/(?:processo|visualizar_processo|documento_upload))?\/(\d{1,20})\b/)?.[1];
  if (daUrl) return daUrl;
  return /^\d{1,20}$/.test(texto) ? texto : '';
}

export const bolsasService = {
  // ---------------- projetos
  /** O banco já limita ao campus do usuário; o filtro aqui alinha o superadmin ao campus escolhido. */
  async listarProjetos(campusUasg?: string): Promise<BolsaProjeto[]> {
    let query = supabase.from('bolsa_projetos').select(PROJETO_COLUNAS).order('titulo');
    if (campusUasg) query = query.eq('campus_uasg', campusUasg);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map((row) => normalizarProjeto(row as Record<string, unknown>));
  },

  async obterProjeto(id: string): Promise<BolsaProjeto | null> {
    const { data, error } = await supabase.from('bolsa_projetos').select(PROJETO_COLUNAS).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? normalizarProjeto(data as Record<string, unknown>) : null;
  },

  async salvarProjeto(input: ProjetoInput, id?: string): Promise<BolsaProjeto> {
    const query = id
      ? supabase.from('bolsa_projetos').update(input).eq('id', id).select(PROJETO_COLUNAS).single()
      : supabase.from('bolsa_projetos').insert(input).select(PROJETO_COLUNAS).single();
    const { data, error } = await query;
    if (error) throw error;
    return normalizarProjeto(data as Record<string, unknown>);
  },

  async excluirProjeto(id: string) {
    const { error } = await supabase.from('bolsa_projetos').delete().eq('id', id);
    if (error) throw error;
  },

  // ---------------- documentos pedidos em cada parcela
  async listarDocumentosModelo(projetoId: string): Promise<BolsaDocumentoModelo[]> {
    const { data, error } = await supabase
      .from('bolsa_projeto_documentos_modelo')
      .select('id,projeto_id,titulo,instrucoes,obrigatorio,anexar_no_suap,suap_tipo_documento,ordem')
      .eq('projeto_id', projetoId)
      .order('ordem');
    if (error) throw error;
    return (data || []) as BolsaDocumentoModelo[];
  },

  async salvarDocumentoModelo(projetoId: string, input: DocumentoModeloInput, id?: string) {
    const query = id
      ? supabase.from('bolsa_projeto_documentos_modelo').update(input).eq('id', id)
      : supabase.from('bolsa_projeto_documentos_modelo').insert({ ...input, projeto_id: projetoId });
    const { error } = await query;
    if (error) throw error;
  },

  async excluirDocumentoModelo(id: string) {
    const { error } = await supabase.from('bolsa_projeto_documentos_modelo').delete().eq('id', id);
    if (error) throw error;
  },

  // ---------------- bolsistas
  /** Lista completa (com CPF e conta): só coordenação e COFIN conseguem ler. */
  async listarBolsistas(projetoId: string): Promise<BolsaBolsista[]> {
    const { data, error } = await supabase.from('bolsa_bolsistas').select(BOLSISTA_COLUNAS).eq('projeto_id', projetoId).order('nome');
    if (error) throw error;
    return (data || []).map((row) => normalizarBolsista(row as Record<string, unknown>));
  },

  /** Nome, matrícula e valor, sem dados pessoais (tela do orientador). */
  async listarBolsistasResumo(projetoId: string): Promise<BolsaBolsistaResumo[]> {
    const { data, error } = await supabase.rpc('bolsa_bolsistas_resumo', { p_projeto_id: projetoId });
    if (error) throw error;
    return ((data || []) as Array<Record<string, unknown>>).map((row) => ({ ...(row as BolsaBolsistaResumo), valor_mensal: numero(row.valor_mensal) }));
  },

  /** Salva o bolsista e refaz as parcelas previstas dele. */
  async salvarBolsista(projetoId: string, input: BolsistaInput, id?: string): Promise<BolsaBolsista> {
    const query = id
      ? supabase.from('bolsa_bolsistas').update(input).eq('id', id).select(BOLSISTA_COLUNAS).single()
      : supabase.from('bolsa_bolsistas').insert({ ...input, projeto_id: projetoId }).select(BOLSISTA_COLUNAS).single();
    const { data, error } = await query;
    if (error) throw error;
    const bolsista = normalizarBolsista(data as Record<string, unknown>);
    const { error: parcelasError } = await supabase.rpc('bolsa_gerar_parcelas', { p_bolsista_id: bolsista.id });
    if (parcelasError) throw parcelasError;
    return bolsista;
  },

  async excluirBolsista(id: string) {
    const { error } = await supabase.from('bolsa_bolsistas').delete().eq('id', id);
    if (error) throw error;
  },

  // ---------------- parcelas
  async listarParcelas(projetoId?: string): Promise<BolsaParcela[]> {
    let query = supabase.from('bolsa_parcelas').select(PARCELA_COLUNAS).order('numero');
    if (projetoId) query = query.eq('projeto_id', projetoId);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map((row) => normalizarParcela(row as Record<string, unknown>));
  },

  async cancelarParcela(id: string) {
    const { error } = await supabase.rpc('bolsa_cancelar_parcela', { p_parcela_id: id });
    if (error) throw error;
  },

  /** Parcelas com bolsista e projeto, para montar lotes, despachos e a lista de pagamento. */
  async listarParcelasComContexto(filtro: { situacao?: BolsaParcela['situacao']; loteId?: string }): Promise<ParcelaComContexto[]> {
    let query = supabase
      .from('bolsa_parcelas')
      .select(
        `${PARCELA_COLUNAS},bolsista:bolsa_bolsistas(nome,matricula,cpf,chave_pix,banco,agencia,conta),projeto:bolsa_projetos(id,titulo,tipo,edital,processo_suap,empenho,orientador_nome)`,
      )
      .order('numero');
    if (filtro.situacao) query = query.eq('situacao', filtro.situacao);
    if (filtro.loteId) query = query.eq('lote_id', filtro.loteId);
    const { data, error } = await query;
    if (error) throw error;
    return ((data || []) as Array<Record<string, unknown>>).map((row) => ({
      ...normalizarParcela(row),
      bolsista: (row.bolsista as ParcelaComContexto['bolsista']) ?? null,
      projeto: (row.projeto as ParcelaComContexto['projeto']) ?? null,
    }));
  },

  // ---------------- parcelas do projeto (competências) e documentos
  async listarCompetencias(projetoId: string): Promise<BolsaCompetencia[]> {
    const { data, error } = await supabase
      .from('bolsa_competencias')
      .select(COMPETENCIA_COLUNAS)
      .eq('projeto_id', projetoId)
      .order('numero', { ascending: false });
    if (error) throw error;
    return (data || []) as BolsaCompetencia[];
  },

  async listarCompetenciasParaAvaliar(): Promise<CompetenciaParaAvaliar[]> {
    const { data, error } = await supabase
      .from('bolsa_competencias')
      .select(`${COMPETENCIA_COLUNAS},projeto:bolsa_projetos(id,titulo,tipo,orientador_nome)`)
      .in('situacao', ['enviada', 'com_pendencia', 'aberta'])
      .order('enviado_em', { ascending: true, nullsFirst: false })
      .order('numero');
    if (error) throw error;
    return (data || []) as unknown as CompetenciaParaAvaliar[];
  },

  async obterCompetencia(id: string): Promise<BolsaCompetencia | null> {
    const { data, error } = await supabase.from('bolsa_competencias').select(COMPETENCIA_COLUNAS).eq('id', id).maybeSingle();
    if (error) throw error;
    return (data as BolsaCompetencia | null) ?? null;
  },

  /** Abre a parcela N do projeto (sem número: a próxima) para o orientador enviar os documentos. */
  async abrirCompetencia(projetoId: string, numero: number | null, prazo: string | null): Promise<string> {
    const { data, error } = await supabase.rpc('bolsa_abrir_competencia', {
      p_projeto_id: projetoId,
      p_numero: numero,
      p_prazo: prazo,
    });
    if (error) throw error;
    return data as string;
  },

  async listarDocumentos(competenciaId: string): Promise<BolsaCompetenciaDocumento[]> {
    const { data, error } = await supabase
      .from('bolsa_competencia_documentos')
      .select(DOCUMENTO_COLUNAS)
      .eq('competencia_id', competenciaId)
      .order('ordem');
    if (error) throw error;
    return (data || []) as BolsaCompetenciaDocumento[];
  },

  /** Envia o PDF de um documento da parcela (orientador ou coordenação). */
  async enviarDocumento(documento: BolsaCompetenciaDocumento, projeto: Pick<BolsaProjeto, 'org_id' | 'campus_uasg'>, arquivo: File) {
    const ehPdf = arquivo.type === 'application/pdf' || arquivo.name.toLowerCase().endsWith('.pdf');
    if (!ehPdf) throw new Error('Envie o documento em PDF.');
    if (arquivo.size > BOLSA_PDF_MAX_BYTES) throw new Error('O PDF deve ter até 10 MB.');
    const caminho = bolsaDocumentoStoragePath(documento, projeto);
    const { error: uploadError } = await supabase.storage
      .from(BOLSAS_BUCKET)
      .upload(caminho, arquivo, { contentType: 'application/pdf', upsert: false });
    if (uploadError) throw uploadError;
    const sha256 = await sha256DoArquivo(arquivo);
    const { data: anterior, error } = await supabase.rpc('bolsa_registrar_documento', {
      p_documento_id: documento.id,
      p_storage_path: caminho,
      p_nome_arquivo: arquivo.name,
      p_tamanho_bytes: arquivo.size,
      p_sha256: sha256,
    });
    if (error) {
      await supabase.storage.from(BOLSAS_BUCKET).remove([caminho]);
      throw error;
    }
    // O arquivo trocado sai do Storage na hora, para não ocupar espaço.
    if (typeof anterior === 'string' && anterior) {
      await supabase.storage.from(BOLSAS_BUCKET).remove([anterior]);
    }
  },

  async enviarCompetencia(competenciaId: string) {
    const { error } = await supabase.rpc('bolsa_enviar_competencia', { p_competencia_id: competenciaId });
    if (error) throw error;
  },

  async avaliarDocumento(id: string, avaliacao: 'aprovado' | 'rejeitado', nota: string) {
    const { error } = await supabase
      .from('bolsa_competencia_documentos')
      .update({ avaliacao, nota, avaliado_em: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
  },

  async marcarAnexadoNoSuap(id: string, anexado: boolean) {
    const { error } = await supabase
      .from('bolsa_competencia_documentos')
      .update({ anexado_suap_em: anexado ? new Date().toISOString() : null })
      .eq('id', id);
    if (error) throw error;
  },

  async devolverCompetencia(id: string, observacao: string) {
    const { error } = await supabase
      .from('bolsa_competencias')
      .update({ situacao: 'com_pendencia', observacao, avaliado_em: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
  },

  async aprovarCompetencia(id: string, bolsistaIds: string[]): Promise<number> {
    const { data, error } = await supabase.rpc('bolsa_aprovar_competencia', { p_competencia_id: id, p_bolsista_ids: bolsistaIds });
    if (error) throw error;
    return Number(data) || 0;
  },

  async linkDocumento(storagePath: string): Promise<string> {
    const { data, error } = await supabase.storage.from(BOLSAS_BUCKET).createSignedUrl(storagePath, 180);
    if (error || !data?.signedUrl) throw error || new Error('Não foi possível abrir o PDF.');
    return data.signedUrl;
  },

  /**
   * Põe na fila da extensão os PDFs aprovados das parcelas e pede que ela abra o upload do processo
   * no SUAP com cada arquivo já anexado (mesmo caminho do IMR). Devolve quantos documentos entraram.
   */
  async iniciarAnexacaoSuap(projetoId: string, idProcessoSuap: string, competenciaIds: string[]): Promise<number> {
    const suapId = idDoProcessoSuap(idProcessoSuap);
    if (!suapId) throw new Error('Informe o ID do processo no SUAP (o número que aparece no endereço da página do processo).');
    if (!competenciaIds.length) throw new Error('Marque parcelas que já tenham documentos.');
    const { data, error } = await supabase
      .from('bolsa_competencia_documentos')
      .select('id,competencia_id,ordem,anexar_no_suap,storage_path,avaliacao,anexado_suap_em,apagado_em')
      .in('competencia_id', competenciaIds)
      .order('ordem');
    if (error) throw error;
    const ordemDaParcela = new Map(competenciaIds.map((id, indice) => [id, indice]));
    const documentos = (data ?? [])
      .filter((doc) => doc.anexar_no_suap && doc.storage_path && !doc.apagado_em && !doc.anexado_suap_em && doc.avaliacao === 'aprovado')
      .sort((a, b) => (ordemDaParcela.get(a.competencia_id) ?? 0) - (ordemDaParcela.get(b.competencia_id) ?? 0) || a.ordem - b.ordem);
    if (!documentos.length) throw new Error('Nenhum PDF aprovado e ainda não anexado nas parcelas marcadas.');
    const { data: lote, error: erroLote } = await supabase
      .from('bolsa_suap_upload_batches')
      .insert({
        projeto_id: projetoId,
        competencia_ids: competenciaIds,
        document_ids: documentos.map((doc) => doc.id),
        suap_processo_id: suapId,
      })
      .select('id')
      .single();
    if (erroLote || !lote) throw erroLote || new Error('Não foi possível criar a fila de anexação.');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('siages:bolsa-start-suap-upload', { detail: { batchId: lote.id } }));
    }
    return documentos.length;
  },

  // ---------------- lotes
  async listarLotes(campusUasg?: string): Promise<BolsaLote[]> {
    let query = supabase
      .from('bolsa_lotes_pagamento')
      .select(LOTE_COLUNAS)
      .order('created_at', { ascending: false });
    if (campusUasg) query = query.eq('campus_uasg', campusUasg);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map((row) => normalizarLote(row as Record<string, unknown>));
  },

  async obterLote(id: string): Promise<BolsaLote | null> {
    const { data, error } = await supabase.from('bolsa_lotes_pagamento').select(LOTE_COLUNAS).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? normalizarLote(data as Record<string, unknown>) : null;
  },

  async criarLote(parcelaIds: string[], processoSuap = ''): Promise<string> {
    const { data, error } = await supabase.rpc('bolsa_criar_lote', { p_parcela_ids: parcelaIds, p_processo_suap: processoSuap });
    if (error) throw error;
    return data as string;
  },

  async atualizarLote(id: string, campos: Partial<Pick<BolsaLote, 'processo_suap' | 'despachos_gerados_em' | 'lista_gerada_em'>>) {
    const { error } = await supabase.from('bolsa_lotes_pagamento').update(campos).eq('id', id);
    if (error) throw error;
  },

  async enviarLoteCofin(id: string) {
    const { error } = await supabase.rpc('bolsa_enviar_lote_cofin', { p_lote_id: id });
    if (error) throw error;
  },

  async cancelarLote(id: string) {
    const { error } = await supabase.rpc('bolsa_cancelar_lote', { p_lote_id: id });
    if (error) throw error;
  },

  async registrarPagamento(id: string, obNumero: string, pagoEm: string): Promise<number> {
    const { data, error } = await supabase.rpc('bolsa_registrar_pagamento', { p_lote_id: id, p_ob_numero: obNumero, p_pago_em: pagoEm });
    if (error) throw error;
    return Number(data) || 0;
  },

  async podeGerirProjeto(projetoId: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('bolsa_pode_gerir_projeto', { p_projeto_id: projetoId });
    if (error) return false;
    return data === true;
  },

  async souCoordenacao(): Promise<boolean> {
    const { data, error } = await supabase.rpc('bolsa_eh_coordenacao', { p_tipo: null });
    if (error) return false;
    return data === true;
  },

  async souCofin(): Promise<boolean> {
    const { data, error } = await supabase.rpc('bolsa_eh_cofin');
    if (error) return false;
    return data === true;
  },
};
