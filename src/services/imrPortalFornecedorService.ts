import { env, getSupabaseEnv, getSupabaseFunctionUrl } from '@/lib/env';
import { buildSuapAuthorizeUrl, createImrFornecedorSuapState, getSuapRedirectUri } from '@/lib/suapAuth';
import { supabase } from '@/lib/supabase';
import type { ImrCompetenciaStatus, ImrFormatoAceito, ImrReviewStatus } from '@/lib/imrDocumentacao';

export interface PortalFornecedorDoc {
  id: string;
  sort_order: number;
  titulo: string;
  instrucoes: string;
  formatos_aceitos: ImrFormatoAceito;
  obrigatorio: boolean;
  file_name: string | null;
  mime_type: string | null;
  byte_size: number | null;
  version_number: number;
  uploaded_at: string | null;
  uploaded_by_name: string | null;
  review_status: ImrReviewStatus;
  review_note: string | null;
  /** Quando preenchido, o fornecedor indicou que o documento deste item foi enviado no item informado. */
  enviado_em_documento_id?: string | null;
}

export interface PortalFornecedorSummary {
  competenciaId: string;
  ano: number;
  mes: number;
  prazoEntrega: string | null;
  status: ImrCompetenciaStatus;
  contratoNumero: string;
  objeto: string;
  fornecedorNome: string;
  fornecedorCnpjMasked: string;
  orgNome: string;
  campusUasg: string;
  submittedAt: string | null;
  submittedByName: string | null;
  submissionProtocol: string | null;
  suapLoginAllowed?: boolean;
}

export interface PortalFornecedorResponse {
  verified: boolean;
  authMode?: 'suap' | 'cnpj' | 'token';
  requiresCnpjVerification: boolean;
  portalSession?: string;
  sender?: { name: string; email: string };
  portal: PortalFornecedorSummary;
  documentos: PortalFornecedorDoc[];
}

export interface SupplierSuapProfile {
  nome: string;
  email: string;
  matricula: string;
  cpfMasked: string;
}

export interface SupplierSuapContrato {
  id: string;
  contratoNumero: string;
  objeto: string;
  fornecedorNome: string;
  fornecedorCnpjMasked: string;
  orgNome: string;
  campusUasg: string;
  diaVencimentoMensal: number;
}

export interface SupplierSuapCompetencia {
  competenciaId: string;
  contratoId: string;
  contratoNumero: string;
  objeto: string;
  fornecedorNome: string;
  orgNome: string;
  ano: number;
  mes: number;
  prazoEntrega: string | null;
  status: ImrCompetenciaStatus;
  submittedAt: string | null;
  submissionProtocol: string | null;
  totalDocs: number;
  uploadedDocs: number;
  approvedDocs: number;
  rejectedDocs: number;
}

export interface SupplierSuapDashboardResponse {
  supplierSession?: string;
  supplier: SupplierSuapProfile;
  contratos: SupplierSuapContrato[];
  competencias: SupplierSuapCompetencia[];
}

export type PortalAccessTarget = string | { token?: string; competenciaId?: string };

const SESSION_STORAGE_PREFIX = 'siages_imr_portal_session_';
const SUPPLIER_SUAP_SESSION_KEY = 'siages_imr_supplier_suap_session_v1';

function sessionKeyForToken(token: string) {
  return `${SESSION_STORAGE_PREFIX}${token.slice(0, 16)}`;
}

export function loadSavedPortalSession(token: string): string | undefined {
  if (typeof window === 'undefined' || !token) return undefined;
  try {
    return sessionStorage.getItem(sessionKeyForToken(token)) || undefined;
  } catch {
    return undefined;
  }
}

