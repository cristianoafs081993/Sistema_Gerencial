/**
 * Ponte da fila de anexação automática do módulo IMR (SIAGES → SUAP).
 * Baixa os arquivos aprovados do bucket privado imr-fornecedor-docs com o JWT do fiscal,
 * abre o upload no SUAP em sequência (1..N) e marca cada item como anexado ao concluir.
 */
(function (scope) {
  const BUCKET = 'imr-fornecedor-docs';
  const BATCH_TABLE = 'imr_suap_upload_batches';
  const DOC_TABLE = 'imr_competencia_documentos';
  const COMP_TABLE = 'imr_competencias';
  const EVENT_TABLE = 'imr_documento_eventos';
  const MAX_BYTES = 40 * 1024 * 1024;
  const OPEN_WINDOW_MS = 15 * 60 * 1000;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const BATCH_FIELDS = 'id,competencia_id,requested_by,suap_processo_id,suap_processo_key,suap_processo_numero,document_ids,auto_advance_step1,status,open_requested,opened_at,updated_at';
  const DOC_FIELDS = 'id,competencia_id,sort_order,titulo,file_name,mime_type,byte_size,storage_path,suap_pdf_storage_path,suap_pdf_file_name,suap_pdf_byte_size,suap_tipo_conferencia,suap_tipo_documento,suap_assunto,anexar_no_suap,planilha_acao_suap,review_status,suap_upload_status';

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

  function isSpreadsheetName(name) {
    return /\.(xlsx|xls|csv|ods)$/i.test(String(name || ''));
  }

  function isAttachableDoc(doc) {
    if (!doc || !doc.anexar_no_suap || doc.review_status === 'nao_se_aplica') return false;
    if (isSpreadsheetName(doc.file_name) && doc.planilha_acao_suap === 'somente_conferencia') return false;
    return true;
  }

  function buildImrUploadUrl(batch, doc, suapId, index, total) {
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
      imrBatchId: batch.id,
      imrDocumentId: doc.id,
      imrIndex: Number(index || 1),
      imrTotal: Number(total || 1),
      imrAutoAdvanceStep1: batch.auto_advance_step1 !== false,
      tipoConferencia: String(doc.suap_tipo_conferencia || 'Cópia Simples').trim(),
      tipoDocumento: String(doc.suap_tipo_documento || 'Documentação Complementar').trim(),
      assunto: String(doc.suap_assunto || doc.titulo || 'Documentação IMR').trim().slice(0, 200),
    };
    return `https://suap.ifrn.edu.br/processo_eletronico/documento_upload/${suapId}/#siagesUpload=${encodeURIComponent(JSON.stringify(payload))}`;
  }

  function createImrUploadBridge({ supabaseUrl, apiKey, getSession, fetchImpl = (...args) => fetch(...args), now = () => Date.now() }) {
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
        throw new Error('Entre no SIAGES pelo popup da extensão para anexar documentos do IMR.');
      }
      let userId = session.user?.id || '';
      if (!userId) {
        const response = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
          headers: { apikey: apiKey, Authorization: `Bearer ${session.accessToken}` },
        });
        if (!response.ok) throw new Error('Entre novamente no SIAGES pelo popup da extensão.');
        userId = (await response.json())?.id || '';
      }
      if (!UUID.test(userId)) throw new Error('Não foi possível identificar o usuário do SIAGES.');
      return { token: session.accessToken, userId, email: session.user?.email || null };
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
      if (!response.ok) throw await readError(response, 'O SIAGES recusou a operação do lote IMR');
      const body = await response.text().catch(() => '');
      return body ? JSON.parse(body) : null;
    }

    async function getBatch(batchId) {
      if (!UUID.test(String(batchId || ''))) throw new Error('Lote IMR inválido.');
      const session = await auth();
      const rows = await rest(`${BATCH_TABLE}?select=${BATCH_FIELDS}&id=eq.${batchId}&limit=1`, session.token);
      const batch = rows?.[0];
      if (!batch) throw new Error('Lote de anexação IMR não encontrado.');

      const docIds = Array.isArray(batch.document_ids) ? batch.document_ids.filter((id) => UUID.test(String(id))) : [];
      if (!docIds.length) {
        return { batch, docs: [], pendingDocs: [], total: 0, completedCount: 0 };
      }

      const rawDocs = (await rest(
        `${DOC_TABLE}?select=${DOC_FIELDS}&id=in.${encodeURIComponent(quoteList(docIds))}`,
        session.token,
      )) || [];
      const byId = new Map(rawDocs.map((row) => [row.id, row]));
      const docs = docIds.map((id) => byId.get(id)).filter(Boolean);
      const pendingDocs = docs.filter((doc) => doc.suap_upload_status !== 'anexado');
      const completedCount = docs.length - pendingDocs.length;
      return { batch, docs, pendingDocs, total: docs.length, completedCount };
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
        body: JSON.stringify({
          opened_at: new Date(now()).toISOString(),
          status: 'in_progress',
        }),
      });
      return Array.isArray(rows) && rows.length === 1;
    }

    async function resolveSuapId(batch) {
      if (/^\d{1,20}$/.test(String(batch?.suap_processo_id || ''))) {
        return String(batch.suap_processo_id);
      }
      const key = processKey(batch?.suap_processo_key || batch?.suap_processo_numero);
      const variants = processVariants(key);
      if (!variants.length) return '';
      const session = await auth(false);
      if (!session) return '';
      const list = encodeURIComponent(quoteList(variants));
      const registry = await rest(
        `extension_process_registry?select=suap_id&process_number=in.${list}&suap_id=neq.&order=updated_at.desc&limit=1`,
        session.token,
      ).catch(() => []);
      if (/^\d+$/.test(registry?.[0]?.suap_id || '')) return registry[0].suap_id;
      const processos = await rest(
        `processos?select=suap_id&num_processo=in.${list}&suap_id=not.is.null&limit=1`,
        session.token,
      ).catch(() => []);
      return /^\d+$/.test(String(processos?.[0]?.suap_id || '')) ? String(processos[0].suap_id) : '';
    }

    async function downloadDocument(docId) {
      if (!UUID.test(String(docId || ''))) throw new Error('Documento IMR inválido.');
      const session = await auth();
      const rows = await rest(`${DOC_TABLE}?select=${DOC_FIELDS}&id=eq.${docId}&limit=1`, session.token);
      const row = rows?.[0];
      if (!row) throw new Error('Documento IMR não encontrado.');

      const usePdf = Boolean(row.suap_pdf_storage_path);
      const storagePath = usePdf ? row.suap_pdf_storage_path : row.storage_path;
      if (!storagePath) throw new Error('Este documento não possui arquivo disponível no Storage.');

      const fileName = usePdf
        ? (row.suap_pdf_file_name || `${String(row.titulo || 'documento').slice(0, 120)}.pdf`)
        : (row.file_name || 'documento.pdf');
      const mimeType = usePdf ? 'application/pdf' : (row.mime_type || 'application/pdf');

      const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
      const response = await fetchImpl(`${supabaseUrl}/storage/v1/object/authenticated/${BUCKET}/${encodedPath}`, {
        headers: { apikey: apiKey, Authorization: `Bearer ${session.token}` },
      });
      if (!response.ok) throw await readError(response, 'Não foi possível baixar o documento IMR');

      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length === 0 || bytes.length > MAX_BYTES) {
        throw new Error('O arquivo baixado está vazio ou ultrapassa 40 MB.');
      }

      return {
        id: row.id,
        titulo: row.titulo,
        fileName,
        mimeType,
        byteSize: bytes.length,
        fileBase64: toBase64(bytes),
        tipoConferencia: row.suap_tipo_conferencia || 'Cópia Simples',
        tipoDocumento: row.suap_tipo_documento || 'Documentação Complementar',
        assunto: row.suap_assunto || row.titulo || 'Documentação IMR',
      };
    }

    async function markDocumentUploaded(batchId, docId, extra = {}) {
      if (!UUID.test(String(batchId || '')) || !UUID.test(String(docId || ''))) {
        throw new Error('Identificadores do lote/documento IMR inválidos.');
      }
      const session = await auth();
      const uploadedAt = new Date(now()).toISOString();

      await rest(`${DOC_TABLE}?id=eq.${docId}`, session.token, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          suap_upload_status: 'anexado',
          suap_uploaded_at: uploadedAt,
          suap_uploaded_by: session.userId,
          suap_upload_error: null,
          ...(extra.suapDocumentId ? { suap_document_id: String(extra.suapDocumentId).slice(0, 60) } : {}),
        }),
      });

      const state = await getBatch(batchId);
      await rest(EVENT_TABLE, session.token, {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          competencia_id: state.batch.competencia_id,
          documento_id: docId,
          event_type: 'suap_anexado',
          actor_type: 'extensao',
          actor_email: session.email,
          actor_user_id: session.userId,
          payload: {
            batch_id: batchId,
            ...(extra.suapDocumentId ? { suap_document_id: extra.suapDocumentId } : {}),
          },
        }),
      }).catch(() => undefined);

      if (state.pendingDocs.length === 0) {
        await rest(`${BATCH_TABLE}?id=eq.${batchId}`, session.token, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ status: 'completed', open_requested: false }),
        });

        const compDocs = (await rest(
          `${DOC_TABLE}?select=id,anexar_no_suap,planilha_acao_suap,file_name,review_status,suap_upload_status&competencia_id=eq.${state.batch.competencia_id}`,
          session.token,
        ).catch(() => [])) || [];
        const attachable = compDocs.filter(isAttachableDoc);
        if (attachable.length > 0 && attachable.every((d) => d.suap_upload_status === 'anexado')) {
          await rest(`${COMP_TABLE}?id=eq.${state.batch.competencia_id}`, session.token, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ status: 'anexado_suap' }),
          }).catch(() => undefined);
        }

        return {
          completed: true,
          batch: state.batch,
          nextDoc: null,
          nextIndex: state.total,
          total: state.total,
          remaining: 0,
        };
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
      const session = await auth();
      await rest(`${DOC_TABLE}?id=eq.${docId}&suap_upload_status=neq.anexado`, session.token, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ suap_upload_status: 'pendente' }),
      });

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
      if (!UUID.test(String(docId || ''))) return false;
      const session = await auth(false);
      if (!session) return false;
      const cleanError = String(errorMessage || 'Falha no upload no SUAP.').slice(0, 300);
      await rest(`${DOC_TABLE}?id=eq.${docId}`, session.token, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ suap_upload_status: 'erro', suap_upload_error: cleanError }),
      });
      if (UUID.test(String(batchId || ''))) {
        const state = await getBatch(batchId).catch(() => null);
        if (state?.batch?.competencia_id) {
          await rest(EVENT_TABLE, session.token, {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              competencia_id: state.batch.competencia_id,
              documento_id: docId,
              event_type: 'suap_erro',
              actor_type: 'extensao',
              actor_email: session.email,
              actor_user_id: session.userId,
              payload: { batch_id: batchId, error: cleanError },
            }),
          }).catch(() => undefined);
        }
      }
      return true;
    }

    async function pauseOrCancelBatch(batchId, status = 'paused') {
      if (!UUID.test(String(batchId || ''))) return false;
      const session = await auth(false);
      if (!session) return false;
      const normalizedStatus = status === 'cancelled' ? 'cancelled' : 'paused';
      await rest(`${BATCH_TABLE}?id=eq.${batchId}`, session.token, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: normalizedStatus, open_requested: false }),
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

  scope.SiagesImrUploadBridge = {
    BUCKET,
    BATCH_TABLE,
    DOC_TABLE,
    COMP_TABLE,
    EVENT_TABLE,
    MAX_BYTES,
    OPEN_WINDOW_MS,
    processKey,
    formatProcess,
    processVariants,
    toBase64,
    buildImrUploadUrl,
    createImrUploadBridge,
  };
})(globalThis);
