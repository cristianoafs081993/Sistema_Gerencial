import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  GeminiKeyRequiredError,
  contextAllowsSharedFallbacks,
  resolveGeminiKeyForUser,
  runWithGeminiKey,
} from "../_shared/gemini_key.ts";
import { PDFDocument } from "npm:pdf-lib@1.17.1";
import {
  WORKER_LEASE_SECONDS,
  INVOICE_VERIFICATION_PROMPT,
  assertInternalWorkerRequest,
  buildUpdatePayload,
  callGeminiWithPdfBytes,
  callOpenRouterWithContext,
  claimJob,
  cleanString,
  consolidateExtractionPayloads,
  corsHeaders,
  detectErrorCode,
  downloadPdfBytes,
  enqueueJob,
  fetchJob,
  fetchProcessRecord,
  initializeChunkRows,
  inspectPdf,
  isRetryableErrorCode,
  jsonResponse,
  mergeNotas,
  planJobRetry,
  splitPdfIntoChunks,
  supabase,
  triggerWorker,
  updateChunk,
  updateExtractionRun,
  updateJob,
  updateProcessStatus,
  validatePayload,
  type ExtractionJobRow,
  type ExtractionPayload,
  type ExtractionValidation,
  type ProcessRecord,
  type ProviderName,
} from "../_shared/process_pdf_shared.ts";

function nextLeaseIso() {
  return new Date(Date.now() + WORKER_LEASE_SECONDS * 1000).toISOString();
}

async function extendLease(jobId: string) {
  await updateJob(jobId, { lease_expires_at: nextLeaseIso() });
}

async function markJobCompleted(jobId: string, provider: string) {
  await updateJob(jobId, {
    status: "completed",
    result_provider: provider,
    lease_expires_at: null,
    finished_at: new Date().toISOString(),
    last_error_code: null,
    last_error_message: null,
    next_retry_at: null,
  });
}

function usedFallbackProvider(job: ExtractionJobRow, provider: string) {
  const providerOrder = Array.isArray(job.provider_order) ? job.provider_order : [];
  return providerOrder.length > 0 && String(providerOrder[0]) !== provider;
}

async function markJobFailed(job: ExtractionJobRow, processo: ProcessRecord, code: string, message: string, retryable = false) {
  const retryPlan = planJobRetry(job, code, retryable);
  const shouldRetry = retryPlan.retry;
  const processStatus = shouldRetry ? "queued_extraction" : "extraction_failed";

  await updateJob(job.id, {
    status: shouldRetry ? "retryable" : "failed",
    lease_expires_at: null,
    finished_at: shouldRetry ? null : new Date().toISOString(),
    last_error_code: code,
    last_error_message: message,
    attempt_count: retryPlan.attemptCount,
    rate_limit_retries: retryPlan.rateLimitRetries,
    next_retry_at: retryPlan.nextRetryAt,
  });
  await updateExtractionRun(job.current_run_id, {
    status: "failed",
    error_code: code,
    error_message: message,
    finished_at: new Date().toISOString(),
  });

  const updatePayload = buildUpdatePayload(processo, {
    num_processo: cleanString(processo.num_processo),
    beneficiario: cleanString(processo.beneficiario),
    cpf_cnpj: cleanString(processo.cpf_cnpj),
    val_nf: cleanString((processo.dados_completos as Record<string, unknown> | null)?.val_nf),
    contrato_numero: cleanString((processo.dados_completos as Record<string, unknown> | null)?.contrato_numero),
    assunto: cleanString(processo.assunto),
    dados_bancarios: null,
    notas_fiscais: [],
    retencoes_tributarias: null,
    empenhos: [],
  }, processStatus);

  const existingDados = processo.dados_completos && typeof processo.dados_completos === "object" && !Array.isArray(processo.dados_completos)
    ? processo.dados_completos as Record<string, unknown>
    : {};

  updatePayload.dados_completos = {
    ...existingDados,
    extraction_job: {
      run_id: job.current_run_id,
      input_strategy: job.input_strategy,
      last_error_code: code,
      last_error_message: message,
      next_retry_at: retryPlan.nextRetryAt,
      updated_at: new Date().toISOString(),
    },
  };

  const { error } = await supabase
    .from("processos")
    .update(updatePayload)
    .eq("tenant_id", job.tenant_id)
    .eq("suap_id", job.suap_id);
  if (error) throw new Error(error.message);
  return retryPlan;
}

