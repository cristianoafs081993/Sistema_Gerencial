// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  IMR_CHECKLIST_PRESETS,
  IMR_MAX_FILE_BYTES,
  buildSuapQueueDocumentIds,
  computeCompetenciaSummary,
  deriveCompetenciaStatus,
  extractSuapIdentifiersFromProfile,
  formatCnpj,
  formatCompetenciaLabel,
  formatSuapAccessIdentifier,
  formatSuapProcessNumber,
  generateSecurePortalToken,
  maskCnpj,
  maskSuapAccessIdentifier,
  normalizeCnpjDigits,
  normalizeSuapAccessIdentifier,
  normalizeSuapProcessKey,
  parseAuthorizedSuapIdentifiers,
  resolveSuapAssunto,
  sha256Hex,
  shouldAttachDocumentToSuap,
  validateImrUploadFile,
  type ImrCompetenciaDocumento,
} from '@/lib/imrDocumentacao';

function makeDoc(overrides: Partial<ImrCompetenciaDocumento> = {}): ImrCompetenciaDocumento {
  return {
    id: overrides.id ?? 'doc-1',
    competencia_id: 'comp-1',
    item_padrao_id: null,
    sort_order: overrides.sort_order ?? 1,
    titulo: overrides.titulo ?? 'Folha de Pagamento',
    instrucoes: '',
    formatos_aceitos: overrides.formatos_aceitos ?? 'pdf',
    obrigatorio: overrides.obrigatorio ?? true,
    anexar_no_suap: overrides.anexar_no_suap ?? true,
    planilha_acao_suap: overrides.planilha_acao_suap ?? 'converter_pdf',
    suap_tipo_conferencia: 'Cópia Simples',
    suap_tipo_documento: 'Folha de Pagamento',
    suap_assunto: 'Folha de Pagamento - 12/2026',
    file_name: overrides.file_name !== undefined ? overrides.file_name : 'folha.pdf',
    mime_type: overrides.mime_type !== undefined ? overrides.mime_type : 'application/pdf',
    byte_size: overrides.byte_size !== undefined ? overrides.byte_size : 1024,
    storage_path: overrides.storage_path !== undefined ? overrides.storage_path : 'org/comp/doc/v1/folha.pdf',
    sha256: null,
    version_number: 1,
    uploaded_at: '2026-12-03T12:00:00Z',
    uploaded_by_name: 'Preposto',
    uploaded_by_email: 'preposto@empresa.com',
    suap_pdf_storage_path: null,
    suap_pdf_file_name: null,
    suap_pdf_byte_size: null,
    review_status: overrides.review_status ?? 'pendente',
    review_note: null,
    reviewed_by: null,
    reviewed_by_email: null,
    reviewed_at: null,
    suap_upload_status: overrides.suap_upload_status ?? 'pendente',
    suap_uploaded_at: null,
    suap_uploaded_by: null,
    suap_document_id: null,
    suap_upload_error: null,
    enviado_em_documento_id: overrides.enviado_em_documento_id ?? null,
  };
}

