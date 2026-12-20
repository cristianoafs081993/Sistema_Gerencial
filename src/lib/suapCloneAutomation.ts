import { buildSuapClipboardHtml, htmlToPlainText } from '@/lib/suapClipboard';

export type SuapCloneDocumentType = 'despacho' | 'cdo' | 'contrato';

export type SuapCloneAutomationMode = 'review' | 'save-after-confirmation';

export interface SuapCloneAutomationPayload {
  source: 'siages';
  version: 1;
  documentType: SuapCloneDocumentType;
  subject: string;
  mode: SuapCloneAutomationMode;
  contentHtml?: string;
  plainText?: string;
  /** Campos do formulário de clonagem do SUAP escolhidos no modelo (a extensão preenche). */
  fields?: SuapCloneField[];
}

export type SuapCloneField = { name: string; value: string; label?: string };

interface BuildSuapCloneUrlOptions {
  documentType: Exclude<SuapCloneDocumentType, 'contrato'>;
  html?: string;
  mode?: SuapCloneAutomationMode;
  /** Documento modelo do SUAP configurado no modelo da extensão (no lugar do padrão do SIAGES). */
  templateId?: string;
  fields?: SuapCloneField[];
  /** Próxima etapa do fluxo da extensão: segue no hash como siagesFlow. */
  flowToken?: Record<string, unknown>;
}

export const SUAP_CLONE_FRAGMENT_PARAM = 'siagesClone';

const SUAP_CLONE_TEMPLATE_IDS: Record<Exclude<SuapCloneDocumentType, 'contrato'>, string> = {
  despacho: '1026154',
  cdo: '1016427',
};

export function getSuapCloneBaseUrl(documentType: Exclude<SuapCloneDocumentType, 'contrato'>): string {
  return `https://suap.ifrn.edu.br/documento_eletronico/clonar_documento/${SUAP_CLONE_TEMPLATE_IDS[documentType]}/`;
}

/**
 * Minuta de contrato: clona o documento modelo do SUAP escolhido pelo servidor e a extensão
 * (clone-document.js) preenche o assunto e cola o texto no editor, para revisão antes de salvar.
 */
export function buildSuapContratoCloneUrl({ templateId, subject, html }: { templateId: string; subject: string; html: string }): string {
  const id = templateId.trim();
  if (!/^\d{1,12}$/.test(id)) throw new Error('Informe o ID numérico do documento modelo no SUAP.');
  const payload = createSuapCloneAutomationPayload('contrato', subject, 'review', html);
  return `https://suap.ifrn.edu.br/documento_eletronico/clonar_documento/${id}/#${encodeSuapClonePayload(payload)}`;
}

export function extractSuapSubjectFromHtml(html: string): string | null {
  if (!html.trim()) return null;

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const blockElements = Array.from(doc.body.querySelectorAll('p, div, li'))
    .filter((element) => !element.querySelector('p, div, li'));

  for (const element of blockElements) {
    const text = normalizeText(element.textContent || '');
    const match = text.match(/^Assunto:\s*(.+)$/i);
    if (match?.[1]) return match[1].trim();
  }

  const fallbackMatch = normalizeText(doc.body.textContent || '').match(/\bAssunto:\s*([^.;]+(?:Despesa|Despesas|CDO)?)/i);
  return fallbackMatch?.[1]?.trim() || null;
}

export function createSuapCloneAutomationPayload(
  documentType: SuapCloneDocumentType,
  subject: string,
  mode: SuapCloneAutomationMode = 'review',
  html = '',
): SuapCloneAutomationPayload {
  const payload: SuapCloneAutomationPayload = {
    source: 'siages',
    version: 1,
    documentType,
    subject: normalizeText(subject),
    mode,
  };

  if (html.trim()) {
    payload.contentHtml = buildSuapClipboardHtml(html);
    payload.plainText = htmlToPlainText(html);
  }

  return payload;
}

export function encodeSuapClonePayload(payload: SuapCloneAutomationPayload): string {
  const params = new URLSearchParams();
  params.set(SUAP_CLONE_FRAGMENT_PARAM, JSON.stringify(payload));
  return params.toString();
}

export function parseSuapClonePayloadFromFragment(fragment: string): SuapCloneAutomationPayload | null {
  const params = new URLSearchParams(fragment.replace(/^#/, ''));
  const raw = params.get(SUAP_CLONE_FRAGMENT_PARAM);
  if (!raw) return null;

  try {
    const payload = JSON.parse(raw) as Partial<SuapCloneAutomationPayload>;
    if (
      payload.source !== 'siages' ||
      payload.version !== 1 ||
      (payload.documentType !== 'despacho' && payload.documentType !== 'cdo' && payload.documentType !== 'contrato') ||
      (payload.mode !== 'review' && payload.mode !== 'save-after-confirmation') ||
      typeof payload.subject !== 'string' ||
      !payload.subject.trim() ||
      (payload.contentHtml !== undefined && typeof payload.contentHtml !== 'string') ||
      (payload.plainText !== undefined && typeof payload.plainText !== 'string')
    ) {
      return null;
    }

    const parsed: SuapCloneAutomationPayload = {
      source: 'siages',
      version: 1,
      documentType: payload.documentType,
      subject: normalizeText(payload.subject),
      mode: payload.mode,
    };

    if (payload.contentHtml?.trim()) parsed.contentHtml = payload.contentHtml;
    if (payload.plainText?.trim()) parsed.plainText = payload.plainText;

    return parsed;
  } catch {
    return null;
  }
}

export function buildSuapCloneUrl({
  documentType,
  html = '',
  mode = 'review',
  templateId,
  fields,
  flowToken,
}: BuildSuapCloneUrlOptions): string {
  const customId = templateId && /^\d{1,20}$/.test(templateId) ? templateId : '';
  const baseUrl = customId
    ? `https://suap.ifrn.edu.br/documento_eletronico/clonar_documento/${customId}/`
    : getSuapCloneBaseUrl(documentType);
  const subject = documentType === 'despacho' ? extractSuapSubjectFromHtml(html) : null;
  const flowPart = flowToken ? `&siagesFlow=${encodeURIComponent(JSON.stringify(flowToken))}` : '';

  if (!subject) return flowPart ? `${baseUrl}#${flowPart.slice(1)}` : baseUrl;

  const payload = createSuapCloneAutomationPayload(documentType, subject, mode, html);
  if (fields?.length) payload.fields = fields.slice(0, 12).map((field) => ({ name: field.name, value: field.value, ...(field.label ? { label: field.label } : {}) }));
  return `${baseUrl}#${encodeSuapClonePayload(payload)}${flowPart}`;
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}