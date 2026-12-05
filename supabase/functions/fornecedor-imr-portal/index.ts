import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_FILE_BYTES = 40 * 1024 * 1024;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

const ALLOWED_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
};

const SPREADSHEET_EXTS = new Set(['xlsx', 'xls', 'csv', 'ods']);

type PortalAction =
  | { action: 'suap_login'; code?: string; redirectUri?: string; clientId?: string }
  | { action: 'list_my_competencias'; supplierSession?: string }
  | { action: 'get_portal'; token?: string; competenciaId?: string; portalSession?: string; supplierSession?: string }
  | { action: 'verify_access'; token?: string; cnpj?: string; senderName?: string; senderEmail?: string }
  | {
      action: 'create_upload_url';
      token?: string;
      competenciaId?: string;
      portalSession?: string;
      supplierSession?: string;
      documentoId?: string;
      fileName?: string;
      mimeType?: string;
      byteSize?: number;
      senderName?: string;
      senderEmail?: string;
    }
  | {
      action: 'confirm_upload';
      token?: string;
      competenciaId?: string;
      portalSession?: string;
      supplierSession?: string;
      documentoId?: string;
      storagePath?: string;
      fileName?: string;
      mimeType?: string;
      byteSize?: number;
      sha256?: string;
      senderName?: string;
      senderEmail?: string;
    }
  | {
      action: 'get_download_url';
      token?: string;
      competenciaId?: string;
      portalSession?: string;
      supplierSession?: string;
      documentoId?: string;
    }
  | {
      action: 'mark_sent_in_other';
      token?: string;
      competenciaId?: string;
      portalSession?: string;
      supplierSession?: string;
      documentoId?: string;
      enviadoEmDocumentoId?: string | null;
      senderName?: string;
      senderEmail?: string;
    }
  | {
      action: 'finalize_submission';
      token?: string;
      competenciaId?: string;
      portalSession?: string;
      supplierSession?: string;
      senderName?: string;
      senderEmail?: string;
    };

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Variável de ambiente ${name} não configurada.`);
  return value;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizeDigits(value: string | null | undefined): string {
  return String(value || '').replace(/\D/g, '');
}

function maskCnpj(digits: string): string {
  if (digits.length !== 14) return '';
  return `${digits.slice(0, 2)}.***.***/${digits.slice(8, 12)}-**`;
}

function sanitizeFileName(name: string): string {
  return String(name || '')
    // Remove caracteres de controle de propósito: não podem ir para o nome do arquivo.
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function getExtension(fileName: string): string {
  const match = String(fileName || '').trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveSessionSecret(serviceKey: string, competenciaId: string, tokenHash: string): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`imr-portal:${serviceKey}:${competenciaId}:${tokenHash}`),
  );
  return crypto.subtle.importKey('raw', keyMaterial, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

type PortalSessionPayload = {
  compId: string;
  senderName: string;
  senderEmail: string;
  exp: number;
};

async function signPortalSession(
  serviceKey: string,
  competenciaId: string,
  tokenHash: string,
  payload: Omit<PortalSessionPayload, 'exp'>,
): Promise<string> {
  const full: PortalSessionPayload = { ...payload, exp: Date.now() + SESSION_TTL_MS };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(full)));
  const key = await deriveSessionSecret(serviceKey, competenciaId, tokenHash);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  return `${encoded}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyPortalSession(
  serviceKey: string,
  competenciaId: string,
  tokenHash: string,
  sessionToken: string | undefined,
): Promise<PortalSessionPayload | null> {
  if (!sessionToken || !sessionToken.includes('.')) return null;
  const [encoded, sigPart] = sessionToken.split('.', 2);
  if (!encoded || !sigPart) return null;
  try {
    const key = await deriveSessionSecret(serviceKey, competenciaId, tokenHash);
    const sigBytes = fromBase64Url(sigPart);
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(encoded));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded))) as PortalSessionPayload;
    if (payload.compId !== competenciaId || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function validateFileSpec(
  fileName: string,
  mimeType: string | undefined,
  byteSize: number | undefined,
  formatosAceitos: string,
) {
  const cleanName = sanitizeFileName(fileName);
  const ext = getExtension(cleanName);
  const normalizedMime = ALLOWED_MIME_BY_EXT[ext];
  if (!cleanName || !ext || !normalizedMime) {
    return { ok: false as const, error: 'Formato não permitido. Envie PDF ou planilha (.xlsx, .xls, .csv, .ods).' };
  }
  if (!byteSize || !Number.isFinite(byteSize) || byteSize <= 0 || byteSize > MAX_FILE_BYTES) {
    return { ok: false as const, error: 'Tamanho de arquivo inválido ou acima do limite de 40 MB.' };
  }
  const kind = ext === 'pdf' ? 'pdf' : 'planilha';
  if (formatosAceitos === 'pdf' && kind !== 'pdf') {
    return { ok: false as const, error: 'Este documento aceita apenas PDF (.pdf).' };
  }
  if (formatosAceitos === 'planilha' && kind !== 'planilha') {
    return { ok: false as const, error: 'Este documento aceita apenas planilhas (.xlsx, .xls, .csv, .ods).' };
  }
  const rawMime = String(mimeType || '').trim().toLowerCase();
  if (rawMime && rawMime !== 'application/octet-stream' && rawMime !== normalizedMime) {
    const csvAlias = ext === 'csv' && ['text/plain', 'application/csv', 'application/vnd.ms-excel'].includes(rawMime);
    const xlsAlias = ext === 'xls' && rawMime === 'application/excel';
    const pdfAlias = ext === 'pdf' && rawMime === 'application/x-pdf';
    if (!csvAlias && !xlsAlias && !pdfAlias) {
      return { ok: false as const, error: 'Tipo de arquivo inconsistente com a extensão.' };
    }
  }
  return { ok: true as const, cleanName, ext, normalizedMime, kind };
}

function checkMagicBytes(ext: string, bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  if (ext === 'pdf') {
    return bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
  }
  if (ext === 'xlsx' || ext === 'ods') {
    // ZIP header PK\x03\x04
    return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  }
  if (ext === 'xls') {
    // OLE2 header D0 CF 11 E0 OR XML/HTML spreadsheet exported as .xls
    const isOle = bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
    const prefix = new TextDecoder('latin1').decode(bytes.subarray(0, 64)).trimStart().toLowerCase();
    const isTextSheet = prefix.startsWith('<?xml') || prefix.startsWith('<html') || prefix.startsWith('<table');
    return isOle || isTextSheet;
  }
  if (ext === 'csv') {
    // Disallow executable MZ / ELF / PDF disguised as CSV
    if (bytes[0] === 0x4d && bytes[1] === 0x5a) return false;
    if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return false;
    if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return false;
    return true;
  }
  return SPREADSHEET_EXTS.has(ext);
}

function mapPublicDoc(doc: Record<string, unknown>) {
  return {
    id: doc.id,
    sort_order: doc.sort_order,
    titulo: doc.titulo,
    instrucoes: doc.instrucoes,
    formatos_aceitos: doc.formatos_aceitos,
    obrigatorio: doc.obrigatorio,
    file_name: doc.file_name,
    mime_type: doc.mime_type,
    byte_size: doc.byte_size,
    version_number: doc.version_number,
    uploaded_at: doc.uploaded_at,
    uploaded_by_name: doc.uploaded_by_name,
    review_status: doc.review_status,
    review_note: doc.review_note,
    enviado_em_documento_id: doc.enviado_em_documento_id ?? null,
  };
}

function shouldAttachDocToSuap(doc: Record<string, unknown>): boolean {
  if (!doc.anexar_no_suap) return false;
  if (doc.enviado_em_documento_id) return false;
  if (doc.review_status === 'nao_se_aplica') return false;
  const ext = getExtension(String(doc.file_name || ''));
  if (SPREADSHEET_EXTS.has(ext) && doc.planilha_acao_suap === 'somente_conferencia') return false;
  return true;
}

function computeNextCompStatus(docs: Array<Record<string, unknown>>, currentStatus: string): string {
  if (docs.some((d) => d.review_status === 'rejeitado')) return 'com_pendencias';
  if (docs.some((d) => d.review_status === 'enviado')) return 'em_conferencia';
  const obrigatorios = docs.filter((d) => d.obrigatorio);
  const allOk =
    docs.length > 0
    && (obrigatorios.length === 0
      ? docs.some((d) => d.review_status === 'aprovado')
      : obrigatorios.every((d) => d.review_status === 'aprovado' || d.review_status === 'nao_se_aplica'));
  if (allOk) {
    const anexaveis = docs.filter(shouldAttachDocToSuap);
    if (anexaveis.length > 0 && anexaveis.every((d) => d.suap_upload_status === 'anexado')) {
      return currentStatus === 'concluido' ? 'concluido' : 'anexado_suap';
    }
    return 'pronto_suap';
  }
  return docs.some((d) => d.review_status === 'aprovado' || d.storage_path) ? 'em_conferencia' : 'aguardando_fornecedor';
}

function normalizeIdentifier(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).trim().replace(/[^0-9A-Za-z]/g, '').toLowerCase();
}

