// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

interface ImrBridgeApi {
  buildImrUploadUrl: (batch: Record<string, unknown>, doc: Record<string, unknown>, suapId: string, index: number, total: number) => string;
  createImrUploadBridge: (deps: {
    supabaseUrl: string;
    apiKey: string;
    getSession: () => Promise<{ accessToken: string; user?: { id: string; email?: string } } | null>;
    fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
    now?: () => number;
  }) => {
    getBatch: (batchId: string) => Promise<{
      batch: Record<string, unknown>;
      docs: Array<Record<string, unknown>>;
      pendingDocs: Array<Record<string, unknown>>;
      total: number;
      completedCount: number;
    }>;
    claimBatch: (batchId: string) => Promise<boolean>;
    downloadDocument: (docId: string) => Promise<{
      id: string;
      fileName: string;
      mimeType: string;
      fileBase64: string;
      byteSize: number;
    }>;
    markDocumentUploaded: (batchId: string, docId: string, extra?: Record<string, unknown>) => Promise<{
      completed: boolean;
      nextDoc: Record<string, unknown> | null;
      nextIndex: number;
      total: number;
      remaining: number;
    }>;
    skipDocument: (batchId: string, docId: string) => Promise<{
      completed: boolean;
      paused: boolean;
      nextDoc: Record<string, unknown> | null;
    }>;
  };
}

function loadBridge(): ImrBridgeApi {
  const scope: Record<string, unknown> = {};
  const source = readFileSync(extensionFixturePath('imr-upload-bridge.js'), 'utf8');
  new Function('globalThis', source)(scope);
  return scope.SiagesImrUploadBridge as ImrBridgeApi;
}

const BATCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMP_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const USER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const DOC_1 = '11111111-1111-4111-8111-111111111111';
const DOC_2 = '22222222-2222-4222-8222-222222222222';

