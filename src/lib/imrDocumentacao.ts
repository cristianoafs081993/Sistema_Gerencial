export type ImrFormatoAceito = 'pdf' | 'planilha' | 'ambos';

export type ImrPlanilhaAcaoSuap = 'converter_pdf' | 'somente_conferencia' | 'enviar_original';

export type ImrReviewStatus = 'pendente' | 'enviado' | 'aprovado' | 'rejeitado' | 'nao_se_aplica';

export type ImrSuapUploadStatus = 'nao_aplicavel' | 'pendente' | 'na_fila' | 'anexado' | 'erro';

export type ImrCompetenciaStatus =
  | 'aguardando_fornecedor'
  | 'em_conferencia'
  | 'com_pendencias'
  | 'pronto_suap'
  | 'anexando_suap'
  | 'anexado_suap'
  | 'concluido';

export type ImrPresetKey = 'demo' | 'servicos_continuados' | 'em_branco';

export interface ImrItemPadraoInput {
  id?: string;
  sort_order: number;
  titulo: string;
  instrucoes: string;
  formatos_aceitos: ImrFormatoAceito;
  obrigatorio: boolean;
  anexar_no_suap: boolean;
  planilha_acao_suap: ImrPlanilhaAcaoSuap;
  suap_tipo_conferencia: string;
  suap_tipo_documento: string;
  suap_assunto_template: string;
  ativo: boolean;
}

export interface ImrItemPadrao extends ImrItemPadraoInput {
  id: string;
  imr_contrato_id: string;
  created_at?: string;
  updated_at?: string;
}

export interface ImrContrato {
  id: string;
  org_id: string;
  campus_uasg: string;
  contrato_api_id: string | null;
  contrato_numero: string;
  objeto: string;
  fornecedor_nome: string;
  fornecedor_cnpj: string;
  fornecedor_cpfs_autorizados?: string[];
  preposto_nome: string;
  preposto_email: string;
  dia_vencimento_mensal: number;
  suap_processo_padrao: string;
  suap_processo_id_padrao: string;
  ativo: boolean;
  created_at?: string;
  updated_at?: string;
  itens?: ImrItemPadrao[];
}

/** Modelo de checklist reutilizável (por campus). Contratos recebem uma cópia dos itens. */
export interface ImrChecklistModeloItem {
  id: string;
  modelo_id: string;
  sort_order: number;
  titulo: string;
  anexar_no_suap: boolean;
  suap_tipo_conferencia: string;
  suap_tipo_documento: string;
  suap_assunto_template: string;
}

export interface ImrChecklistModelo {
  id: string;
  org_id: string;
  campus_uasg: string;
  nome: string;
  padrao: boolean;
  created_at?: string;
  updated_at?: string;
  itens?: ImrChecklistModeloItem[];
}

/** Converte os itens de um modelo em linhas novas de checklist de contrato (sem id: são cópias). */
export function checklistModeloToItems(modelo: Pick<ImrChecklistModelo, 'itens'>): ImrItemPadraoInput[] {
  return (modelo.itens || [])
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((item, idx) => ({
      sort_order: idx + 1,
      titulo: item.titulo,
      instrucoes: '',
      formatos_aceitos: 'ambos',
      obrigatorio: true,
      anexar_no_suap: item.anexar_no_suap,
      planilha_acao_suap: 'converter_pdf',
      suap_tipo_conferencia: item.suap_tipo_conferencia,
      suap_tipo_documento: item.suap_tipo_documento,
      suap_assunto_template: item.suap_assunto_template,
      ativo: true,
    }));
}

export interface ImrCompetencia {
  id: string;
  org_id: string;
  campus_uasg: string;
  imr_contrato_id: string;
  ano: number;
  mes: number;
  prazo_entrega: string | null;
  status: ImrCompetenciaStatus;
  suap_processo_numero: string;
  suap_processo_id: string;
  access_token_hash: string | null;
  token_expires_at: string | null;
  token_revoked_at: string | null;
  require_cnpj_check: boolean;
  submitted_at: string | null;
  submitted_by_name: string | null;
  submitted_by_email: string | null;
  submission_protocol: string | null;
  observacoes_fiscais: string;
  created_at?: string;
  updated_at?: string;
  contrato?: ImrContrato;
  documentos?: ImrCompetenciaDocumento[];
}