export function savePortalSession(token: string, portalSession: string) {
  if (typeof window === 'undefined' || !token || !portalSession) return;
  try {
    sessionStorage.setItem(sessionKeyForToken(token), portalSession);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedSupplierSession(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return sessionStorage.getItem(SUPPLIER_SUAP_SESSION_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function saveSupplierSession(supplierSession: string) {
  if (typeof window === 'undefined' || !supplierSession) return;
  try {
    sessionStorage.setItem(SUPPLIER_SUAP_SESSION_KEY, supplierSession);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSupplierSession() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(SUPPLIER_SUAP_SESSION_KEY);
  } catch {
    // Ignore
  }
}

function buildAuthFields(target: PortalAccessTarget): Record<string, unknown> {
  const supplierSession = loadSavedSupplierSession();
  if (typeof target === 'string') {
    const portalSession = loadSavedPortalSession(target);
    return {
      token: target,
      ...(portalSession ? { portalSession } : {}),
      ...(supplierSession ? { supplierSession } : {}),
    };
  }
  const portalSession = target.token ? loadSavedPortalSession(target.token) : undefined;
  return {
    ...(target.token ? { token: target.token } : {}),
    ...(target.competenciaId ? { competenciaId: target.competenciaId } : {}),
    ...(portalSession ? { portalSession } : {}),
    ...(supplierSession ? { supplierSession } : {}),
  };
}

async function callPortalFunction<T>(payload: Record<string, unknown>): Promise<T> {
  const { anonKey } = getSupabaseEnv();
  const url = getSupabaseFunctionUrl('fornecedor-imr-portal');
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.error) {
    throw new Error(String(data?.error || `Falha na comunicação com o portal (HTTP ${response.status}).`));
  }
  return data as T;
}

async function computeFileSha256Hex(file: File): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle || typeof file.arrayBuffer !== 'function') return undefined;
  try {
    const buffer = await file.arrayBuffer();
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return undefined;
  }
}

export const imrPortalFornecedorService = {
  startSuapLogin(returnToken?: string) {
    const state = createImrFornecedorSuapState(returnToken);
    const authorizeUrl = buildSuapAuthorizeUrl({
      clientId: env.suapClientId,
      redirectUri: getSuapRedirectUri(),
      state,
    });
    window.location.href = authorizeUrl;
  },

  async suapLogin(params: {
    code: string;
    redirectUri: string;
    clientId?: string;
  }): Promise<SupplierSuapDashboardResponse> {
    const result = await callPortalFunction<SupplierSuapDashboardResponse>({
      action: 'suap_login',
      ...params,
    });
    if (result.supplierSession) {
      saveSupplierSession(result.supplierSession);
    }
    return result;
  },

  async listMyCompetencias(): Promise<SupplierSuapDashboardResponse> {
    const supplierSession = loadSavedSupplierSession();
    if (!supplierSession) {
      throw new Error('Sessão SUAP não encontrada.');
    }
    return callPortalFunction<SupplierSuapDashboardResponse>({
      action: 'list_my_competencias',
      supplierSession,
    });
  },

  async getPortal(target: PortalAccessTarget): Promise<PortalFornecedorResponse> {
    return callPortalFunction<PortalFornecedorResponse>({
      action: 'get_portal',
      ...buildAuthFields(target),
    });
  },

  async verifyAccess(params: {
    token: string;
    cnpj?: string;
    senderName: string;
    senderEmail: string;
  }): Promise<PortalFornecedorResponse> {
    const result = await callPortalFunction<PortalFornecedorResponse>({
      action: 'verify_access',
      ...params,
    });
    if (result.portalSession) {
      savePortalSession(params.token, result.portalSession);
    }
    return result;
  },

  async uploadDocumento(params: {
    token?: string;
    competenciaId?: string;
    documentoId: string;
    file: File;
    normalizedMimeType: string;
    senderName?: string;
    senderEmail?: string;
  }): Promise<{ documento: PortalFornecedorDoc; status: ImrCompetenciaStatus }> {
    const authFields = buildAuthFields({ token: params.token, competenciaId: params.competenciaId });

    const { token: uploadToken, path, cleanFileName } = await callPortalFunction<{
      signedUrl: string;
      token: string;
      path: string;
      normalizedMimeType: string;
      cleanFileName: string;
    }>({
      action: 'create_upload_url',
      ...authFields,
      documentoId: params.documentoId,
      fileName: params.file.name,
      mimeType: params.normalizedMimeType,
      byteSize: params.file.size,
      senderName: params.senderName,
      senderEmail: params.senderEmail,
    });

    const { error: uploadErr } = await supabase.storage
      .from('imr-fornecedor-docs')
      .uploadToSignedUrl(path, uploadToken, params.file, {
        contentType: params.normalizedMimeType,
        upsert: true,
      });

    if (uploadErr) {
      throw new Error(uploadErr.message || 'Falha ao enviar o arquivo para o repositório.');
    }

    const sha256 = await computeFileSha256Hex(params.file);

    return callPortalFunction<{ documento: PortalFornecedorDoc; status: ImrCompetenciaStatus }>({
      action: 'confirm_upload',
      ...authFields,
      documentoId: params.documentoId,
      storagePath: path,
      fileName: cleanFileName || params.file.name,
      mimeType: params.normalizedMimeType,
      byteSize: params.file.size,
      sha256,
      senderName: params.senderName,
      senderEmail: params.senderEmail,
    });
  },

  async getDownloadUrl(target: PortalAccessTarget, documentoId: string): Promise<string> {
    const { signedUrl } = await callPortalFunction<{ signedUrl: string }>({
      action: 'get_download_url',
      ...buildAuthFields(target),
      documentoId,
    });
    return signedUrl;
  },

  async markSentInOther(params: {
    token?: string;
    competenciaId?: string;
    documentoId: string;
    enviadoEmDocumentoId: string | null;
    senderName: string;
    senderEmail: string;
  }): Promise<{ documento: PortalFornecedorDoc; status: ImrCompetenciaStatus }> {
    return callPortalFunction<{ documento: PortalFornecedorDoc; status: ImrCompetenciaStatus }>({
      action: 'mark_sent_in_other',
      ...buildAuthFields({ token: params.token, competenciaId: params.competenciaId }),
      documentoId: params.documentoId,
      enviadoEmDocumentoId: params.enviadoEmDocumentoId,
      senderName: params.senderName,
      senderEmail: params.senderEmail,
    });
  },

  async finalizeSubmission(params: {
    token?: string;
    competenciaId?: string;
    senderName: string;
    senderEmail: string;
  }): Promise<{ protocol: string; submittedAt: string; status: ImrCompetenciaStatus }> {
    return callPortalFunction<{ protocol: string; submittedAt: string; status: ImrCompetenciaStatus }>({
      action: 'finalize_submission',
      ...buildAuthFields({ token: params.token, competenciaId: params.competenciaId }),
      senderName: params.senderName,
      senderEmail: params.senderEmail,
    });
  },
};