function usageContextFor(job: ExtractionJobRow, feature: string) {
  return { userId: job.tenant_id, jobId: job.id, runId: job.current_run_id, feature };
}

async function ensureInvoiceCompleteness(
  job: ExtractionJobRow,
  payload: ExtractionPayload,
  pdfBytes: Uint8Array,
  processoNumeroAtual: string | null,
): Promise<ExtractionPayload> {
  if (payload.notas_fiscais.length > 1) return payload;

  try {
    const verification = await callGeminiWithPdfBytes(
      pdfBytes,
      processoNumeroAtual,
      "invoice-verification",
      null,
      INVOICE_VERIFICATION_PROMPT,
      usageContextFor(job, "extracao_pdf_conferencia_notas"),
    );
    if (verification.validation.ok && verification.extracted.notas_fiscais.length > 0) {
      return {
        ...payload,
        notas_fiscais: mergeNotas(payload.notas_fiscais, verification.extracted.notas_fiscais),
      };
    }
  } catch (error) {
    console.warn("[process-pdf-worker] Invoice verification skipped:", error instanceof Error ? error.message : String(error));
  }

  return payload;
}

function hasUsableInvoice(payload: ExtractionPayload) {
  return payload.notas_fiscais.some((nota) => Boolean(
    cleanString(nota.numero) || cleanString(nota.data_emissao) || cleanString(nota.valor),
  ));
}

function needsFullPdfSupplement(job: ExtractionJobRow, payload: ExtractionPayload, validation: ExtractionValidation) {
  return job.input_strategy === 'eligible_documents' && (!validation.ok || !hasUsableInvoice(payload));
}

async function queueFullPdfSupplement(job: ExtractionJobRow) {
  const latestProcess = await fetchProcessRecord(job.tenant_id, job.suap_id);
  if (!cleanString(latestProcess.pdf_url)) return { status: 'waiting_for_pdf' as const };

  const followUpJob = await enqueueJob(job.tenant_id, job.suap_id, job.context_text, {
    inputStrategy: 'full',
    stageMetrics: {
      strategy_fallback: 'full_supplement',
      prior_run_id: job.current_run_id || '',
    },
  });
  await updateProcessStatus(job.tenant_id, job.suap_id, 'queued_extraction');
  EdgeRuntime.waitUntil(
    triggerWorker(followUpJob.id).catch((error) => {
      console.error(`[process-pdf-worker] Failed to trigger full PDF supplement for ${job.suap_id}:`, error);
    }),
  );
  return { status: 'queued' as const, runId: followUpJob.current_run_id };
}

async function persistSuccess(
  job: ExtractionJobRow,
  processo: ProcessRecord,
  payload: ExtractionPayload,
  provider: ProviderName,
  pdfBytes: Uint8Array,
) {
  const completePayload = await ensureInvoiceCompleteness(job, payload, pdfBytes, cleanString(processo.num_processo));
  const validation = validatePayload(completePayload, provider);
  const processStatus = validation.ok ? "success" : "incomplete_extraction";
  const updatePayload = buildUpdatePayload(processo, completePayload, processStatus);
  updatePayload.dados_completos = {
    ...updatePayload.dados_completos,
    extraction_job: {
      run_id: job.current_run_id,
      input_strategy: job.input_strategy,
      provider,
      used_async_worker: true,
      updated_at: new Date().toISOString(),
    },
  };

  const { error } = await supabase
    .from("processos")
    .update(updatePayload)
    .eq("tenant_id", job.tenant_id)
    .eq("suap_id", job.suap_id);
  if (error) throw new Error(error.message);

  const shouldSupplement = needsFullPdfSupplement(job, completePayload, validation);
  await markJobCompleted(job.id, provider);

  let supplement: { status: 'not_needed' | 'queued' | 'waiting_for_pdf'; runId?: string } = { status: 'not_needed' };
  if (shouldSupplement) {
    try {
      supplement = await queueFullPdfSupplement(job);
    } catch (error) {
      console.error(`[process-pdf-worker] Failed to queue full PDF supplement for ${job.suap_id}:`, error);
      supplement = { status: 'waiting_for_pdf' };
    }
  }

  await updateExtractionRun(job.current_run_id, {
    status: "completed",
    provider,
    used_fallback: usedFallbackProvider(job, provider),
    result_snapshot: {
      status: processStatus,
      validation: validation.ok ? "ok" : validation.reason,
      extracted: completePayload,
      full_pdf_supplement: supplement,
    },
    finished_at: new Date().toISOString(),
  });
}

