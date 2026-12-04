import type {
  ImrCompetenciaStatus,
  ImrFormatoAceito,
  ImrPlanilhaAcaoSuap,
  ImrReviewStatus,
  ImrSuapUploadStatus,
} from '@/lib/imrDocumentacao';

export type BadgeTone = 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

export const COMPETENCIA_STATUS_META: Record<
  ImrCompetenciaStatus,
  { label: string; variant: BadgeTone }
> = {
  aguardando_fornecedor: { label: 'Aguardando fornecedor', variant: 'secondary' },
  em_conferencia: { label: 'Em conferência', variant: 'info' },
  com_pendencias: { label: 'Com pendências', variant: 'warning' },
  pronto_suap: { label: 'Pronta para SUAP', variant: 'brand' },
  anexando_suap: { label: 'Anexando no SUAP', variant: 'info' },
  anexado_suap: { label: 'Anexada no SUAP', variant: 'success' },
  concluido: { label: 'Concluída', variant: 'success' },
};

export const REVIEW_STATUS_META: Record<
  ImrReviewStatus,
  { label: string; variant: BadgeTone }
> = {
  pendente: { label: 'Pendente', variant: 'secondary' },
  enviado: { label: 'Enviado', variant: 'info' },
  aprovado: { label: 'OK (Aprovado)', variant: 'success' },
  rejeitado: { label: 'Ajuste solicitado', variant: 'danger' },
  nao_se_aplica: { label: 'Não se aplica', variant: 'outline' },
};

export const SUAP_UPLOAD_STATUS_META: Record<
  ImrSuapUploadStatus,
  { label: string; variant: BadgeTone }
> = {
  nao_aplicavel: { label: 'Somente conferência', variant: 'outline' },
  pendente: { label: 'Aguardando', variant: 'secondary' },
  na_fila: { label: 'Na fila', variant: 'info' },
  anexado: { label: 'Anexado no SUAP', variant: 'success' },
  erro: { label: 'Erro no envio', variant: 'danger' },
};

export function getUnifiedDocStatusMeta(
  doc: { review_status: ImrReviewStatus; suap_upload_status: ImrSuapUploadStatus },
  attachableToSuap: boolean,
): { label: string; variant: BadgeTone } {
  if (doc.suap_upload_status === 'anexado') {
    return { label: 'Anexado no SUAP', variant: 'success' };
  }
  if (doc.suap_upload_status === 'erro') {
    return { label: 'Erro no SUAP', variant: 'danger' };
  }
  if (doc.suap_upload_status === 'na_fila') {
    return { label: 'Na fila SUAP', variant: 'info' };
  }
  if (doc.review_status === 'aprovado') {
    return attachableToSuap
      ? { label: 'Aprovado · Pronto p/ SUAP', variant: 'brand' }
      : { label: 'Aprovado', variant: 'success' };
  }
  if (doc.review_status === 'rejeitado') {
    return { label: 'Ajuste solicitado', variant: 'danger' };
  }
  if (doc.review_status === 'nao_se_aplica') {
    return { label: 'Não se aplica', variant: 'outline' };
  }
  if (doc.review_status === 'enviado') {
    return { label: 'Enviado', variant: 'info' };
  }
  return { label: 'Pendente', variant: 'secondary' };
}

export const FORMATO_LABEL: Record<ImrFormatoAceito, string> = {
  pdf: 'PDF',
  planilha: 'Planilha',
  ambos: 'PDF ou Planilha',
};

export const PLANILHA_ACAO_LABEL: Record<ImrPlanilhaAcaoSuap, string> = {
  converter_pdf: 'Converter p/ PDF ao anexar',
  somente_conferencia: 'Somente conferência (não anexa)',
  enviar_original: 'Enviar arquivo original',
};

export function formatIsoDateBr(value: string | null | undefined): string {
  if (!value) return '-';
  const datePart = value.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    return `${datePart.slice(8, 10)}/${datePart.slice(5, 7)}/${datePart.slice(0, 4)}`;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '-';
  return parsed.toLocaleDateString('pt-BR');
}

export function formatDateTimeBr(value: string | null | undefined): string {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '-';
  return parsed.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}