describe('imr-upload-bridge.js (ponte da fila IMR → SUAP)', () => {
  it('monta URL de upload do SUAP com hash #siagesUpload contendo metadados IMR', () => {
    const api = loadBridge();
    const url = api.buildImrUploadUrl(
      {
        id: BATCH_ID,
        suap_processo_numero: '23035.002988.2026-97',
        auto_advance_step1: true,
      },
      {
        id: DOC_1,
        titulo: 'Folha de Pagamento',
        suap_tipo_conferencia: 'Cópia Simples',
        suap_tipo_documento: 'Folha de Pagamento',
        suap_assunto: 'Folha de Pagamento - 12/2026',
      },
      '498930',
      1,
      2,
    );

    expect(url.startsWith('https://suap.ifrn.edu.br/processo_eletronico/documento_upload/498930/#siagesUpload=')).toBe(true);
    const encoded = url.split('#siagesUpload=')[1];
    const parsed = JSON.parse(decodeURIComponent(encoded));
    expect(parsed).toMatchObject({
      source: 'siages',
      version: 1,
      action: 'suap_upload_document',
      suapId: '498930',
      imrBatchId: BATCH_ID,
      imrDocumentId: DOC_1,
      imrIndex: 1,
      imrTotal: 2,
      imrAutoAdvanceStep1: true,
      tipoConferencia: 'Cópia Simples',
      tipoDocumento: 'Folha de Pagamento',
      assunto: 'Folha de Pagamento - 12/2026',
    });
  });

  it('usa claim condicional (opened_at=is.null), baixa PDF convertido de planilha e avança fila até concluir competência', async () => {
    const api = loadBridge();
    let doc1Status = 'na_fila';
    let doc2Status = 'na_fila';
    const calls: Array<{ url: string; method: string; body?: string }> = [];

    const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method || 'GET';
      calls.push({ url: input, method, body: typeof init?.body === 'string' ? init.body : undefined });

      if (input.includes('imr_suap_upload_batches?id=eq.') && input.includes('opened_at=is.null') && method === 'PATCH') {
        return new Response(JSON.stringify([{ id: BATCH_ID }]), { status: 200 });
      }
      if (input.includes('imr_suap_upload_batches?select=')) {
        return new Response(JSON.stringify([{
          id: BATCH_ID,
          competencia_id: COMP_ID,
          requested_by: USER_ID,
          suap_processo_id: '498930',
          suap_processo_key: '23035002988202697',
          suap_processo_numero: '23035.002988.2026-97',
          document_ids: [DOC_1, DOC_2],
          auto_advance_step1: true,
          status: 'in_progress',
          open_requested: true,
          opened_at: null,
        }]), { status: 200 });
      }
      if (input.includes(`imr_competencia_documentos?select=`) && input.includes(`id=eq.${DOC_2}`)) {
        return new Response(JSON.stringify([{
          id: DOC_2,
          competencia_id: COMP_ID,
          titulo: 'Planilha de Medição',
          file_name: 'medicao.xlsx',
          mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          storage_path: 'org/comp/doc2/medicao.xlsx',
          suap_pdf_storage_path: 'org/comp/doc2/medicao-suap.pdf',
          suap_pdf_file_name: 'medicao-suap.pdf',
          suap_tipo_conferencia: 'Cópia Simples',
          suap_tipo_documento: 'Planilha',
          suap_assunto: 'Planilha de Medição - 12/2026',
        }]), { status: 200 });
      }
      if (input.includes('/storage/v1/object/authenticated/imr-fornecedor-docs/org/comp/doc2/medicao-suap.pdf')) {
        return new Response(new TextEncoder().encode('%PDF-1.4\n%IMR\n'), { status: 200 });
      }
      if (input.includes(`imr_competencia_documentos?id=eq.${DOC_1}`) && method === 'PATCH') {
        doc1Status = 'anexado';
        return new Response(null, { status: 204 });
      }
      if (input.includes(`imr_competencia_documentos?id=eq.${DOC_2}`) && method === 'PATCH') {
        doc2Status = 'anexado';
        return new Response(null, { status: 204 });
      }
      if (input.includes('imr_competencia_documentos?select=') && input.includes('id=in.')) {
        return new Response(JSON.stringify([
          { id: DOC_1, competencia_id: COMP_ID, titulo: 'Folha', anexar_no_suap: true, review_status: 'aprovado', suap_upload_status: doc1Status },
          { id: DOC_2, competencia_id: COMP_ID, titulo: 'Medição', anexar_no_suap: true, review_status: 'aprovado', suap_upload_status: doc2Status },
        ]), { status: 200 });
      }
      if (input.includes(`imr_competencia_documentos?select=`) && input.includes(`competencia_id=eq.${COMP_ID}`)) {
        return new Response(JSON.stringify([
          { id: DOC_1, anexar_no_suap: true, planilha_acao_suap: 'converter_pdf', file_name: 'folha.pdf', review_status: 'aprovado', suap_upload_status: doc1Status },
          { id: DOC_2, anexar_no_suap: true, planilha_acao_suap: 'converter_pdf', file_name: 'medicao.xlsx', review_status: 'aprovado', suap_upload_status: doc2Status },
        ]), { status: 200 });
      }
      return new Response(null, { status: 204 });
    });

    const bridge = api.createImrUploadBridge({
      supabaseUrl: 'https://example.supabase.co',
      apiKey: 'anon-key',
      getSession: async () => ({ accessToken: 'jwt-token', user: { id: USER_ID, email: 'fiscal@ifrn.edu.br' } }),
      fetchImpl,
      now: () => Date.UTC(2026, 11, 4, 12, 0, 0),
    });

    await expect(bridge.claimBatch(BATCH_ID)).resolves.toBe(true);

    // Deve priorizar suap_pdf_storage_path para planilha convertida em PDF.
    const downloaded = await bridge.downloadDocument(DOC_2);
    expect(downloaded.fileName).toBe('medicao-suap.pdf');
    expect(downloaded.mimeType).toBe('application/pdf');
    expect(atob(downloaded.fileBase64)).toContain('%PDF-1.4');

    // Concluir doc 1 devolve doc 2 como próximo.
    const step1 = await bridge.markDocumentUploaded(BATCH_ID, DOC_1);
    expect(step1.completed).toBe(false);
    expect(step1.nextDoc?.id).toBe(DOC_2);
    expect(step1.nextIndex).toBe(2);

    // Concluir doc 2 fecha o lote e marca competência como anexado_suap.
    const step2 = await bridge.markDocumentUploaded(BATCH_ID, DOC_2);
    expect(step2.completed).toBe(true);
    expect(step2.nextDoc).toBeNull();
    expect(calls.some((c) => c.url.includes(`imr_competencias?id=eq.${COMP_ID}`) && c.body?.includes('anexado_suap'))).toBe(true);
  });
});