function toError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error));
}

function buildGeminiFallbackFailure(geminiFailure: Error, fallbackFailure: unknown) {
  const fallbackError = toError(fallbackFailure);
  const message = [
    `Gemini (tentativa principal) falhou: ${geminiFailure.message}`,
    `OpenRouter (fallback) falhou: ${fallbackError.message}`,
  ].join(" | ");

  return Object.assign(new Error(message), {
    code: detectErrorCode({ error: fallbackError }),
  });
}

async function runOpenRouterFallback(
  job: ExtractionJobRow,
  processo: ProcessRecord,
  pdfBytes: Uint8Array,
  processoNumeroAtual: string | null,
  contextText: string | null,
  partialPayloads: ExtractionPayload[] = [],
): Promise<boolean> {
  // O OpenRouter usa a conta institucional: só vale para quem também usa a chave institucional do Gemini.
  if (!contextAllowsSharedFallbacks()) return false;
  const openRouterContext = cleanString(contextText);
  if (!openRouterContext) return false;

  const openrouter = await callOpenRouterWithContext(openRouterContext, processoNumeroAtual, partialPayloads);
  if (openrouter.validation.ok) {
    await persistSuccess(job, processo, openrouter.extracted, "openrouter", pdfBytes);
    return true;
  }

  throw Object.assign(new Error(`OpenRouter returned invalid output: ${openrouter.validation.reason}`), {
    code: detectErrorCode({ validation: openrouter.validation }),
  });
}

async function runLightPdfPath(job: ExtractionJobRow, processo: ProcessRecord, pdfBytes: Uint8Array, contextText: string | null) {
  const processoNumeroAtual = cleanString(processo.num_processo);
  let geminiError: Error | null = null;
  let geminiValidation: ExtractionValidation | null = null;
  let geminiPayload: ExtractionPayload | null = null;

  try {
    const gemini = await callGeminiWithPdfBytes(
      pdfBytes,
      processoNumeroAtual,
      "full",
      cleanString(contextText),
      undefined,
      usageContextFor(job, "extracao_pdf"),
    );
    geminiValidation = gemini.validation;
    geminiPayload = gemini.extracted;
    if (gemini.validation.ok) {
      await persistSuccess(job, processo, gemini.extracted, "gemini", pdfBytes);
      return;
    }
  } catch (error) {
    geminiError = error instanceof Error ? error : new Error(String(error));
  }

  const geminiFailure = geminiError ?? Object.assign(
    new Error(`Gemini returned invalid output: ${geminiValidation?.details.join(", ") || "unknown validation error"}`),
    { code: detectErrorCode({ validation: geminiValidation }) },
  );

  try {
    if (await runGeminiChunkedFallback(job, processo, pdfBytes)) return;
  } catch {
    // The Gemini full-PDF error remains the primary failure if chunking cannot run.
  }

  try {
    if (await runOpenRouterFallback(job, processo, pdfBytes, processoNumeroAtual, contextText)) return;
  } catch (fallbackError) {
    throw buildGeminiFallbackFailure(geminiFailure, fallbackError);
  }

  throw geminiFailure;
}
async function processChunk(job: ExtractionJobRow, processoNumeroAtual: string | null, chunk: Awaited<ReturnType<typeof splitPdfIntoChunks>>[number]) {
  await updateChunk(job.id, chunk.chunkIndex, {
    page_start: chunk.pageStart,
    page_end: chunk.pageEnd,
    status: "processing",
    attempt_count: 1,
  });

  try {
    const result = await callGeminiWithPdfBytes(
      chunk.bytes,
      processoNumeroAtual,
      `chunk-${chunk.chunkIndex}`,
      null,
      undefined,
      usageContextFor(job, "extracao_pdf_bloco"),
    );
    await updateChunk(job.id, chunk.chunkIndex, {
      page_start: chunk.pageStart,
      page_end: chunk.pageEnd,
      status: result.validation.ok ? "completed" : "failed",
      provider: "gemini",
      partial_result: {
        extracted: result.extracted,
        validation: result.validation,
      },
      last_error_code: result.validation.ok ? null : detectErrorCode({ validation: result.validation }),
      last_error_message: result.validation.ok ? null : result.validation.details.join(", "),
    });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await updateChunk(job.id, chunk.chunkIndex, {
      page_start: chunk.pageStart,
      page_end: chunk.pageEnd,
      status: "failed",
      provider: "gemini",
      partial_result: null,
      last_error_code: detectErrorCode({ error }),
      last_error_message: message,
    });
    if (detectErrorCode({ error }) === "provider_rate_limit") throw error;
    return null;
  }
}

