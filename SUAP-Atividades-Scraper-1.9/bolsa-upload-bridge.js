/**
 * Ponte da fila de anexação do módulo Bolsas (SIAGES → SUAP).
 * Mesmo fluxo da fila IMR (imr-upload-bridge.js): baixa os PDFs aprovados do bucket privado bolsas-docs
 * com o JWT de quem gere o projeto, abre o upload no SUAP em sequência (1..N) e grava anexado_suap_em.
 * As mensagens da tela de upload são as mesmas da fila IMR, com queueKind = 'bolsa'.
 */
(function (scope) {
  const QUEUE_KIND = 'bolsa';
  const BUCKET = 'bolsas-docs';
  const BATCH_TABLE = 'bolsa_suap_upload_batches';
  const DOC_TABLE = 'bolsa_competencia_documentos';
  const COMP_TABLE = 'bolsa_competencias';
  const MAX_BYTES = 40 * 1024 * 1024;
  const OPEN_WINDOW_MS = 15 * 60 * 1000;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const BATCH_FIELDS = 'id,projeto_id,competencia_ids,requested_by,suap_processo_id,suap_processo_key,suap_processo_numero,document_ids,auto_advance_step1,status,open_requested,opened_at,updated_at';
  const DOC_FIELDS = 'id,competencia_id,ordem,titulo,nome_arquivo,storage_path,anexar_no_suap,avaliacao,anexado_suap_em,apagado_em';

  function processKey(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length === 17 ? digits : '';
  }

  function formatProcess(key) {
    const digits = processKey(key);
    return digits ? `${digits.slice(0, 5)}.${digits.slice(5, 11)}.${digits.slice(11, 15)}-${digits.slice(15)}` : '';
  }

  function processVariants(key) {
    const formatted = formatProcess(key);
    if (!formatted) return [];
    return [formatted, `${formatted.slice(0, 12)}/${formatted.slice(13)}`, processKey(key)];
  }

  function quoteList(values) {
    return `(${values.map((value) => `"${String(value).replace(/["\\]/g, '')}"`).join(',')})`;
  }

  function toBase64(bytes) {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + 0x8000));
    }
    return btoa(binary);
  }

  function assuntoDoDocumento(doc) {
    const parcela = Number(doc?.parcela) > 0 ? ` (${Number(doc.parcela)}ª parcela)` : '';
    return `Bolsas: ${String(doc?.titulo || 'documento').trim()}${parcela}`.slice(0, 200);
  }

  function buildBolsaUploadUrl(batch, doc, suapId, index, total) {
    const processNumber = batch?.suap_processo_numero || formatProcess(batch?.suap_processo_key);
    if (!/^\d{1,20}$/.test(String(suapId || ''))) {
      return `https://suap.ifrn.edu.br/admin/processo_eletronico/processo/?q=${encodeURIComponent(processNumber)}`;
    }
    const payload = {
      source: 'siages',
      version: 1,
      action: 'suap_upload_document',
      suapId: String(suapId),
      ...(processNumber ? { processNumber } : {}),
      queueKind: QUEUE_KIND,
      imrBatchId: batch.id,
      imrDocumentId: doc.id,
      imrIndex: Number(index || 1),
      imrTotal: Number(total || 1),
      imrAutoAdvanceStep1: batch.auto_advance_step1 !== false,
      tipoConferencia: 'Cópia Simples',
      tipoDocumento: 'Documentação Complementar',
      assunto: assuntoDoDocumento(doc),
    };
    return `https://suap.ifrn.edu.br/processo_eletronico/documento_upload/${suapId}/#siagesUpload=${encodeURIComponent(JSON.stringify(payload))}`;
  }

  function createBolsaUploadBridge({ supabaseUrl, apiKey, getSession, fetchImpl = (...args) => fetch(...args), now = () => Date.now() }) {
    async function readError(response, fallback) {
      const body = await response.text().catch(() => '');
      let detail = '';
      try { detail = JSON.parse(body)?.message || JSON.parse(body)?.error || ''; } catch { /* Resposta sem JSON. */ }
      return new Error(detail ? `${fallback}: ${detail}` : `${fallback} (HTTP ${response.status}).`);
    }

    async function auth(required = true) {
      const session = await getSession().catch(() => null);
      if (!session?.accessToken) {
        if (!required) return null;
        throw new Error('Entre no SIAGES pelo popup da extensão para anexar documentos das bolsas.');
      }
      return { token: session.accessToken };
    }

    async function rest(path, token, options = {}) {
      const response = await fetchImpl(`${supabaseUrl}/rest/v1/${path}`, {
        ...options,
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      });
      if (!response.ok) throw await readError(response, 'O SIAGES recusou a operação da fila de bolsas');
      const body = await response.text().catch(() => '');
      return body ? JSON.parse(body) : null;
    }

    async function getBatch(batchId) {
      if (!UUID.test(String(batchId || ''))) throw new Error('Fila de bolsas inválida.');
      const session = await auth();
      const rows = await rest(`${BATCH_TABLE}?select=${BATCH_FIELDS}&id=eq.${batchId}&limit=1`, session.token);
      const batch = rows?.[0];
      if (!batch) throw new Error('Fila de anexação das bolsas não encontrada.');

      const docIds = Array.isArray(batch.document_ids) ? batch.document_ids.filter((id) => UUID.test(String(id))) : [];
      if (!docIds.length) return { batch, docs: [], pendingDocs: [], total: 0, completedCount: 0 };

      const rawDocs = (await rest(`${DOC_TABLE}?select=${DOC_FIELDS}&id=in.${encodeURIComponent(quoteList(docIds))}`, session.token)) || [];
      const compIds = Array.from(new Set(rawDocs.map((row) => row.competencia_id).filter((id) => UUID.test(String(id)))));
      const comps = compIds.length
        ? ((await rest(`${COMP_TABLE}?select=id,numero&id=in.${encodeURIComponent(quoteList(compIds))}`, session.token).catch(() => [])) || [])
        : [];
      const parcela = new Map(comps.map((row) => [row.id, row.numero]));
      const byId = new Map(rawDocs.map((row) => [row.id, { ...row, parcela: parcela.get(row.competencia_id) || null }]));
      const docs = docIds.map((id) => byId.get(id)).filter(Boolean);
      const pendingDocs = docs.filter((doc) => !doc.anexado_suap_em);
      return { batch, docs, pendingDocs, total: docs.length, completedCount: docs.length - pendingDocs.length };
    }

    async function pendingOpen() {
      const session = await auth(false);
      if (!session) return [];
      const since = new Date(now() - OPEN_WINDOW_MS).toISOString();
      const rows = await rest(
        `${BATCH_TABLE}?select=${BATCH_FIELDS}&open_requested=is.true&opened_at=is.null&status=in.(pending,in_progress)&updated_at=gte.${encodeURIComponent(since)}&order=updated_at.desc&limit=5`,
        session.token,
      );
      return Array.isArray(rows) ? rows : [];
    }

    async function claimBatch(batchId) {
      if (!UUID.test(String(batchId || ''))) return false;
      const session = await auth(false);
      if (!session) return false;
      const rows = await rest(`${BATCH_TABLE}?id=eq.${batchId}&opened_at=is.null&select=id`, session.token, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ opened_at: new Date(now()).toISOString(), status: 'in_progress' }),
      });
      return Array.isArray(rows) && rows.length === 1;
    }

    async function resolveSuapId(batch) {
      if (/^\d{1,20}$/.test(String(batch?.suap_processo_id || ''))) return String(batch.suap_processo_id);
      const variants = processVariants(processKey(batch?.suap_processo_key || batch?.suap_processo_numero));
      if (!variants.length) return '';
      const session = await auth(false);
      if (!session) return '';
      const list = encodeURIComponent(quoteList(variants));
      const registry = await rest(
        `extension_process_registry?select=suap_id&process_number=in.${list}&suap_id=neq.&order=updated_at.desc&limit=1`,
        session.token,
      ).catch(() => []);
      if (/^\d+$/.test(registry?.[0]?.suap_id || '')) return registry[0].suap_id;
      const processos = await rest(`processos?select=suap_id&num_processo=in.${list}&suap_id=not.is.null&limit=1`, session.token).catch(() => []);
      return /^\d+$/.test(String(processos?.[0]?.suap_id || '')) ? String(processos[0].suap_id) : '';
    }

    async function downloadDocument(docId) {
      if (!UUID.test(String(docId || ''))) throw new Error('Documento de bolsa inválido.');
      const session = await auth();
      const rows = await rest(`${DOC_TABLE}?select=${DOC_FIELDS}&id=eq.${docId}&limit=1`, session.token);
      const row = rows?.[0];
      if (!row) throw new Error('Documento de bolsa não encontrado.');
      if (!row.storage_path || row.apagado_em) throw new Error('O PDF deste documento não está mais disponível.');

      const encodedPath = row.storage_path.split('/').map(encodeURIComponent).join('/');
      const response = await fetchImpl(`${supabaseUrl}/storage/v1/object/authenticated/${BUCKET}/${encodedPath}`, {
        headers: { apikey: apiKey, Authorization: `Bearer ${session.token}` },
      });
      if (!response.ok) throw await readError(response, 'Não foi possível baixar o documento da bolsa');
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new Error('O arquivo baixado está vazio ou ultrapassa 40 MB.');

      const comp = (await rest(`${COMP_TABLE}?select=numero&id=eq.${row.competencia_id}&limit=1`, session.token).catch(() => []))?.[0];
      const fileName = row.nome_arquivo || `${String(row.titulo || 'documento').slice(0, 120)}.pdf`;
      return {
        id: row.id,
        titulo: row.titulo,
        fileName,
        mimeType: 'application/pdf',
        byteSize: bytes.length,
        fileBase64: toBase64(bytes),
        tipoConferencia: 'Cópia Simples',
        tipoDocumento: 'Documentação Complementar',
        assunto: assuntoDoDocumento({ titulo: row.titulo, parcela: comp?.numero }),
      };
    }

    async function markDocumentUploaded(batchId, docId, extra = {}) {
      if (!UUID.test(String(batchId || '')) || !UUID.test(String(docId || ''))) {
        throw new Error('Identificadores da fila de bolsas inválidos.');
      }
      const session = await auth();
      await rest(`${DOC_TABLE}?id=eq.${docId}`, session.token, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          anexado_suap_em: new Date(now()).toISOString(),
          ...(extra.suapDocumentId ? { suap_documento_id: String(extra.suapDocumentId).slice(0, 60) } : {}),
        }),
      });

      const state = await getBatch(batchId);
      if (state.pendingDocs.length === 0) {
        await rest(`${BATCH_TABLE}?id=eq.${batchId}`, session.token, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ status: 'completed', open_requested: false, ultimo_erro: '' }),
        });
        return { completed: true, batch: state.batch, nextDoc: null, nextIndex: state.total, total: state.total, remaining: 0 };
      }
      return {
        completed: false,
        batch: state.batch,
        nextDoc: state.pendingDocs[0],
        nextIndex: state.completedCount + 1,
        total: state.total,
        remaining: state.pendingDocs.length,
      };
    }

    async function skipDocument(batchId, docId) {
      if (!UUID.test(String(batchId || '')) || !UUID.test(String(docId || ''))) {
        throw new Error('Identificadores inválidos para pular documento.');
      }
      const state = await getBatch(batchId);
      const currentIdx = state.pendingDocs.findIndex((d) => d.id === docId);
      const nextDoc = currentIdx >= 0
        ? (state.pendingDocs[currentIdx + 1] || null)
        : (state.pendingDocs.find((d) => d.id !== docId) || null);
      if (!nextDoc) {
        await pauseOrCancelBatch(batchId, 'paused');
        return { completed: false, paused: true, batch: state.batch, nextDoc: null, total: state.total, remaining: state.pendingDocs.length };
      }
      const absoluteIdx = state.docs.findIndex((d) => d.id === nextDoc.id) + 1;
      return {
        completed: false,
        paused: false,
        batch: state.batch,
        nextDoc,
        nextIndex: absoluteIdx || state.completedCount + 1,
        total: state.total,
        remaining: state.pendingDocs.length,
      };
    }

    async function markDocumentError(batchId, docId, errorMessage) {
      if (!UUID.test(String(batchId || '')) || !UUID.test(String(docId || ''))) return false;
      const session = await auth(false);
      if (!session) return false;
      const cleanError = String(errorMessage || 'Falha no upload no SUAP.').slice(0, 300);
      await rest(`${BATCH_TABLE}?id=eq.${batchId}`, session.token, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ ultimo_erro: cleanError }),
      });
      return true;
    }

    async function pauseOrCancelBatch(batchId, status = 'paused') {
      if (!UUID.test(String(batchId || ''))) return false;
      const session = await auth(false);
      if (!session) return false;
      await rest(`${BATCH_TABLE}?id=eq.${batchId}`, session.token, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: status === 'cancelled' ? 'cancelled' : 'paused', open_requested: false }),
      });
      return true;
    }

    return {
      getBatch,
      pendingOpen,
      claimBatch,
      resolveSuapId,
      downloadDocument,
      markDocumentUploaded,
      skipDocument,
      markDocumentError,
      pauseOrCancelBatch,
    };
  }

  scope.SiagesBolsaUploadBridge = {
    QUEUE_KIND,
    BUCKET,
    BATCH_TABLE,
    DOC_TABLE,
    MAX_BYTES,
    processKey,
    formatProcess,
    assuntoDoDocumento,
    buildUploadUrl: buildBolsaUploadUrl,
    buildBolsaUploadUrl,
    createBolsaUploadBridge,
  };
})(globalThis);