function maskIdentifier(value: string): string {
  const clean = normalizeIdentifier(value);
  if (/^\d{11}$/.test(clean)) {
    return `***.${clean.slice(3, 6)}.${clean.slice(6, 9)}-**`;
  }
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 3)}${'*'.repeat(Math.max(2, clean.length - 5))}${clean.slice(-2)}`;
}

function extractSuapIdentifiers(profile: Record<string, unknown>): {
  identifiers: string[];
  cpfMasked: string;
  matricula: string;
} {
  const vinculo =
    profile.vinculo && typeof profile.vinculo === 'object' ? (profile.vinculo as Record<string, unknown>) : null;
  const pessoaFisica =
    profile.pessoa_fisica && typeof profile.pessoa_fisica === 'object'
      ? (profile.pessoa_fisica as Record<string, unknown>)
      : null;

  const cpfRaw = profile.cpf ?? vinculo?.cpf ?? pessoaFisica?.cpf ?? '';
  const cpfDigits = normalizeDigits(typeof cpfRaw === 'string' || typeof cpfRaw === 'number' ? String(cpfRaw) : '');
  const matricula = normalizeIdentifier(
    profile.matricula ?? vinculo?.matricula ?? profile.identificacao ?? profile.username ?? '',
  );

  const candidates = [
    cpfDigits.length === 11 ? cpfDigits : '',
    normalizeIdentifier(profile.matricula),
    normalizeIdentifier(vinculo?.matricula),
    normalizeIdentifier(profile.identificacao),
    normalizeIdentifier(profile.username),
  ];

  const ids = Array.from(new Set(candidates.filter((id) => id.length >= 4 && id.length <= 20)));
  return {
    identifiers: ids,
    cpfMasked: cpfDigits.length === 11 ? maskIdentifier(cpfDigits) : '',
    matricula,
  };
}

type SupplierSuapSessionPayload = {
  scope: 'suap_supplier';
  identifiers: string[];
  nome: string;
  email: string;
  matricula: string;
  cpfMasked: string;
  exp: number;
};

async function deriveSupplierSessionSecret(signingSecret: string): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`imr-supplier-suap:${signingSecret}`),
  );
  return crypto.subtle.importKey('raw', keyMaterial, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signSupplierSession(
  signingSecret: string,
  payload: Omit<SupplierSuapSessionPayload, 'scope' | 'exp'>,
): Promise<string> {
  const full: SupplierSuapSessionPayload = {
    scope: 'suap_supplier',
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(full)));
  const key = await deriveSupplierSessionSecret(signingSecret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  return `${encoded}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifySupplierSession(
  signingSecret: string,
  sessionToken: string | undefined,
): Promise<SupplierSuapSessionPayload | null> {
  if (!sessionToken || !sessionToken.includes('.')) return null;
  const [encoded, sigPart] = sessionToken.split('.', 2);
  if (!encoded || !sigPart) return null;
  try {
    const key = await deriveSupplierSessionSecret(signingSecret);
    const ok = await crypto.subtle.verify('HMAC', key, fromBase64Url(sigPart), new TextEncoder().encode(encoded));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded))) as SupplierSuapSessionPayload;
    if (
      payload.scope !== 'suap_supplier'
      || !Array.isArray(payload.identifiers)
      || payload.identifiers.length === 0
      || !payload.exp
      || Date.now() > payload.exp
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function loadSupplierDashboard(
  serviceClient: ReturnType<typeof createClient>,
  identifiers: string[],
) {
  const { data: contratos, error: contratosError } = await serviceClient
    .from('imr_contratos')
    .select('id, org_id, campus_uasg, contrato_numero, objeto, fornecedor_nome, fornecedor_cnpj, dia_vencimento_mensal, ativo, fornecedor_cpfs_autorizados, org:orgs(id, name)')
    .eq('ativo', true)
    .overlaps('fornecedor_cpfs_autorizados', identifiers)
    .order('contrato_numero', { ascending: true });

  if (contratosError) throw contratosError;
  const contractList = (contratos || []) as Array<Record<string, unknown>>;
  if (contractList.length === 0) {
    return { contratos: [], competencias: [] };
  }

  const contractIds = contractList.map((c) => String(c.id));
  const { data: competencias, error: compError } = await serviceClient
    .from('imr_competencias')
    .select(`
      id, imr_contrato_id, ano, mes, prazo_entrega, status, submitted_at, submitted_by_name, submission_protocol,
      documentos:imr_competencia_documentos(id, obrigatorio, review_status, storage_path)
    `)
    .in('imr_contrato_id', contractIds)
    .order('ano', { ascending: false })
    .order('mes', { ascending: false });

  if (compError) throw compError;

  const contractById = new Map(contractList.map((c) => [String(c.id), c]));
  const mappedContratos = contractList.map((c) => {
    const org = Array.isArray(c.org) ? c.org[0] : c.org;
    return {
      id: c.id,
      contratoNumero: c.contrato_numero,
      objeto: c.objeto,
      fornecedorNome: c.fornecedor_nome,
      fornecedorCnpjMasked: maskCnpj(normalizeDigits(String(c.fornecedor_cnpj || ''))),
      orgNome: (org as Record<string, unknown> | null)?.name || 'IFRN',
      campusUasg: c.campus_uasg,
      diaVencimentoMensal: c.dia_vencimento_mensal,
    };
  });

  const mappedCompetencias = ((competencias || []) as Array<Record<string, unknown>>).map((comp) => {
    const c = contractById.get(String(comp.imr_contrato_id));
    const org = c ? (Array.isArray(c.org) ? c.org[0] : c.org) : null;
    const docs = Array.isArray(comp.documentos) ? (comp.documentos as Array<Record<string, unknown>>) : [];
    const totalDocs = docs.length;
    const uploadedDocs = docs.filter((d) => Boolean(d.storage_path) || d.review_status === 'nao_se_aplica').length;
    const approvedDocs = docs.filter((d) => d.review_status === 'aprovado' || d.review_status === 'nao_se_aplica').length;
    const rejectedDocs = docs.filter((d) => d.review_status === 'rejeitado').length;

    return {
      competenciaId: comp.id,
      contratoId: comp.imr_contrato_id,
      contratoNumero: c?.contrato_numero || '',
      objeto: c?.objeto || '',
      fornecedorNome: c?.fornecedor_nome || '',
      orgNome: (org as Record<string, unknown> | null)?.name || 'IFRN',
      ano: comp.ano,
      mes: comp.mes,
      prazoEntrega: comp.prazo_entrega,
      status: comp.status,
      submittedAt: comp.submitted_at,
      submissionProtocol: comp.submission_protocol,
      totalDocs,
      uploadedDocs,
      approvedDocs,
      rejectedDocs,
    };
  });

  return {
    contratos: mappedContratos,
    competencias: mappedCompetencias,
  };
}

function isAuthorizedByIdentifiers(
  allowedList: unknown,
  userIdentifiers: string[],
): boolean {
  if (!Array.isArray(allowedList) || userIdentifiers.length === 0) return false;
  const allowed = new Set(allowedList.map((entry) => normalizeIdentifier(entry)).filter(Boolean));
  return userIdentifiers.some((id) => allowed.has(id));
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Método não permitido.' }, 405);
  }

  try {
    const body = (await request.json()) as PortalAction;
    const supabaseUrl = requireEnv('SUPABASE_URL');
    const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const signingSecret = Deno.env.get('IMR_PORTAL_SIGNING_SECRET') || serviceKey;
    const serviceClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // -------------------------------------------------------------------------
    // Ação 1: Login do fornecedor via SUAP OAuth (autorizado por CPF ou matrícula)
    // -------------------------------------------------------------------------
    if (body.action === 'suap_login') {
      const code = String(body.code || '').trim();
      const redirectUri = String(body.redirectUri || '').trim();
      if (!code || !redirectUri) {
        return jsonResponse({ error: 'Parâmetros code e redirectUri são obrigatórios.' }, 400);
      }

      const defaultClientId = Deno.env.get('SUAP_CLIENT_ID') || 'Oe1jZhORICjEB840r23FR4P1OGQCInNqyNcCzLip';
      const devClientId = Deno.env.get('SUAP_DEV_CLIENT_ID') || '';
      const clientId = String(body.clientId || '').trim() || defaultClientId;
      const clientSecret =
        devClientId && clientId === devClientId
          ? Deno.env.get('SUAP_DEV_CLIENT_SECRET') || ''
          : Deno.env.get('SUAP_CLIENT_SECRET') || 'B2wQ8Ikaoj6DILy1RTpXgkfsEQcr81hqPK7gLitQWmIlYSYvNAKY2if1MrRL8pBhan56jM4qcTxKMdHRzN9iDkyFjWOqaNLz5ARrQsk2k3QSlLHnMzEX12I3yYz9OPRj';

      if (!clientSecret) {
        return jsonResponse({ error: 'Secret OAuth do SUAP não configurado para o client informado.' }, 500);
      }

      const tokenParams = new URLSearchParams();
      tokenParams.append('grant_type', 'authorization_code');
      tokenParams.append('code', code);
      tokenParams.append('redirect_uri', redirectUri);
      tokenParams.append('client_id', clientId);
      tokenParams.append('client_secret', clientSecret);

      const tokenRes = await fetch('https://suap.ifrn.edu.br/o/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams.toString(),
      });
      if (!tokenRes.ok) {
        const detail = await tokenRes.text().catch(() => '');
        return jsonResponse({ error: 'Falha ao validar código OAuth no SUAP.', details: detail.slice(0, 300) }, 400);
      }
      const tokenData = await tokenRes.json();
      const accessToken = String(tokenData?.access_token || '');
      if (!accessToken) {
        return jsonResponse({ error: 'Token de acesso do SUAP não retornado.' }, 400);
      }

      const profileRes = await fetch('https://suap.ifrn.edu.br/api/rh/meus-dados/', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!profileRes.ok) {
        return jsonResponse({ error: 'Não foi possível consultar seu perfil no SUAP.' }, 400);
      }
      const profileData = (await profileRes.json()) as Record<string, unknown>;
      const { identifiers, cpfMasked, matricula } = extractSuapIdentifiers(profileData);

      if (identifiers.length === 0) {
        console.warn('SUAP meus-dados sem CPF/matrícula. Chaves:', Object.keys(profileData));
        return jsonResponse({ error: 'O SUAP não retornou CPF nem matrícula para identificar sua conta.' }, 403);
      }

      const nome = String(
        profileData.nome_usual || profileData.nome || profileData.nome_completo || 'Responsável',
      ).trim().slice(0, 120);
      const email = String(
        profileData.email
        || profileData.email_secundario
        || profileData.email_institucional
        || profileData.email_preferencial
        || profileData.email_google
        || '',
      ).trim().toLowerCase().slice(0, 160);

      const dashboard = await loadSupplierDashboard(serviceClient, identifiers);
      if (dashboard.contratos.length === 0) {
        const label = [
          matricula ? `matrícula ${maskIdentifier(matricula)}` : '',
          cpfMasked ? `CPF ${cpfMasked}` : '',
        ].filter(Boolean).join(' / ');
        return jsonResponse({
          error: `Sua conta SUAP (${label || 'identificação autenticada'}) não está liberada em nenhum contrato ativo do módulo IMR. Solicite ao fiscal do contrato o cadastro do seu CPF ou matrícula SUAP.`,
        }, 403);
      }

      const supplierSession = await signSupplierSession(signingSecret, {
        identifiers,
        nome,
        email,
        matricula,
        cpfMasked,
      });

      return jsonResponse({
        supplierSession,
        supplier: { nome, email, matricula, cpfMasked },
        contratos: dashboard.contratos,
        competencias: dashboard.competencias,
      });
    }

    // -------------------------------------------------------------------------
    // Ação 2: Listar contratos e competências do fornecedor logado via SUAP
    // -------------------------------------------------------------------------
    if (body.action === 'list_my_competencias') {
      const supplierSession = await verifySupplierSession(signingSecret, body.supplierSession);
      if (!supplierSession) {
        return jsonResponse({ error: 'Sessão SUAP expirada. Entre novamente pelo SUAP.' }, 401);
      }
      const dashboard = await loadSupplierDashboard(serviceClient, supplierSession.identifiers);
      return jsonResponse({
        supplier: {
          nome: supplierSession.nome,
          email: supplierSession.email,
          matricula: supplierSession.matricula,
          cpfMasked: supplierSession.cpfMasked,
        },
        contratos: dashboard.contratos,
        competencias: dashboard.competencias,
      });
    }

    // -------------------------------------------------------------------------
    // Demais ações: operam sobre uma competência (via token revogável OU sessão SUAP)
    // -------------------------------------------------------------------------
    const rawToken = String('token' in body ? body.token || '' : '').trim();
    const rawCompId = String('competenciaId' in body ? body.competenciaId || '' : '').trim();
    const rawSupplierSession = 'supplierSession' in body ? body.supplierSession : undefined;
    const suapSession = rawSupplierSession ? await verifySupplierSession(signingSecret, rawSupplierSession) : null;

    const compSelect = `
      id, org_id, campus_uasg, imr_contrato_id, ano, mes, prazo_entrega, status,
      access_token_hash, token_expires_at, token_revoked_at, require_cnpj_check,
      submitted_at, submitted_by_name, submitted_by_email, submission_protocol,
      contrato:imr_contratos (
        id, contrato_numero, objeto, fornecedor_nome, fornecedor_cnpj, fornecedor_cpfs_autorizados, preposto_nome, preposto_email, ativo
      ),
      org:orgs (
        id, name, slug
      )
    `;

    let comp: Record<string, unknown> | null = null;
    let tokenHash = '';
    let accessViaSuap = false;

    if (rawCompId && !rawToken) {
      if (!suapSession) {
        return jsonResponse({ error: 'Sessão SUAP expirada. Entre novamente pelo SUAP.' }, 401);
      }
      const { data, error } = await serviceClient
        .from('imr_competencias')
        .select(compSelect)
        .eq('id', rawCompId)
        .maybeSingle();
      if (error) throw error;
      comp = data as Record<string, unknown> | null;
      if (!comp) {
        return jsonResponse({ error: 'Competência IMR não encontrada.' }, 404);
      }
      const compContrato = Array.isArray(comp.contrato) ? comp.contrato[0] : comp.contrato;
      if (!compContrato?.ativo || !isAuthorizedByIdentifiers(compContrato?.fornecedor_cpfs_autorizados, suapSession.identifiers)) {
        return jsonResponse({ error: 'Seu CPF/matrícula SUAP não está autorizado a acessar este contrato.' }, 403);
      }
      accessViaSuap = true;
    } else {
      if (!rawToken || rawToken.length < 24) {
        return jsonResponse({ error: 'Link de entrega inválido.' }, 400);
      }
      tokenHash = await sha256Hex(rawToken);
      const { data, error } = await serviceClient
        .from('imr_competencias')
        .select(compSelect)
        .eq('access_token_hash', tokenHash)
        .maybeSingle();
      if (error) throw error;
      comp = data as Record<string, unknown> | null;
      if (!comp) {
        return jsonResponse({ error: 'Este link não foi encontrado ou foi substituído por um novo.' }, 404);
      }
      if (comp.token_revoked_at) {
        return jsonResponse({ error: 'Este link foi revogado pelo fiscal do contrato.' }, 403);
      }
      if (comp.token_expires_at && new Date(String(comp.token_expires_at)).getTime() < Date.now()) {
        return jsonResponse({ error: 'Este link expirou. Solicite um novo link ao fiscal do contrato.' }, 403);
      }
      const compContrato = Array.isArray(comp.contrato) ? comp.contrato[0] : comp.contrato;
      if (suapSession && compContrato?.ativo && isAuthorizedByIdentifiers(compContrato?.fornecedor_cpfs_autorizados, suapSession.identifiers)) {
        accessViaSuap = true;
      }
    }

    const contrato = Array.isArray(comp.contrato) ? comp.contrato[0] : comp.contrato;
    const org = Array.isArray(comp.org) ? comp.org[0] : comp.org;
    const expectedCnpj = normalizeDigits(contrato?.fornecedor_cnpj);
    const requiresCnpjVerification = Boolean(comp.require_cnpj_check && expectedCnpj.length === 14);
    const suapLoginAllowed = Array.isArray(contrato?.fornecedor_cpfs_autorizados) && contrato.fornecedor_cpfs_autorizados.length > 0;

    const portalSummary = {
      competenciaId: comp.id,
      ano: comp.ano,
      mes: comp.mes,
      prazoEntrega: comp.prazo_entrega,
      status: comp.status,
      contratoNumero: contrato?.contrato_numero || '',
      objeto: contrato?.objeto || '',
      fornecedorNome: contrato?.fornecedor_nome || '',
      fornecedorCnpjMasked: maskCnpj(expectedCnpj),
      orgNome: org?.name || 'IFRN',
      campusUasg: comp.campus_uasg,
      submittedAt: comp.submitted_at,
      submittedByName: comp.submitted_by_name,
      submissionProtocol: comp.submission_protocol,
      suapLoginAllowed,
    };

    const loadDocs = async () => {
      const { data: docs, error: docsError } = await serviceClient
        .from('imr_competencia_documentos')
        .select('*')
        .eq('competencia_id', comp!.id)
        .order('sort_order', { ascending: true });
      if (docsError) throw docsError;
      return (docs || []) as Array<Record<string, unknown>>;
    };

    // Ao desfazer "já enviado em outro item", volta a configuração de anexo do item padrão do contrato.
    const resolveAnexarNoSuapOriginal = async (doc: Record<string, unknown>): Promise<boolean> => {
      if (!doc.item_padrao_id) return true;
      const { data } = await serviceClient
        .from('imr_contrato_itens_padrao')
        .select('anexar_no_suap')
        .eq('id', doc.item_padrao_id)
        .maybeSingle();
      return data ? Boolean(data.anexar_no_suap) : true;
    };

    if (body.action === 'get_portal') {
      if (accessViaSuap && suapSession) {
        const docs = await loadDocs();
        return jsonResponse({
          verified: true,
          authMode: 'suap',
          requiresCnpjVerification,
          sender: { name: suapSession.nome, email: suapSession.email },
          portal: portalSummary,
          documentos: docs.map(mapPublicDoc),
        });
      }

      if (requiresCnpjVerification) {
        const session = await verifyPortalSession(signingSecret, String(comp.id), tokenHash, body.portalSession);
        if (!session) {
          return jsonResponse({
            verified: false,
            requiresCnpjVerification: true,
            portal: portalSummary,
            documentos: [],
          });
        }
        const docs = await loadDocs();
        return jsonResponse({
          verified: true,
          authMode: 'cnpj',
          requiresCnpjVerification: true,
          sender: { name: session.senderName, email: session.senderEmail },
          portal: portalSummary,
          documentos: docs.map(mapPublicDoc),
        });
      }

      const docs = await loadDocs();
      return jsonResponse({
        verified: true,
        authMode: 'token',
        requiresCnpjVerification: false,
        portal: portalSummary,
        documentos: docs.map(mapPublicDoc),
      });
    }

    if (body.action === 'verify_access') {
      const senderName = String(body.senderName || '').trim().slice(0, 120);
      const senderEmail = String(body.senderEmail || '').trim().toLowerCase().slice(0, 160);
      if (!senderName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
        return jsonResponse({ error: 'Informe o nome completo e um e-mail válido do responsável pelo envio.' }, 400);
      }

      if (requiresCnpjVerification) {
        const informedCnpj = normalizeDigits(body.cnpj);
        if (informedCnpj.length !== 14 || !constantTimeEqual(informedCnpj, expectedCnpj)) {
          return jsonResponse({ error: 'CNPJ não confere com a empresa contratada.' }, 403);
        }
      }

      const portalSession = await signPortalSession(signingSecret, String(comp.id), tokenHash, {
        compId: String(comp.id),
        senderName,
        senderEmail,
      });
      const docs = await loadDocs();
      return jsonResponse({
        verified: true,
        authMode: 'cnpj',
        requiresCnpjVerification,
        portalSession,
        sender: { name: senderName, email: senderEmail },
        portal: portalSummary,
        documentos: docs.map(mapPublicDoc),
      });
    }

    // Demais ações exigem sessão SUAP autorizada OU sessão validada por CNPJ.
    let activeSenderName = String('senderName' in body ? body.senderName || '' : '').trim().slice(0, 120);
    let activeSenderEmail = String('senderEmail' in body ? body.senderEmail || '' : '').trim().toLowerCase().slice(0, 160);

    if (accessViaSuap && suapSession) {
      activeSenderName = suapSession.nome;
      activeSenderEmail = suapSession.email;
    } else if (requiresCnpjVerification) {
      const session = await verifyPortalSession(signingSecret, String(comp.id), tokenHash, body.portalSession);
      if (!session) {
        return jsonResponse({ error: 'Sessão de envio expirada. Confirme novamente o CNPJ ou entre pelo SUAP.' }, 401);
      }
      activeSenderName = session.senderName;
      activeSenderEmail = session.senderEmail;
    }

    if (body.action === 'get_download_url') {
      const docId = String(body.documentoId || '').trim();
      const { data: doc, error } = await serviceClient
        .from('imr_competencia_documentos')
        .select('id, storage_path')
        .eq('id', docId)
        .eq('competencia_id', comp.id)
        .maybeSingle();
      if (error) throw error;
      if (!doc?.storage_path) {
        return jsonResponse({ error: 'Arquivo ainda não enviado.' }, 404);
      }
      const { data: signed, error: signErr } = await serviceClient.storage
        .from('imr-fornecedor-docs')
        .createSignedUrl(doc.storage_path, 60);
      if (signErr || !signed?.signedUrl) {
        return jsonResponse({ error: 'Não foi possível gerar o link temporário do arquivo.' }, 500);
      }
      return jsonResponse({ signedUrl: signed.signedUrl });
    }

    if (['anexado_suap', 'concluido'].includes(comp.status)) {
      return jsonResponse({ error: 'Esta competência já foi concluída e bloqueada para novos envios.' }, 409);
    }

    if (body.action === 'create_upload_url') {
      const docId = String(body.documentoId || '').trim();
      const { data: doc, error } = await serviceClient
        .from('imr_competencia_documentos')
        .select('id, formatos_aceitos, review_status')
        .eq('id', docId)
        .eq('competencia_id', comp.id)
        .maybeSingle();
      if (error) throw error;
      if (!doc) return jsonResponse({ error: 'Documento não encontrado nesta competência.' }, 404);
      if (doc.review_status === 'aprovado' || doc.review_status === 'nao_se_aplica') {
        return jsonResponse({ error: 'Este item já foi aprovado pelo fiscal e não pode ser alterado.' }, 409);
      }

      const spec = validateFileSpec(String(body.fileName || ''), body.mimeType, body.byteSize, doc.formatos_aceitos);
      if (!spec.ok) return jsonResponse({ error: spec.error }, 400);

      const storagePath = `${comp.org_id}/${comp.imr_contrato_id}/${comp.id}/${doc.id}/${crypto.randomUUID()}.${spec.ext}`;
      const { data: uploadData, error: uploadError } = await serviceClient.storage
        .from('imr-fornecedor-docs')
        .createSignedUploadUrl(storagePath);

      if (uploadError || !uploadData?.signedUrl) {
        throw uploadError || new Error('Falha ao criar URL de upload.');
      }

      return jsonResponse({
        signedUrl: uploadData.signedUrl,
        token: uploadData.token,
        path: storagePath,
        normalizedMimeType: spec.normalizedMime,
        cleanFileName: spec.cleanName,
      });
    }

    if (body.action === 'confirm_upload') {
      const docId = String(body.documentoId || '').trim();
      const storagePath = String(body.storagePath || '').trim();
      const expectedPrefix = `${comp.org_id}/${comp.imr_contrato_id}/${comp.id}/${docId}/`;

      if (!storagePath.startsWith(expectedPrefix)) {
        return jsonResponse({ error: 'Caminho de arquivo inválido.' }, 400);
      }

      const { data: doc, error: docErr } = await serviceClient
        .from('imr_competencia_documentos')
        .select('*')
        .eq('id', docId)
        .eq('competencia_id', comp.id)
        .maybeSingle();
      if (docErr) throw docErr;
      if (!doc) return jsonResponse({ error: 'Documento não encontrado.' }, 404);
      if (doc.review_status === 'aprovado' || doc.review_status === 'nao_se_aplica') {
        return jsonResponse({ error: 'Este item já foi aprovado pelo fiscal.' }, 409);
      }

      const spec = validateFileSpec(String(body.fileName || ''), body.mimeType, body.byteSize, doc.formatos_aceitos);
      if (!spec.ok) return jsonResponse({ error: spec.error }, 400);

      // Valida existência real do objeto e assinatura dos primeiros bytes via Range request
      const { data: signedRead, error: signedErr } = await serviceClient.storage
        .from('imr-fornecedor-docs')
        .createSignedUrl(storagePath, 60);
      if (signedErr || !signedRead?.signedUrl) {
        return jsonResponse({ error: 'Arquivo enviado não encontrado no repositório.' }, 400);
      }

      const probe = await fetch(signedRead.signedUrl, {
        headers: { Range: 'bytes=0-4095' },
      });
      if (!probe.ok && probe.status !== 206) {
        return jsonResponse({ error: 'Não foi possível validar o arquivo enviado.' }, 400);
      }
      const headBytes = new Uint8Array(await probe.arrayBuffer());
      if (!checkMagicBytes(spec.ext, headBytes)) {
        await serviceClient.storage.from('imr-fornecedor-docs').remove([storagePath]).catch(() => undefined);
        return jsonResponse({ error: `O conteúdo do arquivo não corresponde a um ${spec.ext.toUpperCase()} válido.` }, 400);
      }

      const contentRange = probe.headers.get('content-range') || '';
      const totalMatch = contentRange.match(/\/(\d+)$/);
      const measuredSize = totalMatch
        ? Number(totalMatch[1])
        : Number(probe.headers.get('content-length') || body.byteSize || 0);
      const finalByteSize = Math.min(MAX_FILE_BYTES, Math.max(1, measuredSize || Number(body.byteSize || 1)));

      const nextVersion = Number(doc.version_number || 0) + 1;
      const anexarNoSuap = doc.enviado_em_documento_id ? await resolveAnexarNoSuapOriginal(doc) : Boolean(doc.anexar_no_suap);
      const nextSuapStatus = anexarNoSuap ? 'pendente' : 'nao_aplicavel';

      const { data: updatedDoc, error: updateErr } = await serviceClient
        .from('imr_competencia_documentos')
        .update({
          file_name: spec.cleanName,
          mime_type: spec.normalizedMime,
          byte_size: finalByteSize,
          storage_path: storagePath,
          sha256: typeof body.sha256 === 'string' ? body.sha256.slice(0, 64) : null,
          version_number: nextVersion,
          uploaded_at: new Date().toISOString(),
          uploaded_by_name: activeSenderName || null,
          uploaded_by_email: activeSenderEmail || null,
          suap_pdf_storage_path: null,
          suap_pdf_file_name: null,
          suap_pdf_byte_size: null,
          review_status: 'enviado',
          review_note: null,
          enviado_em_documento_id: null,
          anexar_no_suap: anexarNoSuap,
          suap_upload_status: nextSuapStatus,
          suap_upload_error: null,
        })
        .eq('id', doc.id)
        .select('*')
        .single();

      if (updateErr) throw updateErr;

      const allDocs = await loadDocs();
      const nextCompStatus = computeNextCompStatus(allDocs, comp.status);
      if (nextCompStatus !== comp.status) {
        await serviceClient
          .from('imr_competencias')
          .update({ status: nextCompStatus })
          .eq('id', comp.id);
      }

      await serviceClient.from('imr_documento_eventos').insert({
        competencia_id: comp.id,
        documento_id: doc.id,
        event_type: 'fornecedor_envio',
        actor_type: 'fornecedor',
        actor_name: activeSenderName || null,
        actor_email: activeSenderEmail || null,
        payload: {
          file_name: spec.cleanName,
          byte_size: finalByteSize,
          version_number: nextVersion,
        },
      });

      return jsonResponse({
        documento: mapPublicDoc(updatedDoc),
        status: nextCompStatus,
      });
    }

    if (body.action === 'mark_sent_in_other') {
      const docId = String(body.documentoId || '').trim();
      const targetId = body.enviadoEmDocumentoId ? String(body.enviadoEmDocumentoId).trim() : '';
      const allDocs = await loadDocs();
      const doc = allDocs.find((d) => d.id === docId);
      if (!doc) return jsonResponse({ error: 'Documento não encontrado nesta competência.' }, 404);
      if (doc.review_status === 'aprovado' || doc.review_status === 'nao_se_aplica') {
        return jsonResponse({ error: 'Este item já foi aprovado pelo fiscal e não pode ser alterado.' }, 409);
      }

      let updatePatch: Record<string, unknown>;
      if (targetId) {
        if (targetId === docId) {
          return jsonResponse({ error: 'Escolha um item diferente deste.' }, 400);
        }
        const target = allDocs.find((d) => d.id === targetId);
        if (!target) return jsonResponse({ error: 'Item de referência não encontrado nesta competência.' }, 404);
        if (target.enviado_em_documento_id || !target.storage_path) {
          return jsonResponse({ error: 'O item escolhido precisa ter um arquivo anexado.' }, 400);
        }
        if (allDocs.some((d) => d.enviado_em_documento_id === docId)) {
          return jsonResponse({ error: 'O arquivo deste item já é usado por outro item e não pode ser removido.' }, 409);
        }
        updatePatch = {
          enviado_em_documento_id: targetId,
          file_name: null,
          mime_type: null,
          byte_size: null,
          storage_path: null,
          sha256: null,
          suap_pdf_storage_path: null,
          suap_pdf_file_name: null,
          suap_pdf_byte_size: null,
          uploaded_at: new Date().toISOString(),
          uploaded_by_name: activeSenderName || null,
          uploaded_by_email: activeSenderEmail || null,
          review_status: 'enviado',
          review_note: null,
          // Sem arquivo próprio: o anexo ao SUAP sai pelo item de referência.
          anexar_no_suap: false,
          suap_upload_status: 'nao_aplicavel',
          suap_upload_error: null,
        };
      } else {
        if (!doc.enviado_em_documento_id) {
          return jsonResponse({ documento: mapPublicDoc(doc), status: comp.status });
        }
        const anexarOriginal = await resolveAnexarNoSuapOriginal(doc);
        updatePatch = {
          enviado_em_documento_id: null,
          uploaded_at: null,
          uploaded_by_name: null,
          uploaded_by_email: null,
          review_status: 'pendente',
          review_note: null,
          anexar_no_suap: anexarOriginal,
          suap_upload_status: anexarOriginal ? 'pendente' : 'nao_aplicavel',
        };
      }

      const { data: updatedDoc, error: updateErr } = await serviceClient
        .from('imr_competencia_documentos')
        .update(updatePatch)
        .eq('id', docId)
        .eq('competencia_id', comp.id)
        .select('*')
        .single();
      if (updateErr) throw updateErr;

      const refreshed = allDocs.map((d) => (d.id === docId ? (updatedDoc as Record<string, unknown>) : d));
      const nextCompStatus = computeNextCompStatus(refreshed, comp.status);
      if (nextCompStatus !== comp.status) {
        await serviceClient.from('imr_competencias').update({ status: nextCompStatus }).eq('id', comp.id);
      }

      await serviceClient.from('imr_documento_eventos').insert({
        competencia_id: comp.id,
        documento_id: docId,
        event_type: 'fornecedor_envio',
        actor_type: 'fornecedor',
        actor_name: activeSenderName || null,
        actor_email: activeSenderEmail || null,
        payload: targetId
          ? { enviado_em_documento_id: targetId, enviado_em_titulo: allDocs.find((d) => d.id === targetId)?.titulo ?? null }
          : { enviado_em_documento_id: null },
      });

      return jsonResponse({ documento: mapPublicDoc(updatedDoc as Record<string, unknown>), status: nextCompStatus });
    }

    if (body.action === 'finalize_submission') {
      if (!activeSenderName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(activeSenderEmail)) {
        return jsonResponse({ error: 'Informe nome e e-mail do responsável antes de concluir.' }, 400);
      }
      const allDocs = await loadDocs();
      const pendingRequired = allDocs.filter(
        (d) => !['enviado', 'aprovado', 'nao_se_aplica'].includes(String(d.review_status)),
      );
      if (pendingRequired.length > 0) {
        const titulos = pendingRequired.map((d) => String(d.titulo || '')).filter(Boolean).join(', ');
        return jsonResponse(
          {
            error: `Ainda falta enviar ${pendingRequired.length} item(ns): ${titulos}.`,
          },
          400,
        );
      }

      const randomSuffix = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
      const protocol = `IMR-${comp.ano}${String(comp.mes).padStart(2, '0')}-${randomSuffix}`;
      const submittedAt = new Date().toISOString();
      const nextStatus = computeNextCompStatus(allDocs, comp.status);

      const { error: compUpdateErr } = await serviceClient
        .from('imr_competencias')
        .update({
          submitted_at: submittedAt,
          submitted_by_name: activeSenderName,
          submitted_by_email: activeSenderEmail,
          submission_protocol: protocol,
          status: nextStatus === 'aguardando_fornecedor' ? 'em_conferencia' : nextStatus,
        })
        .eq('id', comp.id);
      if (compUpdateErr) throw compUpdateErr;

      await serviceClient.from('imr_documento_eventos').insert({
        competencia_id: comp.id,
        documento_id: null,
        event_type: 'fornecedor_concluiu',
        actor_type: 'fornecedor',
        actor_name: activeSenderName,
        actor_email: activeSenderEmail,
        payload: {
          protocol,
          total_documentos: allDocs.length,
        },
      });

      return jsonResponse({
        protocol,
        submittedAt,
        status: nextStatus === 'aguardando_fornecedor' ? 'em_conferencia' : nextStatus,
      });
    }

    return jsonResponse({ error: 'Ação desconhecida.' }, 400);
  } catch (error) {
    console.error('[fornecedor-imr-portal] Erro:', error);
    return jsonResponse(
      { error: error instanceof Error ? error.message : 'Erro interno ao processar o portal do fornecedor.' },
      500,
    );
  }
});