async function runGeminiChunkedFallback(job: ExtractionJobRow, processo: ProcessRecord, pdfBytes: Uint8Array) {
  const processoNumeroAtual = cleanString(processo.num_processo);
  const chunks = await splitPdfIntoChunks(pdfBytes);
  if (chunks.length < 2) return false;

  await updateProcessStatus(job.tenant_id, job.suap_id, "processing_chunks");
  await initializeChunkRows(job.id, chunks);
  const partialPayloads: ExtractionPayload[] = [];

  for (const chunk of chunks) {
    await extendLease(job.id);
    try {
      const result = await processChunk(job, processoNumeroAtual, chunk);
      if (result?.validation.ok) partialPayloads.push(result.extracted);
    } catch {
      return false;
    }
  }

  if (partialPayloads.length === 0) return false;

  const consolidated = consolidateExtractionPayloads(partialPayloads, processoNumeroAtual);
  if (!validatePayload(consolidated, "gemini").ok) return false;

  await persistSuccess(job, processo, consolidated, "gemini", pdfBytes);
  return true;
}

async function runHeavyPdfPath(job: ExtractionJobRow, processo: ProcessRecord, pdfBytes: Uint8Array, contextText: string | null) {
  const processoNumeroAtual = cleanString(processo.num_processo);
  await updateProcessStatus(job.tenant_id, job.suap_id, "processing_chunks");
  const chunks = await splitPdfIntoChunks(pdfBytes);
  await initializeChunkRows(job.id, chunks);

  const partialPayloads: ExtractionPayload[] = [];
  try {
    for (const chunk of chunks) {
      await extendLease(job.id);
      const result = await processChunk(job, processoNumeroAtual, chunk);
      if (result?.validation.ok) {
        partialPayloads.push(result.extracted);
      }
    }
  } catch (geminiError) {
    try {
      if (await runOpenRouterFallback(job, processo, pdfBytes, processoNumeroAtual, contextText, partialPayloads)) return;
    } catch (fallbackError) {
      throw buildGeminiFallbackFailure(toError(geminiError), fallbackError);
    }
    throw geminiError;
  }

  await extendLease(job.id);
  await updateProcessStatus(job.tenant_id, job.suap_id, "consolidating_extraction");
  console.time("[process-pdf-worker] consolidating");
  try {
    if (partialPayloads.length > 0) {
      const consolidated = consolidateExtractionPayloads(partialPayloads, processoNumeroAtual);
      const consolidatedValidation = validatePayload(consolidated, "gemini");
      if (consolidatedValidation.ok) {
        await persistSuccess(job, processo, consolidated, "gemini", pdfBytes);
        return;
      }
    }
  } finally {
    console.timeEnd("[process-pdf-worker] consolidating");
  }

  const geminiFailure = Object.assign(
    new Error("Gemini extraction did not produce usable PDF chunks."),
    { code: detectErrorCode({ validation: { ok: false, reason: "technical_failure", provider: "gemini", details: ["no usable chunks"] } }) },
  );
  try {
    if (await runOpenRouterFallback(job, processo, pdfBytes, processoNumeroAtual, contextText, partialPayloads)) return;
  } catch (fallbackError) {
    throw buildGeminiFallbackFailure(geminiFailure, fallbackError);
  }

  if (partialPayloads.length > 0) {
    const consolidated = consolidateExtractionPayloads(partialPayloads, processoNumeroAtual);
    await persistSuccess(job, processo, consolidated, "gemini", pdfBytes);
    return;
  }

  throw geminiFailure;
}

type WorkerPdfInput = {
  bytes: Uint8Array;
  documentCount: number;
  byteSize: number;
  pageCount: number;
};