describe('imrDocumentacao (regras puras do módulo IMR)', () => {
  it('normaliza e formata CNPJ, máscara e número de processo SUAP', () => {
    expect(normalizeCnpjDigits('12.345.678/0001-90')).toBe('12345678000190');
    expect(formatCnpj('12345678000190')).toBe('12.345.678/0001-90');
    expect(maskCnpj('12345678000190')).toBe('12.***.***/0001-**');
    expect(normalizeSuapProcessKey('23035.002988/2026-97')).toBe('23035002988202697');
    expect(formatSuapProcessNumber('23035002988202697')).toBe('23035.002988.2026-97');
    expect(formatCompetenciaLabel(2026, 12)).toMatchObject({
      short: '12/2026',
      long: 'Dezembro/2026',
      monthName: 'Dezembro',
    });
  });

  it('resolve placeholders do template de assunto SUAP com limite de 200 caracteres', () => {
    const assunto = resolveSuapAssunto('{documento} - {competencia} ({contrato}) - {fornecedor}', {
      documento: 'Folha Analítica',
      competencia: '12/2026',
      contrato: '15/2025',
      fornecedor: 'Empresa Alpha Ltda',
    });
    expect(assunto).toBe('Folha Analítica - 12/2026 (15/2025) - Empresa Alpha Ltda');

    const longAssunto = resolveSuapAssunto('{documento}', {
      documento: 'A'.repeat(260),
      competencia: '12/2026',
    });
    expect(longAssunto).toHaveLength(200);
  });

  it('valida extensão, MIME, tamanho e formato aceito por linha', () => {
    expect(validateImrUploadFile('folha.pdf', 'application/pdf', 2048, 'pdf')).toEqual({
      valid: true,
      extension: 'pdf',
      normalizedMimeType: 'application/pdf',
      kind: 'pdf',
    });

    expect(validateImrUploadFile('medicao.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 4096, 'pdf')).toEqual({
      valid: false,
      error: 'Este item aceita apenas arquivos PDF (.pdf).',
    });

    expect(validateImrUploadFile('medicao.pdf', 'application/pdf', 4096, 'planilha')).toEqual({
      valid: false,
      error: 'Este item aceita apenas planilhas (.xlsx, .xls, .csv ou .ods).',
    });

    expect(validateImrUploadFile('dados.csv', 'text/plain', 512, 'planilha')).toMatchObject({
      valid: true,
      extension: 'csv',
      normalizedMimeType: 'text/csv',
      kind: 'planilha',
    });

    expect(validateImrUploadFile('script.exe', 'application/octet-stream', 100, 'ambos')).toMatchObject({
      valid: false,
    });

    expect(validateImrUploadFile('grande.pdf', 'application/pdf', IMR_MAX_FILE_BYTES + 1, 'pdf')).toEqual({
      valid: false,
      error: 'O arquivo ultrapassa o limite de 40 MB.',
    });
  });

  it('respeita planilha_acao_suap = somente_conferencia ao decidir fila SUAP', () => {
    const planilhaConferencia = makeDoc({
      id: 'p-1',
      sort_order: 2,
      file_name: 'medicao.xlsx',
      mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      planilha_acao_suap: 'somente_conferencia',
      review_status: 'aprovado',
    });
    const planilhaConverter = makeDoc({
      id: 'p-2',
      sort_order: 1,
      file_name: 'medicao2.xlsx',
      mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      planilha_acao_suap: 'converter_pdf',
      review_status: 'aprovado',
    });
    const pdfAnexado = makeDoc({
      id: 'p-3',
      sort_order: 3,
      review_status: 'aprovado',
      suap_upload_status: 'anexado',
    });
    const pdfPendente = makeDoc({
      id: 'p-4',
      sort_order: 4,
      review_status: 'aprovado',
      suap_upload_status: 'pendente',
    });

    expect(shouldAttachDocumentToSuap(planilhaConferencia)).toBe(false);
    expect(shouldAttachDocumentToSuap(planilhaConverter)).toBe(true);
    expect(buildSuapQueueDocumentIds([pdfPendente, planilhaConferencia, pdfAnexado, planilhaConverter])).toEqual([
      'p-2',
      'p-4',
    ]);
  });

  it('deriva status da competência corretamente em todos os cenários', () => {
    const d1 = makeDoc({ id: '1', review_status: 'pendente', storage_path: null, file_name: null });
    expect(deriveCompetenciaStatus([d1], 'aguardando_fornecedor')).toBe('aguardando_fornecedor');

    const d2 = makeDoc({ id: '2', review_status: 'enviado' });
    expect(deriveCompetenciaStatus([d1, d2], 'aguardando_fornecedor')).toBe('em_conferencia');

    const dRej = makeDoc({ id: '3', review_status: 'rejeitado' });
    expect(deriveCompetenciaStatus([d2, dRej], 'em_conferencia')).toBe('com_pendencias');

    const dOk1 = makeDoc({ id: '4', review_status: 'aprovado', obrigatorio: true, suap_upload_status: 'pendente' });
    const dNaoAplica = makeDoc({ id: '5', review_status: 'nao_se_aplica', obrigatorio: true });
    expect(computeCompetenciaSummary([dOk1, dNaoAplica]).allRequiredApproved).toBe(true);
    expect(deriveCompetenciaStatus([dOk1, dNaoAplica], 'em_conferencia')).toBe('pronto_suap');

    const dAnexado = makeDoc({ id: '4', review_status: 'aprovado', obrigatorio: true, suap_upload_status: 'anexado' });
    expect(deriveCompetenciaStatus([dAnexado, dNaoAplica], 'anexando_suap')).toBe('anexado_suap');
    expect(deriveCompetenciaStatus([dAnexado, dNaoAplica], 'concluido')).toBe('concluido');
  });

  it('gera token seguro base64url (256 bits) e SHA-256 determinístico + presets preenchidos', async () => {
    const token = generateSecurePortalToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const hash1 = await sha256Hex(token);
    const hash2 = await sha256Hex(token);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hash1).toBe(hash2);
    expect(IMR_CHECKLIST_PRESETS.demo.items.length).toBeGreaterThanOrEqual(8);
    expect(IMR_CHECKLIST_PRESETS.servicos_continuados.items.length).toBeGreaterThanOrEqual(3);
  });

  it('normaliza, formata, mascara e extrai CPFs e matrículas SUAP autorizadas', () => {
    expect(normalizeSuapAccessIdentifier('098.975.624-60')).toBe('09897562460');
    expect(formatSuapAccessIdentifier('09897562460')).toBe('098.975.624-60');
    expect(formatSuapAccessIdentifier('3128880')).toBe('3128880');
    expect(maskSuapAccessIdentifier('09897562460')).toBe('***.975.624-**');
    expect(maskSuapAccessIdentifier('3128880')).toBe('312**80');

    expect(parseAuthorizedSuapIdentifiers('098.975.624-60, 3128880; 09897562460\nab')).toEqual({
      valid: ['09897562460', '3128880'],
      invalid: ['ab'],
    });

    expect(
      extractSuapIdentifiersFromProfile({
        cpf: '098.975.624-60',
        matricula: '3128880',
        identificacao: '3128880',
      }),
    ).toEqual(['09897562460', '3128880']);
  });

  it('presets aceitam PDF ou planilha e sempre convertem planilha para PDF no SUAP', () => {
    for (const preset of Object.values(IMR_CHECKLIST_PRESETS)) {
      for (const item of preset.items) {
        expect(item.formatos_aceitos).toBe('ambos');
        expect(item.planilha_acao_suap).toBe('converter_pdf');
        expect(item.obrigatorio).toBe(true);
      }
    }
  });

  it('item marcado como enviado em outro item não gera anexo próprio no SUAP', () => {
    const coberto = makeDoc({
      id: 'c-1',
      sort_order: 1,
      review_status: 'aprovado',
      anexar_no_suap: true,
      enviado_em_documento_id: 'p-2',
    });
    expect(shouldAttachDocumentToSuap(coberto)).toBe(false);
    expect(buildSuapQueueDocumentIds([coberto])).toEqual([]);
  });
});