export interface ImrCompetenciaDocumento {
  id: string;
  competencia_id: string;
  item_padrao_id: string | null;
  sort_order: number;
  titulo: string;
  instrucoes: string;
  formatos_aceitos: ImrFormatoAceito;
  obrigatorio: boolean;
  anexar_no_suap: boolean;
  planilha_acao_suap: ImrPlanilhaAcaoSuap;
  suap_tipo_conferencia: string;
  suap_tipo_documento: string;
  suap_assunto: string;
  file_name: string | null;
  mime_type: string | null;
  byte_size: number | null;
  storage_path: string | null;
  sha256: string | null;
  version_number: number;
  uploaded_at: string | null;
  uploaded_by_name: string | null;
  uploaded_by_email: string | null;
  suap_pdf_storage_path: string | null;
  suap_pdf_file_name: string | null;
  suap_pdf_byte_size: number | null;
  review_status: ImrReviewStatus;
  review_note: string | null;
  /** Fornecedor indicou que o documento deste item está no arquivo de outro item. */
  enviado_em_documento_id?: string | null;
  reviewed_by: string | null;
  reviewed_by_email: string | null;
  reviewed_at: string | null;
  suap_upload_status: ImrSuapUploadStatus;
  suap_uploaded_at: string | null;
  suap_uploaded_by: string | null;
  suap_document_id: string | null;
  suap_upload_error: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ImrDocumentoEvento {
  id: string;
  competencia_id: string;
  documento_id: string | null;
  event_type:
    | 'link_gerado'
    | 'link_revogado'
    | 'fornecedor_envio'
    | 'fornecedor_concluiu'
    | 'fiscal_aprovou'
    | 'fiscal_rejeitou'
    | 'fiscal_nao_aplica'
    | 'suap_fila_iniciada'
    | 'suap_anexado'
    | 'suap_erro'
    | 'notificacao_email';
  actor_type: 'fiscal' | 'fornecedor' | 'extensao' | 'sistema';
  actor_name: string | null;
  actor_email: string | null;
  actor_user_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface ImrSuapUploadBatch {
  id: string;
  org_id: string;
  campus_uasg: string;
  competencia_id: string;
  requested_by: string;
  suap_processo_id: string;
  suap_processo_key: string;
  suap_processo_numero: string;
  document_ids: string[];
  auto_advance_step1: boolean;
  status: 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
  open_requested: boolean;
  opened_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export const IMR_MAX_FILE_BYTES = 40 * 1024 * 1024;

export const IMR_ALLOWED_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
};

export const IMR_SPREADSHEET_EXTENSIONS = new Set(['xlsx', 'xls', 'csv', 'ods']);

export const IMR_SUAP_TIPO_DOCUMENTO_SUGESTOES = [
  'Documentação Complementar',
  'Folha de Pagamento',
  'Certidão',
  'Comprovante',
  'Relatório',
  'Planilha',
  'Nota Fiscal',
  'Outros',
];

export const IMR_SUAP_TIPO_CONFERENCIA_SUGESTOES = [
  'Cópia Simples',
  'Documento Original',
  'Cópia Autenticada Administrativamente',
  'Cópia Autenticada por Cartório',
];

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const IMR_CHECKLIST_PRESETS: Record<
  ImrPresetKey,
  { label: string; description: string; items: Omit<ImrItemPadraoInput, 'sort_order'>[] }
> = {
  demo: {
    label: 'Serviços com Mão de Obra Exclusiva (DEMO)',
    description: 'Checklist completo de obrigações trabalhistas, previdenciárias, medição e relatório mensal.',
    items: [
      {
        titulo: 'Folha de Pagamento Analítica',
        instrucoes: 'Folha analítica da competência discriminando os colaboradores alocados no contrato.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Folha de Pagamento',
        suap_assunto_template: 'Folha de Pagamento - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Comprovante de Pagamento de Salários',
        instrucoes: 'Comprovantes bancários ou relação autenticada de quitação dos salários do mês.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Comprovante',
        suap_assunto_template: 'Comprovante de Salários - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Guia e Comprovante FGTS Digital',
        instrucoes: 'Guia do FGTS Digital com detalhe dos trabalhadores e respectivo comprovante de recolhimento.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Comprovante',
        suap_assunto_template: 'FGTS Digital - {competencia}',
        ativo: true,
      },
      {
        titulo: 'DCTFWeb, DARF Previdenciário (INSS) e Comprovante',
        instrucoes: 'Recibo DCTFWeb, DARF emitido e comprovante bancário de pagamento do INSS.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Comprovante',
        suap_assunto_template: 'INSS / DCTFWeb - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Vale-Transporte e Vale-Alimentação',
        instrucoes: 'Relação de entrega/recarga e comprovante de quitação dos benefícios.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Comprovante',
        suap_assunto_template: 'Benefícios (VT/VA) - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Folhas de Ponto / Frequência',
        instrucoes: 'Registros de ponto individuais assinados referentes ao mês de competência.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Documentação Complementar',
        suap_assunto_template: 'Folhas de Ponto - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Certidões de Regularidade Fiscal e Trabalhista',
        instrucoes: 'CND Federal/PGFN, CRF FGTS e CNDT atualizadas (podem ser consolidadas em um PDF).',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Certidão',
        suap_assunto_template: 'Certidões de Regularidade - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Planilha de Medição / Postos e Faturamento',
        instrucoes: 'Planilha (.xlsx/.ods/.csv) detalhando postos ocupados, faltas, substituições e valor mensal.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Planilha',
        suap_assunto_template: 'Planilha de Medição - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Relatório Mensal de Atividades e Ocorrências',
        instrucoes: 'Relatório descritivo da execução contratual emitido pelo preposto.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Relatório',
        suap_assunto_template: 'Relatório Mensal do Preposto - {competencia}',
        ativo: true,
      },
    ],
  },
  servicos_continuados: {
    label: 'Serviços Continuados (sem DEMO)',
    description: 'Checklist enxuto para serviços sem dedicação exclusiva de mão de obra.',
    items: [
      {
        titulo: 'Relatório Mensal de Execução dos Serviços',
        instrucoes: 'Relatório detalhando os atendimentos, chamados, entregas ou rotinas executadas no mês.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Relatório',
        suap_assunto_template: 'Relatório de Execução - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Planilha de Medição / Consumo',
        instrucoes: 'Planilha quantitativa ou de memória de cálculo dos serviços prestados no período.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Planilha',
        suap_assunto_template: 'Planilha de Medição - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Certidões de Regularidade Fiscal e Trabalhista',
        instrucoes: 'CND Federal/PGFN, CRF FGTS e CNDT válidas na data da emissão da fatura.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Certidão',
        suap_assunto_template: 'Certidões de Regularidade - {competencia}',
        ativo: true,
      },
      {
        titulo: 'Documentação Complementar',
        instrucoes: 'Ordens de serviço, termos de recebimento ou anexos adicionais do mês.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Documentação Complementar',
        suap_assunto_template: 'Documentação Complementar - {competencia}',
        ativo: true,
      },
    ],
  },
  em_branco: {
    label: 'Personalizado (em branco)',
    description: 'Monte manualmente cada linha de documento exigida pelo contrato.',
    items: [
      {
        titulo: 'Documentação Mensal',
        instrucoes: 'Envie o documento referente à competência solicitada.',
        formatos_aceitos: 'ambos',
        obrigatorio: true,
        anexar_no_suap: true,
        planilha_acao_suap: 'converter_pdf',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Documentação Complementar',
        suap_assunto_template: '{documento} - {competencia}',
        ativo: true,
      },
    ],
  },
};

export function formatCompetenciaLabel(ano: number, mes: number) {
  const safeMes = Math.min(12, Math.max(1, Math.trunc(mes)));
  const monthName = MONTH_NAMES[safeMes - 1] || String(safeMes).padStart(2, '0');
  const short = `${String(safeMes).padStart(2, '0')}/${ano}`;
  return {
    short,
    monthName,
    long: `${monthName}/${ano}`,
  };
}

export function defaultPrazoEntrega(ano: number, mes: number, diaVencimento = 5): string {
  const safeDay = Math.min(28, Math.max(1, Math.trunc(diaVencimento || 5)));
  const nextMonth = mes === 12 ? 1 : mes + 1;
  const nextYear = mes === 12 ? ano + 1 : ano;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function normalizeCnpjDigits(value: string | null | undefined): string {
  return String(value || '').replace(/\D/g, '').slice(0, 14);
}

export function formatCnpj(value: string | null | undefined): string {
  const digits = normalizeCnpjDigits(value);
  if (digits.length !== 14) return String(value || '').trim();
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function maskCnpj(value: string | null | undefined): string {
  const digits = normalizeCnpjDigits(value);
  if (digits.length !== 14) return '';
  return `${digits.slice(0, 2)}.***.***/${digits.slice(8, 12)}-**`;
}

export function normalizeSuapAccessIdentifier(value: string | null | undefined): string {
  return String(value || '').trim().replace(/[^0-9A-Za-z]/g, '').toLowerCase();
}

export function formatSuapAccessIdentifier(value: string | null | undefined): string {
  const clean = normalizeSuapAccessIdentifier(value);
  if (/^\d{11}$/.test(clean)) {
    return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6, 9)}-${clean.slice(9)}`;
  }
  return clean;
}

export function maskSuapAccessIdentifier(value: string | null | undefined): string {
  const clean = normalizeSuapAccessIdentifier(value);
  if (/^\d{11}$/.test(clean)) {
    return `***.${clean.slice(3, 6)}.${clean.slice(6, 9)}-**`;
  }
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 3)}${'*'.repeat(Math.max(2, clean.length - 5))}${clean.slice(-2)}`;
}

export function parseAuthorizedSuapIdentifiers(raw: string | null | undefined): {
  valid: string[];
  invalid: string[];
} {
  const tokens = String(raw || '')
    .split(/[\n,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const validSet = new Set<string>();
  const invalid: string[] = [];

  for (const token of tokens) {
    const normalized = normalizeSuapAccessIdentifier(token);
    if (normalized.length < 4 || normalized.length > 20) {
      invalid.push(token);
      continue;
    }
    validSet.add(normalized);
  }

  return {
    valid: Array.from(validSet),
    invalid,
  };
}

export function extractSuapIdentifiersFromProfile(profile: unknown): string[] {
  if (!profile || typeof profile !== 'object') return [];
  const root = profile as Record<string, unknown>;
  const vinculo = root.vinculo && typeof root.vinculo === 'object' ? (root.vinculo as Record<string, unknown>) : null;
  const pessoaFisica =
    root.pessoa_fisica && typeof root.pessoa_fisica === 'object'
      ? (root.pessoa_fisica as Record<string, unknown>)
      : null;

  const candidates = [
    root.cpf,
    vinculo?.cpf,
    pessoaFisica?.cpf,
    root.matricula,
    vinculo?.matricula,
    root.identificacao,
    root.username,
  ];

  const ids = new Set<string>();
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' && typeof candidate !== 'number') continue;
    const normalized = normalizeSuapAccessIdentifier(String(candidate));
    if (normalized.length >= 4 && normalized.length <= 20) {
      ids.add(normalized);
    }
  }
  return Array.from(ids);
}

export function normalizeSuapProcessKey(value: string | null | undefined): string {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 17 ? digits : '';
}

export function formatSuapProcessNumber(value: string | null | undefined): string {
  const digits = normalizeSuapProcessKey(value);
  if (!digits) return String(value || '').trim();
  return `${digits.slice(0, 5)}.${digits.slice(5, 11)}.${digits.slice(11, 15)}-${digits.slice(15)}`;
}

export function resolveSuapAssunto(
  template: string | null | undefined,
  context: {
    documento: string;
    competencia: string;
    contrato?: string;
    fornecedor?: string;
  },
): string {
  const base = String(template || '').trim() || '{documento} - {competencia}';
  const replaced = base
    .replace(/\{documento\}/gi, context.documento || '')
    .replace(/\{competencia\}/gi, context.competencia || '')
    .replace(/\{contrato\}/gi, context.contrato || '')
    .replace(/\{fornecedor\}/gi, context.fornecedor || '')
    .replace(/\s+/g, ' ')
    .trim();

  return (replaced || `${context.documento} - ${context.competencia}`).slice(0, 200);
}

export function getFileExtension(fileName: string | null | undefined): string {
  const match = String(fileName || '').trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

export function isPdfFile(fileName: string | null | undefined, mimeType?: string | null): boolean {
  const ext = getFileExtension(fileName);
  if (ext === 'pdf') return true;
  return String(mimeType || '').toLowerCase() === 'application/pdf';
}

export function isSpreadsheetFile(fileName: string | null | undefined, mimeType?: string | null): boolean {
  const ext = getFileExtension(fileName);
  if (IMR_SPREADSHEET_EXTENSIONS.has(ext)) return true;
  const mime = String(mimeType || '').toLowerCase();
  return (
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    || mime === 'application/vnd.ms-excel'
    || mime === 'text/csv'
    || mime === 'application/csv'
    || mime === 'application/vnd.oasis.opendocument.spreadsheet'
  );
}

export function validateImrUploadFile(
  fileName: string,
  mimeType: string | null | undefined,
  byteSize: number,
  formatosAceitos: ImrFormatoAceito,
):
  | { valid: true; extension: string; normalizedMimeType: string; kind: 'pdf' | 'planilha' }
  | { valid: false; error: string } {
  const ext = getFileExtension(fileName);
  const normalizedMime = IMR_ALLOWED_MIME_BY_EXT[ext];

  if (!ext || !normalizedMime) {
    return {
      valid: false,
      error: 'Formato não permitido. Envie PDF (.pdf) ou planilha (.xlsx, .xls, .csv, .ods).',
    };
  }

  if (!Number.isFinite(byteSize) || byteSize <= 0) {
    return { valid: false, error: 'O arquivo selecionado está vazio.' };
  }

  if (byteSize > IMR_MAX_FILE_BYTES) {
    return { valid: false, error: 'O arquivo ultrapassa o limite de 40 MB.' };
  }

  const kind: 'pdf' | 'planilha' = ext === 'pdf' ? 'pdf' : 'planilha';
  if (formatosAceitos === 'pdf' && kind !== 'pdf') {
    return { valid: false, error: 'Este item aceita apenas arquivos PDF (.pdf).' };
  }
  if (formatosAceitos === 'planilha' && kind !== 'planilha') {
    return { valid: false, error: 'Este item aceita apenas planilhas (.xlsx, .xls, .csv ou .ods).' };
  }

  const rawMime = String(mimeType || '').trim().toLowerCase();
  if (rawMime && rawMime !== 'application/octet-stream' && rawMime !== normalizedMime) {
    const csvAlias = ext === 'csv' && ['text/plain', 'application/csv', 'application/vnd.ms-excel'].includes(rawMime);
    const xlsAlias = ext === 'xls' && rawMime === 'application/excel';
    const pdfAlias = ext === 'pdf' && rawMime === 'application/x-pdf';
    if (!csvAlias && !xlsAlias && !pdfAlias) {
      return { valid: false, error: `O tipo MIME (${rawMime}) não corresponde à extensão .${ext}.` };
    }
  }

  return {
    valid: true,
    extension: ext,
    normalizedMimeType: normalizedMime,
    kind,
  };
}

export function shouldAttachDocumentToSuap(doc: Pick<
  ImrCompetenciaDocumento,
  'anexar_no_suap' | 'file_name' | 'mime_type' | 'planilha_acao_suap' | 'review_status'
> & Partial<Pick<ImrCompetenciaDocumento, 'enviado_em_documento_id'>>): boolean {
  if (!doc.anexar_no_suap) return false;
  if (doc.enviado_em_documento_id) return false;
  if (doc.review_status === 'nao_se_aplica') return false;
  if (doc.file_name && isSpreadsheetFile(doc.file_name, doc.mime_type) && doc.planilha_acao_suap === 'somente_conferencia') {
    return false;
  }
  return true;
}

export interface ImrCompetenciaSummary {
  total: number;
  obrigatorios: number;
  enviados: number;
  aprovados: number;
  rejeitados: number;
  pendentes: number;
  naoSeAplica: number;
  obrigatoriosAprovados: number;
  allRequiredApproved: boolean;
  anexaveisSuap: number;
  anexadosSuap: number;
  filaPendentesSuap: number;
  errosSuap: number;
}

export function computeCompetenciaSummary(docs: ImrCompetenciaDocumento[]): ImrCompetenciaSummary {
  let obrigatorios = 0;
  let enviados = 0;
  let aprovados = 0;
  let rejeitados = 0;
  let pendentes = 0;
  let naoSeAplica = 0;
  let obrigatoriosAprovados = 0;
  let anexaveisSuap = 0;
  let anexadosSuap = 0;
  let filaPendentesSuap = 0;
  let errosSuap = 0;

  for (const doc of docs) {
    if (doc.obrigatorio) obrigatorios += 1;

    switch (doc.review_status) {
      case 'aprovado':
        aprovados += 1;
        enviados += 1;
        if (doc.obrigatorio) obrigatoriosAprovados += 1;
        break;
      case 'nao_se_aplica':
        naoSeAplica += 1;
        if (doc.obrigatorio) obrigatoriosAprovados += 1;
        break;
      case 'rejeitado':
        rejeitados += 1;
        if (doc.storage_path) enviados += 1;
        break;
      case 'enviado':
        enviados += 1;
        break;
      default:
        pendentes += 1;
        break;
    }

    if (shouldAttachDocumentToSuap(doc)) {
      anexaveisSuap += 1;
      if (doc.suap_upload_status === 'anexado') {
        anexadosSuap += 1;
      } else {
        if (doc.suap_upload_status === 'erro') errosSuap += 1;
        if (doc.review_status === 'aprovado') filaPendentesSuap += 1;
      }
    }
  }

  const hasAnyRelevantDoc = docs.some((doc) => doc.review_status !== 'nao_se_aplica');
  const allRequiredApproved =
    docs.length > 0
    && hasAnyRelevantDoc
    && (obrigatorios === 0 ? aprovados > 0 : obrigatoriosAprovados === obrigatorios);

  return {
    total: docs.length,
    obrigatorios,
    enviados,
    aprovados,
    rejeitados,
    pendentes,
    naoSeAplica,
    obrigatoriosAprovados,
    allRequiredApproved,
    anexaveisSuap,
    anexadosSuap,
    filaPendentesSuap,
    errosSuap,
  };
}

export function deriveCompetenciaStatus(
  docs: ImrCompetenciaDocumento[],
  currentStatus: ImrCompetenciaStatus,
): ImrCompetenciaStatus {
  const summary = computeCompetenciaSummary(docs);
  if (summary.rejeitados > 0) return 'com_pendencias';

  const hasAwaitingReview = docs.some((doc) => doc.review_status === 'enviado');
  if (hasAwaitingReview) return 'em_conferencia';

  if (summary.allRequiredApproved) {
    if (summary.anexaveisSuap > 0 && summary.anexadosSuap >= summary.anexaveisSuap) {
      return currentStatus === 'concluido' ? 'concluido' : 'anexado_suap';
    }
    if (currentStatus === 'anexando_suap') return 'anexando_suap';
    return 'pronto_suap';
  }

  if (summary.aprovados > 0 || summary.enviados > 0) {
    return 'em_conferencia';
  }

  return 'aguardando_fornecedor';
}

export function buildSuapQueueDocumentIds(docs: ImrCompetenciaDocumento[]): string[] {
  return docs
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .filter((doc) => (
      doc.review_status === 'aprovado'
      && Boolean(doc.storage_path)
      && shouldAttachDocumentToSuap(doc)
      && doc.suap_upload_status !== 'anexado'
    ))
    .map((doc) => doc.id);
}

export function generateSecurePortalToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}