async function loadEligibleDocumentPdfInput(job: ExtractionJobRow, processo: ProcessRecord): Promise<WorkerPdfInput> {
  const requestedIds = [...new Set((job.input_document_ids || []).map(String))];
  if (requestedIds.length === 0) throw new Error("Eligible document input is empty");

  const { data: documents, error } = await supabase
    .from("suap_processo_documentos")
    .select("id, ordem, classificacao, download_status, storage_path")
    .eq("tenant_id", job.tenant_id)
    .eq("processo_id", String(processo.id))
    .in("id", requestedIds)
    .order("ordem", { ascending: true });
  if (error) throw new Error(error.message);
  if (!documents || documents.length !== requestedIds.length) {
    throw new Error("Eligible document inventory changed before extraction");
  }
  if (documents.some((document) => (
    document.classificacao !== "included"
    || document.download_status !== "downloaded"
    || !document.storage_path
  ))) {
    throw new Error("Eligible document input is incomplete");
  }

  const merged = await PDFDocument.create();
  let byteSize = 0;
  let pageCount = 0;
  for (const document of documents) {
    const documentBytes = await downloadPdfBytes(String(document.storage_path));
    const source = await PDFDocument.load(documentBytes);
    const sourcePages = await merged.copyPages(source, source.getPageIndices());
    sourcePages.forEach((page) => merged.addPage(page));
    const documentPages = source.getPageCount();
    byteSize += documentBytes.length;
    pageCount += documentPages;

    const { error: updateDocumentError } = await supabase
      .from("suap_processo_documentos")
      .update({ page_count: documentPages })
      .eq("id", document.id)
      .eq("tenant_id", job.tenant_id);
    if (updateDocumentError) throw new Error(updateDocumentError.message);
  }

  return {
    bytes: await merged.save(),
    documentCount: documents.length,
    byteSize,
    pageCount,
  };
}

async function processJob(job: ExtractionJobRow) {
  const keyAccess = await resolveGeminiKeyForUser(job.tenant_id);
  if (!keyAccess.allowed) throw new GeminiKeyRequiredError();
  return await runWithGeminiKey(keyAccess, () => processJobWithKey(job));
}

async function processJobWithKey(job: ExtractionJobRow) {
  const processo = await fetchProcessRecord(job.tenant_id, job.suap_id);
  const inputStartedAt = Date.now();
  await updateExtractionRun(job.current_run_id, {
    status: "processing",
    started_at: new Date().toISOString(),
  });

  let input: WorkerPdfInput;
  if (job.input_strategy === "eligible_documents") {
    input = await loadEligibleDocumentPdfInput(job, processo);
  } else {
    if (!processo?.pdf_url) throw new Error("PDF not found");
    const bytes = await downloadPdfBytes(String(processo.pdf_url));
    input = { bytes, documentCount: 1, byteSize: bytes.length, pageCount: 0 };
  }
  await extendLease(job.id);

  const inspection = await inspectPdf(input.bytes);
  await updateExtractionRun(job.current_run_id, {
    input_document_count: input.documentCount,
    input_byte_size: input.byteSize,
    input_page_count: input.pageCount || inspection.pageCount,
  });
  await extendLease(job.id);
  await updateProcessStatus(job.tenant_id, job.suap_id, "processing_extraction");

  console.log(`[process-pdf-worker] Prepared ${job.input_strategy} input in ${Date.now() - inputStartedAt}ms`);
  if (inspection.isHeavy) {
    await runHeavyPdfPath(job, processo, input.bytes, cleanString(job.context_text));
    return;
  }

  await runLightPdfPath(job, processo, input.bytes, cleanString(job.context_text));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    await assertInternalWorkerRequest(req);
    const body = await req.json();
    const jobId = cleanString(body?.job_id);
    if (!jobId) return jsonResponse({ error: "job_id required" }, 400);

    const claimed = await claimJob(jobId);
    if (!claimed) {
      const currentJob = await fetchJob(jobId);
      return jsonResponse({
        success: true,
        skipped: true,
        reason: "Job already claimed or exhausted.",
        job_id: currentJob.id,
        status: currentJob.status,
      }, 202);
    }

    try {
      await processJob(claimed);
      return jsonResponse({
        success: true,
        job_id: claimed.id,
        suap_id: claimed.suap_id,
        status: "completed",
      }, 200);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const code = error && typeof error === "object" && "code" in error
        ? String((error as { code?: string }).code ?? detectErrorCode({ error }))
        : detectErrorCode({ error });

      const processo = await fetchProcessRecord(claimed.tenant_id, claimed.suap_id);
      const retryPlan = await markJobFailed(claimed, processo, code, message, isRetryableErrorCode(code));

      return jsonResponse({
        success: false,
        job_id: claimed.id,
        suap_id: claimed.suap_id,
        status: retryPlan.retry ? "retryable" : "failed",
        next_retry_at: retryPlan.nextRetryAt,
        error: message,
        code,
      }, 500);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes("Unauthorized worker request") ? 401 : 500;
    console.error("[process-pdf-worker] Fatal error:", message);
    return jsonResponse({ error: message }, status);
  }
});
