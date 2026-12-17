// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type Linha = Record<string, unknown>;
interface BolsaBridgeApi {
  buildBolsaUploadUrl: (batch: Linha, doc: Linha, suapId: string, index: number, total: number) => string;
  createBolsaUploadBridge: (deps: {
    supabaseUrl: string;
    apiKey: string;
    getSession: () => Promise<{ accessToken: string } | null>;
    fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
    now?: () => number;
  }) => {
    getBatch: (batchId: string) => Promise<{ docs: Linha[]; pendingDocs: Linha[]; total: number; completedCount: number }>;
    markDocumentUploaded: (batchId: string, docId: string) => Promise<{ completed: boolean; nextDoc: Linha | null; nextIndex: number }>;
  };
}

function loadBridge(): BolsaBridgeApi {
  const scope: Record<string, unknown> = {};
  new Function('globalThis', readFileSync(extensionFixturePath('bolsa-upload-bridge.js'), 'utf8'))(scope);
  return scope.SiagesBolsaUploadBridge as BolsaBridgeApi;
}

const BATCH = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DOC_1 = '11111111-1111-4111-8111-111111111111';
const DOC_2 = '22222222-2222-4222-8222-222222222222';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('bolsa-upload-bridge.js (fila das bolsas → SUAP)', () => {
  it('monta a URL de upload com queueKind bolsa e o assunto com a parcela', () => {
    const { buildBolsaUploadUrl } = loadBridge();
    const url = buildBolsaUploadUrl(
      { id: BATCH, suap_processo_numero: '23035.000123/2026-11', auto_advance_step1: true },
      { id: DOC_1, titulo: 'Frequência', parcela: 3 },
      '998877',
      1,
      2,
    );
    expect(url.startsWith('https://suap.ifrn.edu.br/processo_eletronico/documento_upload/998877/#siagesUpload=')).toBe(true);
    const payload = JSON.parse(decodeURIComponent(url.split('#siagesUpload=')[1]));
    expect(payload).toMatchObject({
      queueKind: 'bolsa',
      imrBatchId: BATCH,
      imrDocumentId: DOC_1,
      imrIndex: 1,
      imrTotal: 2,
      tipoDocumento: 'Documentação Complementar',
      assunto: 'Bolsas: Frequência (3ª parcela)',
    });
  });

  it('sem o id do processo no SUAP, abre a busca pelo número', () => {
    const { buildBolsaUploadUrl } = loadBridge();
    const url = buildBolsaUploadUrl({ id: BATCH, suap_processo_key: '23035000123202611' }, { id: DOC_1 }, '', 1, 1);
    expect(url).toContain('/admin/processo_eletronico/processo/?q=23035.000123.2026-11');
  });

  it('conta como pendente só o documento sem anexado_suap_em e grava a data ao concluir', async () => {
    const { createBolsaUploadBridge } = loadBridge();
    const anexados = new Set<string>([DOC_1]);
    const patches: Array<{ url: string; body: Linha }> = [];
    const fetchImpl = async (input: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        patches.push({ url: input, body: JSON.parse(String(init.body)) });
        if (input.includes(`bolsa_competencia_documentos?id=eq.${DOC_2}`)) anexados.add(DOC_2);
        return new Response(null, { status: 204 });
      }
      if (input.includes('bolsa_suap_upload_batches?select=')) return json([{ id: BATCH, document_ids: [DOC_1, DOC_2] }]);
      if (input.includes('bolsa_competencia_documentos?select=')) {
        return json([DOC_1, DOC_2].map((id) => ({ id, competencia_id: COMP, titulo: id, anexado_suap_em: anexados.has(id) ? '2026-12-17T00:00:00Z' : null })));
      }
      if (input.includes('bolsa_competencias?select=')) return json([{ id: COMP, numero: 2 }]);
      throw new Error(`inesperado: ${input}`);
    };
    const bridge = createBolsaUploadBridge({
      supabaseUrl: 'https://x.supabase.co',
      apiKey: 'anon',
      getSession: async () => ({ accessToken: 'jwt' }),
      fetchImpl,
    });

    const estado = await bridge.getBatch(BATCH);
    expect(estado.total).toBe(2);
    expect(estado.completedCount).toBe(1);
    expect(estado.pendingDocs.map((doc) => doc.id)).toEqual([DOC_2]);
    expect(estado.pendingDocs[0].parcela).toBe(2);

    const resultado = await bridge.markDocumentUploaded(BATCH, DOC_2);
    expect(resultado.completed).toBe(true);
    expect(patches[0].body).toHaveProperty('anexado_suap_em');
    expect(patches[1]).toMatchObject({ body: { status: 'completed', open_requested: false } });
  });
});
