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
  OPENROUTER_API_KEY,
  OPENROUTER_CONTEXT_LIMIT,
  callGeminiWithPdfBytes,
  callGeminiWithText,
  INVOICE_TEXT_INTRO,
  PDF_TEXT_INTRO,
  callOpenRouterWithContext,
  claimJob,
  cleanString,
  consolidateExtractionPayloads,
  corsHeaders,
  detectErrorCode,
  isGeminiAccessErrorCode,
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
import { DAILY_QUOTA_WAIT_MESSAGE, isDailyQuotaMessage } from "../_shared/process_pdf_retry.ts";
import { extractPdfLayoutPages } from "../_shared/pdf_layout_text.ts";
import { summarizePdfText } from "../_shared/pdf_text_quality.ts";
import { selectInvoiceText, selectScannedInvoicePages } from "../_shared/invoice_pages.ts";
import {
  buildContratosBlock,
  findContratosMatch,
  loadFaturasByIds,
  mergeWithContratos,
  type ContratosBlock,
  type ContratosMatch,
} from "../_shared/contratos_invoice_match.ts";

// Texto primeiro: o texto do PDF e tirado uma vez, guardado no job e usado nas novas tentativas,
// sem baixar o PDF do Storage de novo. O PDF so vai para a IA quando falta texto em alguma pagina
// ou quando o resultado pelo texto vem sem credor, valor ou nota fiscal.
const PDF_TEXT_FIRST = (Deno.env.get("PROCESS_PDF_TEXT_FIRST") ?? "true") !== "false";
const PDF_TEXT_MAX_CHARS = Number(Deno.env.get("PROCESS_PDF_TEXT_MAX_CHARS") ?? "400000");
const PDF_TEXT_MAX_PAGES = Number(Deno.env.get("PROCESS_PDF_TEXT_MAX_PAGES") ?? "300");
// O plano B (OpenRouter) com o texto fica desligado: o modelo gratuito configurado pode guardar o que recebe,
// e o processo tem CPF e dados bancarios. So ligar depois de decidir isso.
const PDF_TEXT_OPENROUTER_FALLBACK = Deno.env.get("PROCESS_PDF_TEXT_OPENROUTER_FALLBACK") === "true";
// So a nota: em processo de pagamento a empresa, manda a IA so as paginas da nota fiscal, a capa e o que faltar
// na nota (dados bancarios, retencoes, empenho). Sem nota achada com seguranca, ou processo de bolsa, vai o processo inteiro.
const PDF_INVOICE_ONLY = (Deno.env.get("PROCESS_PDF_INVOICE_ONLY") ?? "true") !== "false";
// Nota escaneada: quando a nota nao tem texto, vai a IA um PDF so com as paginas sem texto (ate 10), junto com o texto
// da capa, dos dados bancarios e das retencoes. Um pedido so, no lugar do processo inteiro em blocos.
const PDF_SCANNED_INVOICE = (Deno.env.get("PROCESS_PDF_SCANNED_INVOICE") ?? "true") !== "false";
const SCANNED_INVOICE_MAX_BYTES = Number(Deno.env.get("PROCESS_PDF_SCANNED_MAX_BYTES") ?? String(12 * 1024 * 1024));
const SCANNED_INVOICE_INTRO = `O PDF anexo traz so as paginas escaneadas (sem texto) do processo; a nota fiscal deve estar nelas.
O texto abaixo veio das paginas com texto: a capa, os dados bancarios, as retencoes e linhas soltas com empenho ou contrato.
Em tabelas, " | " separa as colunas. O credor e quem emitiu a nota.`;

// Orcamento de tempo de cada execucao. A Edge Function e encerrada perto de 150 s; se isso acontece no meio,
// o job fica em "processing" sem ninguem retomar. Antes de cada pedido ao Gemini o worker confere o tempo que
// resta e limita a espera a ele. Sem tempo, devolve o job para a fila (worker_limit), com o que ja foi guardado.
const WORKER_BUDGET_MS = Number(Deno.env.get("PROCESS_PDF_WORKER_BUDGET_MS") ?? "125000");
const MIN_GEMINI_WINDOW_MS = 15_000;
const jobDeadlines = new Map<string, number>();

// Nota do Contratos.gov.br: quando o CNPJ e a nota do processo casam com um instrumento de cobranca lancado pelo
// fiscal (contratos_api_faturas), fornecedor, nota, valor bruto, contrato e empenho vem de la e aparecem no painel
// antes da IA. A IA fica com dados bancarios e retencoes, e a conferencia de notas (2o pedido) nao roda.
// Na duvida (dois candidatos, outro fornecedor) nada do Contratos e usado. PROCESS_PDF_CONTRATOS_MATCH=false desliga.
const PDF_CONTRATOS_MATCH = (Deno.env.get("PROCESS_PDF_CONTRATOS_MATCH") ?? "true") !== "false";
const CONTRATOS_FOCUS_INTRO = `A nota fiscal deste processo ja foi conferida no Contratos.gov.br (fornecedor, numero, data, valor bruto e empenho).
Concentre-se nos dados bancarios do credor e nas retencoes (ISS, INSS, IR, CSLL, COFINS, PIS/PASEP e se e optante do Simples Nacional).
Mesmo assim, preencha o JSON inteiro com o que estiver no texto.`;
// Por execucao: a nota casada e o texto inteiro lido do PDF (so para o casamento; o que vai a IA continua o mesmo).
const jobContratos = new Map<string, ContratosBlock>();
const jobMatchTexts = new Map<string, string>();

function geminiTimeoutFor(job: ExtractionJobRow) {
  const deadline = jobDeadlines.get(job.id) ?? Date.now() + WORKER_BUDGET_MS;
  const left = deadline - Date.now() - 5_000;
  if (left < MIN_GEMINI_WINDOW_MS) {
    throw Object.assign(
      new Error("worker_limit: sem tempo para outro pedido ao Gemini nesta execucao; o job volta para a fila."),
      { code: "worker_limit" },
    );
  }
  return left;
}

function errorCodeOf(error: unknown) {
  return error && typeof error === "object" && "code" in error && (error as { code?: string }).code
    ? String((error as { code?: string }).code)
    : detectErrorCode({ error });
}

// Erros passageiros: o job tenta de novo depois, com o que ja guardou (texto ou paginas escolhidas).
function isTransientProviderError(error: unknown) {
  const code = errorCodeOf(error);
  return code === "provider_rate_limit" || code === "provider_timeout" || code === "worker_limit";
}

// O job e reaproveitado quando o processo e mandado de novo (nova rodada, talvez outro PDF).
// Texto e resumo de outra rodada nao valem: a leitura recomeca.
function forgetPdfTextFromOtherRun(job: ExtractionJobRow) {
  const meta = job.pdf_text_meta;
  if (meta && meta.run_id !== job.current_run_id) {
    job.pdf_text = null;
    job.pdf_text_meta = null;
  }
}

function isInvoiceScope(job: ExtractionJobRow) {
  return job.pdf_text_meta?.scope === "nota_fiscal";
}

function isScannedInvoiceScope(job: ExtractionJobRow) {
  return job.pdf_text_meta?.scope === "nota_escaneada";
}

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
    pdf_text: null,
  });
}

function usedFallbackProvider(job: ExtractionJobRow, provider: string) {
  const providerOrder = Array.isArray(job.provider_order) ? job.provider_order : [];
  return providerOrder.length > 0 && String(providerOrder[0]) !== provider;
}

async function markJobFailed(job: ExtractionJobRow, processo: ProcessRecord, code: string, message: string, retryable = false) {
  const retryPlan = planJobRetry(job, code, retryable, message);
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
    ...(shouldRetry ? {} : { pdf_text: null }),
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
  pdfBytes: Uint8Array | null,
  processoNumeroAtual: string | null,
  pdfText: string | null = null,
): Promise<ExtractionPayload> {
  if (payload.notas_fiscais.length > 1) return payload;
  if (!pdfBytes && !pdfText) return payload;
  // Com so a nota, todas as paginas de nota ja foram para a IA: conferir de novo seria um pedido a mais a toa.
  if (pdfText && isInvoiceScope(job)) return payload;

  try {
    // Com o PDF em memoria, confere no PDF. Numa nova tentativa sem o PDF baixado, confere no texto guardado.
    const verification = pdfBytes
      ? await callGeminiWithPdfBytes(
        pdfBytes,
        processoNumeroAtual,
        "invoice-verification",
        null,
        INVOICE_VERIFICATION_PROMPT,
        usageContextFor(job, "extracao_pdf_conferencia_notas"),
        geminiTimeoutFor(job),
      )
      : await callGeminiWithText(
        String(pdfText),
        processoNumeroAtual,
        "invoice-verification-text",
        INVOICE_VERIFICATION_PROMPT,
        usageContextFor(job, "extracao_pdf_conferencia_notas"),
        undefined,
        geminiTimeoutFor(job),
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

function withContratosFocus(job: ExtractionJobRow, intro: string) {
  return jobContratos.has(job.id) ? `${intro}\n\n${CONTRATOS_FOCUS_INTRO}` : intro;
}

// Resultado da IA ja junto com a nota do Contratos (quando houve casamento).
function withContratos(job: ExtractionJobRow, payload: ExtractionPayload): { payload: ExtractionPayload; block: ContratosBlock | null } {
  const block = jobContratos.get(job.id);
  return block ? mergeWithContratos(payload, block) : { payload, block: null };
}

// Para decidir se o resultado basta: com a nota do Contratos, credor, nota e valor ja estao garantidos.
function checkWithContratos(job: ExtractionJobRow, payload: ExtractionPayload, validation: ExtractionValidation) {
  const merged = withContratos(job, payload);
  if (!merged.block) return { payload, validation };
  return { payload: merged.payload, validation: validatePayload(merged.payload, "gemini") };
}

function contratosMatchSummary(match: ContratosMatch) {
  return {
    status: match.status,
    rule: match.rule,
    candidates: match.candidates,
    fatura_ids: match.faturas.map((fatura) => fatura.id),
    checked_at: new Date().toISOString(),
  };
}

// Mostra no painel, antes da IA, o que veio do Contratos. Banco e retencoes continuam os que ja estavam.
async function showContratosData(job: ExtractionJobRow, processo: ProcessRecord, block: ContratosBlock) {
  const existingDados = processo.dados_completos && typeof processo.dados_completos === "object" && !Array.isArray(processo.dados_completos)
    ? processo.dados_completos as Record<string, unknown>
    : {};
  const beneficiario = block.fornecedor ?? cleanString(processo.beneficiario);
  const cpfCnpj = block.cpf_cnpj ?? cleanString(processo.cpf_cnpj);
  const contrato = block.contrato_numero ?? cleanString(processo.contrato);
  const { error } = await supabase
    .from("processos")
    .update({
      beneficiario,
      cpf_cnpj: cpfCnpj,
      contrato,
      dados_completos: {
        ...existingDados,
        beneficiario,
        cpf_cnpj: cpfCnpj,
        contrato_numero: contrato,
        val_nf: block.val_nf,
        notas_fiscais: block.notas_fiscais,
        empenhos: block.empenhos,
        contratos_instrumento_cobranca: block,
      },
      updated_at: new Date().toISOString(),
    })
    .eq("tenant_id", job.tenant_id)
    .eq("suap_id", job.suap_id);
  if (error) console.warn("[process-pdf-worker] Could not show the Contratos invoice before the AI:", error.message);
}

// Casa o processo com a nota lancada no Contratos.gov.br. O resultado fica no job (pdf_text_meta.contratos_match),
// e a nova tentativa so recarrega as mesmas notas. Qualquer erro aqui so desliga o casamento: a IA segue como antes.
async function applyContratosMatch(job: ExtractionJobRow, processo: ProcessRecord) {
  if (!PDF_CONTRATOS_MATCH || jobContratos.has(job.id)) return;
  const meta = job.pdf_text_meta ?? null;
  const previous = meta?.contratos_match as { status?: string; rule?: string; fatura_ids?: unknown } | undefined;
  try {
    let match: ContratosMatch;
    if (previous) {
      const ids = Array.isArray(previous.fatura_ids) ? previous.fatura_ids.map(String) : [];
      if (previous.status !== "matched" || ids.length === 0) return;
      const faturas = await loadFaturasByIds(supabase, ids);
      if (faturas.length !== ids.length) return;
      match = { status: "matched", rule: String(previous.rule ?? "tentativa_anterior"), faturas, candidates: faturas.length };
    } else {
      const text = jobMatchTexts.get(job.id) ?? cleanString(job.pdf_text);
      if (!text) return;
      match = await findContratosMatch(supabase, text, cleanString(processo.num_processo));
      const summary = contratosMatchSummary(match);
      console.log(`[process-pdf-worker] Contratos match for ${job.id}: ${JSON.stringify(summary)}`);
      if (meta) {
        job.pdf_text_meta = { ...meta, contratos_match: summary };
        await updateJob(job.id, { pdf_text_meta: job.pdf_text_meta });
      }
    }
    if (match.status !== "matched") return;
    const block = buildContratosBlock(match);
    jobContratos.set(job.id, block);
    await showContratosData(job, processo, block);
  } catch (error) {
    console.warn("[process-pdf-worker] Contratos match skipped:", error instanceof Error ? error.message : String(error));
  }
}

async function persistSuccess(
  job: ExtractionJobRow,
  processo: ProcessRecord,
  payload: ExtractionPayload,
  provider: ProviderName,
  pdfBytes: Uint8Array | null,
  pdfText: string | null = null,
) {
  const contratos = withContratos(job, payload);
  // Com a nota do Contratos, a conferencia de notas (2o pedido a IA) nao e necessaria.
  const completePayload = contratos.block
    ? contratos.payload
    : await ensureInvoiceCompleteness(job, payload, pdfBytes, cleanString(processo.num_processo), pdfText);
  const validation = validatePayload(completePayload, provider);
  const processStatus = validation.ok ? "success" : "incomplete_extraction";
  const updatePayload = buildUpdatePayload(processo, completePayload, processStatus);
  updatePayload.dados_completos = {
    ...updatePayload.dados_completos,
    // Notas e valor ficam exatamente os do Contratos, sem somar com notas lidas pela IA numa rodada anterior.
    ...(contratos.block
      ? {
        notas_fiscais: contratos.block.notas_fiscais,
        val_nf: contratos.block.val_nf,
        contratos_instrumento_cobranca: contratos.block,
      }
      : {}),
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
      contratos_match: contratos.block
        ? { regra: contratos.block.regra, fatura_ids: contratos.block.fatura_ids, divergencias: contratos.block.divergencias }
        : null,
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

// O resultado pelo texto so vale se trouxer credor e algum valor ou nota fiscal; senao, vai o PDF.
function isTextResultComplete(payload: ExtractionPayload) {
  return Boolean(cleanString(payload.beneficiario)) && (hasUsableInvoice(payload) || Boolean(cleanString(payload.val_nf)));
}

function hasUsablePdfText(job: ExtractionJobRow) {
  const meta = job.pdf_text_meta;
  return Boolean(cleanString(job.pdf_text)) && meta?.usable === true && meta?.text_incomplete !== true;
}

async function markPdfTextIncomplete(job: ExtractionJobRow, details: string) {
  const meta = { ...(job.pdf_text_meta ?? {}), text_incomplete: true, text_incomplete_details: details.slice(0, 300) };
  job.pdf_text_meta = meta;
  job.pdf_text = null;
  await updateJob(job.id, { pdf_text: null, pdf_text_meta: meta });
}

async function tryOpenRouterWithPdfText(job: ExtractionJobRow, processo: ProcessRecord, pdfText: string, pdfBytes: Uint8Array | null) {
  if (!PDF_TEXT_OPENROUTER_FALLBACK || !OPENROUTER_API_KEY || pdfText.length > OPENROUTER_CONTEXT_LIMIT) return false;
  if (!contextAllowsSharedFallbacks()) return false;
  try {
    const openrouter = await callOpenRouterWithContext(pdfText, cleanString(processo.num_processo));
    if (!openrouter.validation.ok || !isTextResultComplete(openrouter.extracted)) return false;
    await persistSuccess(job, processo, openrouter.extracted, "openrouter", pdfBytes, pdfText);
    return true;
  } catch (error) {
    console.warn("[process-pdf-worker] OpenRouter with PDF text failed:", error instanceof Error ? error.message : String(error));
    return false;
  }
}

// Devolve true quando terminou pelo texto. Devolve false quando o texto nao bastou e o PDF precisa ir.
// Erro de cota sobe para o job esperar, com o texto guardado para a proxima tentativa.
async function runTextFirstPath(job: ExtractionJobRow, processo: ProcessRecord, pdfText: string, pdfBytes: Uint8Array | null) {
  const processoNumeroAtual = cleanString(processo.num_processo);
  await updateProcessStatus(job.tenant_id, job.suap_id, "processing_extraction");
  let result: Awaited<ReturnType<typeof callGeminiWithText>>;
  try {
    result = isInvoiceScope(job)
      ? await callGeminiWithText(
        pdfText,
        processoNumeroAtual,
        "text-invoice",
        undefined,
        usageContextFor(job, "extracao_texto_nota_fiscal"),
        withContratosFocus(job, INVOICE_TEXT_INTRO),
        geminiTimeoutFor(job),
      )
      : await callGeminiWithText(
        pdfText,
        processoNumeroAtual,
        "text",
        undefined,
        usageContextFor(job, "extracao_texto_pdf"),
        withContratosFocus(job, PDF_TEXT_INTRO),
        geminiTimeoutFor(job),
      );
  } catch (error) {
    if (detectErrorCode({ error }) === "provider_rate_limit") {
      if (await tryOpenRouterWithPdfText(job, processo, pdfText, pdfBytes)) return true;
      throw error;
    }
    // Gemini sobrecarregado (503), demora ou falta de tempo nesta execucao: o texto continua valendo.
    // Tenta de novo depois com o mesmo texto, sem baixar o PDF e sem cair no processo inteiro.
    if (isTransientProviderError(error)) throw error;
    await markPdfTextIncomplete(job, error instanceof Error ? error.message : String(error));
    return false;
  }
  const textCheck = checkWithContratos(job, result.extracted, result.validation);
  if (textCheck.validation.ok && isTextResultComplete(textCheck.payload)) {
    await persistSuccess(job, processo, result.extracted, "gemini", pdfBytes, pdfText);
    return true;
  }
  await markPdfTextIncomplete(job, textCheck.validation.ok ? "sem credor, valor ou nota fiscal" : textCheck.validation.details.join(", "));
  return false;
}

// Tira o texto uma vez por job e guarda. Devolve o texto quando ele pode ir no lugar do PDF.
async function preparePdfText(job: ExtractionJobRow, pdfBytes: Uint8Array): Promise<string | null> {
  if (job.pdf_text_meta) return hasUsablePdfText(job) ? String(job.pdf_text) : null;
  // Marca antes de ler: se a leitura derrubar a funcao (tempo ou memoria), a proxima tentativa vai direto pelo PDF.
  job.pdf_text_meta = { usable: false, reason: "leitura_interrompida", run_id: job.current_run_id, started_at: new Date().toISOString() };
  await updateJob(job.id, { pdf_text_meta: job.pdf_text_meta });
  const startedAt = Date.now();
  const pages = await extractPdfLayoutPages(pdfBytes, PDF_TEXT_MAX_PAGES);
  const { text, summary } = pages
    ? summarizePdfText(pages, PDF_TEXT_MAX_CHARS)
    : { text: "", summary: { usable: false, reason: "leitura_falhou" } };
  let meta: Record<string, unknown> = { ...summary, scope: "processo", run_id: job.current_run_id, extracted_at: new Date().toISOString(), extract_ms: Date.now() - startedAt };
  if (pages && PDF_CONTRATOS_MATCH) jobMatchTexts.set(job.id, pages.join("\n"));
  job.pdf_text = summary.usable ? text : null;
  if (PDF_INVOICE_ONLY && pages) {
    const selection = selectInvoiceText(pages);
    meta.invoice_selection = selection.reason;
    if (
      PDF_SCANNED_INVOICE
      && !selection.confident
      && (selection.reason === "nota_nao_encontrada" || selection.reason === "nota_sem_texto")
    ) {
      const scanned = selectScannedInvoicePages(pages);
      meta.scanned_selection = scanned.reason;
      if (scanned.ok && scanned.context.length <= PDF_TEXT_MAX_CHARS) {
        meta = {
          ...meta,
          usable: false,
          scope: "nota_escaneada",
          scan_pages: scanned.scan_pages,
          context_pages: scanned.context_pages,
        };
        // Guarda so o texto de apoio; o texto inteiro nao vai, porque ha paginas sem texto.
        job.pdf_text = scanned.context;
      }
    }
    if (selection.confident && selection.text.length <= PDF_TEXT_MAX_CHARS) {
      meta = {
        ...meta,
        usable: true,
        scope: "nota_fiscal",
        invoice_pages: selection.invoice_pages,
        extra_pages: selection.extra_pages,
        chars: selection.text.length,
        full_text_usable: summary.usable,
      };
      job.pdf_text = selection.text;
    }
  }
  job.pdf_text_meta = meta;
  await updateJob(job.id, { pdf_text: job.pdf_text, pdf_text_meta: meta });
  console.log(`[process-pdf-worker] PDF text for ${job.id}: ${JSON.stringify({ scope: meta.scope, invoice_selection: meta.invoice_selection, scanned_selection: meta.scanned_selection, scan_pages: meta.scan_pages, invoice_pages: meta.invoice_pages, usable: meta.usable, reason: summary.reason, page_count: (summary as { page_count?: number }).page_count, chars: meta.chars, pages_without_text: (summary as { pages_without_text?: number[] }).pages_without_text?.length })}`);
  // Na nota escaneada o texto guardado e so o de apoio: nao vai sozinho no lugar do PDF.
  return meta.usable === true ? job.pdf_text : null;
}

async function buildPdfWithPages(pdfBytes: Uint8Array, pageNumbers: number[]) {
  const source = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const indexes = pageNumbers.map((number) => number - 1).filter((index) => index >= 0 && index < source.getPageCount());
  if (indexes.length === 0) throw new Error("nenhuma das paginas escolhidas existe no PDF");
  const target = await PDFDocument.create();
  const copied = await target.copyPages(source, indexes);
  copied.forEach((page) => target.addPage(page));
  return await target.save();
}

// Desiste do caminho da nota escaneada; daqui em diante o job vai pelo processo inteiro.
async function dropScannedInvoiceScope(job: ExtractionJobRow, details: string) {
  const meta = {
    ...(job.pdf_text_meta ?? {}),
    scope: "processo",
    scanned_incomplete: true,
    scanned_incomplete_details: details.slice(0, 300),
  };
  job.pdf_text_meta = meta;
  job.pdf_text = null;
  await updateJob(job.id, { pdf_text: null, pdf_text_meta: meta });
}

// Devolve true quando terminou so com as paginas escaneadas. False: segue o processo inteiro.
// Erro passageiro (cota, 503, tempo) sobe, e a nova tentativa repete este caminho.
async function runScannedInvoicePath(job: ExtractionJobRow, processo: ProcessRecord, pdfBytes: Uint8Array) {
  const meta = job.pdf_text_meta ?? {};
  const pageNumbers = Array.isArray(meta.scan_pages) ? (meta.scan_pages as unknown[]).map(Number).filter(Number.isFinite) : [];
  if (pageNumbers.length === 0) {
    await dropScannedInvoiceScope(job, "sem paginas escolhidas");
    return false;
  }
  let scannedPdf: Uint8Array;
  try {
    scannedPdf = await buildPdfWithPages(pdfBytes, pageNumbers);
  } catch (error) {
    await dropScannedInvoiceScope(job, `nao montou o PDF das paginas: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
  if (scannedPdf.byteLength > SCANNED_INVOICE_MAX_BYTES) {
    await dropScannedInvoiceScope(job, `PDF das paginas escaneadas com ${scannedPdf.byteLength} bytes`);
    return false;
  }

  const processoNumeroAtual = cleanString(processo.num_processo);
  await updateProcessStatus(job.tenant_id, job.suap_id, "processing_extraction");
  await extendLease(job.id);
  console.log(`[process-pdf-worker] Scanned invoice for ${job.id}: pages ${pageNumbers.join(",")}, ${scannedPdf.byteLength} bytes`);
  let result: Awaited<ReturnType<typeof callGeminiWithPdfBytes>>;
  try {
    result = await callGeminiWithPdfBytes(
      scannedPdf,
      processoNumeroAtual,
      "scanned-invoice",
      `${withContratosFocus(job, SCANNED_INVOICE_INTRO)}\n\n${cleanString(job.pdf_text) ?? ""}`,
      undefined,
      usageContextFor(job, "extracao_pdf_nota_escaneada"),
      geminiTimeoutFor(job),
    );
  } catch (error) {
    if (isTransientProviderError(error)) throw error;
    await dropScannedInvoiceScope(job, error instanceof Error ? error.message : String(error));
    return false;
  }
  const scannedCheck = checkWithContratos(job, result.extracted, result.validation);
  if (scannedCheck.validation.ok && isTextResultComplete(scannedCheck.payload)) {
    // Sem PDF nem texto inteiro aqui: a conferencia de notas (2o pedido) fica de fora, como no caminho so da nota.
    await persistSuccess(job, processo, result.extracted, "gemini", null, null);
    return true;
  }
  await dropScannedInvoiceScope(job, scannedCheck.validation.ok ? "sem credor, valor ou nota fiscal" : scannedCheck.validation.details.join(", "));
  return false;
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
      geminiTimeoutFor(job),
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
  if (geminiError && errorCodeOf(geminiError) === "worker_limit") throw geminiError;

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
      geminiTimeoutFor(job),
    );
    await updateChunk(job.id, chunk.chunkIndex, {
      page_start: chunk.pageStart,
      page_end: chunk.pageEnd,
      status: result.validation.ok ? "completed" : "failed",
      provider: "gemini",
      partial_result: {
        extracted: result.extracted,
        validation: result.validation,
        run_id: job.current_run_id,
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
    if (detectErrorCode({ error }) === "provider_rate_limit" || errorCodeOf(error) === "worker_limit") throw error;
    if (isGeminiAccessErrorCode(detectErrorCode({ error }))) throw error;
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

// Blocos que uma execucao anterior da mesma rodada ja leu (o worker pode ter parado por tempo no meio).
// Evita pagar de novo. Blocos de outra rodada (o processo mandado de novo, talvez com outro PDF) nao valem.
async function loadCompletedChunks(jobId: string, runId: string | null) {
  const done = new Map<string, ExtractionPayload>();
  const { data, error } = await supabase
    .from("process_extraction_job_chunks")
    .select("chunk_index, page_start, page_end, status, partial_result")
    .eq("job_id", jobId)
    .eq("status", "completed");
  if (error || !data) return done;
  for (const row of data as Array<Record<string, unknown>>) {
    const partial = row.partial_result as { extracted?: ExtractionPayload; validation?: { ok?: boolean }; run_id?: string | null } | null;
    if (runId && partial?.run_id === runId && partial.extracted && partial.validation?.ok) {
      done.set(`${row.chunk_index}:${row.page_start}:${row.page_end}`, partial.extracted);
    }
  }
  return done;
}

async function runHeavyPdfPath(job: ExtractionJobRow, processo: ProcessRecord, pdfBytes: Uint8Array, contextText: string | null) {
  const processoNumeroAtual = cleanString(processo.num_processo);
  await updateProcessStatus(job.tenant_id, job.suap_id, "processing_chunks");
  const chunks = await splitPdfIntoChunks(pdfBytes);
  const alreadyDone = await loadCompletedChunks(job.id, job.current_run_id);
  const keyOf = (chunk: { chunkIndex: number; pageStart: number; pageEnd: number }) => `${chunk.chunkIndex}:${chunk.pageStart}:${chunk.pageEnd}`;
  await initializeChunkRows(job.id, chunks.filter((chunk) => !alreadyDone.has(keyOf(chunk))));
  if (alreadyDone.size > 0) console.log(`[process-pdf-worker] Resuming ${job.id}: ${alreadyDone.size} of ${chunks.length} chunks already read`);

  const partialPayloads: ExtractionPayload[] = [];
  try {
    for (const chunk of chunks) {
      const saved = alreadyDone.get(keyOf(chunk));
      if (saved) {
        partialPayloads.push(saved);
        continue;
      }
      await extendLease(job.id);
      const result = await processChunk(job, processoNumeroAtual, chunk);
      if (result?.validation.ok) {
        partialPayloads.push(result.extracted);
      }
    }
  } catch (geminiError) {
    // Falta de tempo: os blocos ja lidos ficam guardados e a proxima execucao continua de onde parou.
    if (errorCodeOf(geminiError) === "worker_limit") throw geminiError;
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

// Se outro job ja bateu na cota diaria do Gemini e espera a virada, este job espera tambem, sem baixar
// o PDF do Storage (cada download conta no trafego de saida do Supabase).
async function findActiveDailyQuotaBlock(jobId: string): Promise<string | null> {
  const minimumWait = new Date(Date.now() + 30 * 60_000).toISOString();
  const { data, error } = await supabase
    .from("process_extraction_jobs")
    .select("next_retry_at,last_error_message")
    .neq("id", jobId)
    .eq("status", "retryable")
    .eq("last_error_code", "provider_rate_limit")
    .gt("next_retry_at", minimumWait)
    .order("next_retry_at", { ascending: false })
    .limit(20);
  if (error) {
    console.warn("[process-pdf-worker] Could not check the Gemini daily quota block:", error.message);
    return null;
  }
  const blocker = (data ?? []).find((row) => isDailyQuotaMessage(row.last_error_message as string | null));
  return blocker ? String(blocker.next_retry_at) : null;
}

async function deferForDailyQuota(job: ExtractionJobRow, processo: ProcessRecord | null, until: string) {
  await updateJob(job.id, {
    status: "retryable",
    lease_expires_at: null,
    finished_at: null,
    last_error_code: "provider_rate_limit",
    last_error_message: DAILY_QUOTA_WAIT_MESSAGE,
    attempt_count: Math.max(job.attempt_count - 1, 0),
    next_retry_at: until,
  });
  if (!processo) return;
  const existingDados = processo.dados_completos && typeof processo.dados_completos === "object" && !Array.isArray(processo.dados_completos)
    ? processo.dados_completos as Record<string, unknown>
    : {};
  const existingJob = existingDados.extraction_job && typeof existingDados.extraction_job === "object"
    ? existingDados.extraction_job as Record<string, unknown>
    : {};
  const { error } = await supabase
    .from("processos")
    .update({
      status: "queued_extraction",
      dados_completos: {
        ...existingDados,
        extraction_job: {
          ...existingJob,
          last_error_code: "provider_rate_limit",
          last_error_message: DAILY_QUOTA_WAIT_MESSAGE,
          next_retry_at: until,
          updated_at: new Date().toISOString(),
        },
      },
    })
    .eq("tenant_id", job.tenant_id)
    .eq("suap_id", job.suap_id);
  if (error) console.warn("[process-pdf-worker] Could not update the process while waiting for the quota:", error.message);
}

async function processJob(job: ExtractionJobRow): Promise<"completed" | "deferred"> {
  const keyAccess = await resolveGeminiKeyForUser(job.tenant_id);
  if (!keyAccess.allowed) throw new GeminiKeyRequiredError();
  return await runWithGeminiKey(keyAccess, () => processJobWithKey(job));
}

async function processJobWithKey(job: ExtractionJobRow): Promise<"completed" | "deferred"> {
  forgetPdfTextFromOtherRun(job);
  const processo = await fetchProcessRecord(job.tenant_id, job.suap_id);
  const canSkipQuotaGate = PDF_TEXT_OPENROUTER_FALLBACK && hasUsablePdfText(job);
  const quotaBlockedUntil = canSkipQuotaGate ? null : await findActiveDailyQuotaBlock(job.id);
  if (quotaBlockedUntil) {
    console.log(`[process-pdf-worker] Gemini daily quota exhausted; deferring ${job.id} until ${quotaBlockedUntil} without downloading the PDF`);
    await deferForDailyQuota(job, processo, quotaBlockedUntil);
    return "deferred";
  }
  const inputStartedAt = Date.now();
  await updateExtractionRun(job.current_run_id, {
    status: "processing",
    started_at: new Date().toISOString(),
  });

  // Nova tentativa com o texto ja guardado: nao baixa o PDF.
  if (PDF_TEXT_FIRST && hasUsablePdfText(job)) {
    console.log(`[process-pdf-worker] Retrying ${job.id} with the stored PDF text, without downloading the PDF`);
    await applyContratosMatch(job, processo);
    if (await runTextFirstPath(job, processo, String(job.pdf_text), null)) return "completed";
  }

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
  if (PDF_TEXT_FIRST) {
    const pdfText = await preparePdfText(job, input.bytes);
    await extendLease(job.id);
    await applyContratosMatch(job, processo);
    if (pdfText && await runTextFirstPath(job, processo, pdfText, input.bytes)) return "completed";
    if (isScannedInvoiceScope(job)) {
      await extendLease(job.id);
      if (await runScannedInvoicePath(job, processo, input.bytes)) return "completed";
    }
  }
  if (inspection.isHeavy) {
    await runHeavyPdfPath(job, processo, input.bytes, cleanString(job.context_text));
    return "completed";
  }

  await runLightPdfPath(job, processo, input.bytes, cleanString(job.context_text));
  return "completed";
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

    jobDeadlines.set(claimed.id, Date.now() + WORKER_BUDGET_MS);
    try {
      const outcome = await processJob(claimed);
      return jsonResponse({
        success: true,
        job_id: claimed.id,
        suap_id: claimed.suap_id,
        status: outcome === "deferred" ? "retryable" : "completed",
      }, outcome === "deferred" ? 202 : 200);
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
    } finally {
      jobDeadlines.delete(claimed.id);
      jobContratos.delete(claimed.id);
      jobMatchTexts.delete(claimed.id);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes("Unauthorized worker request") ? 401 : 500;
    console.error("[process-pdf-worker] Fatal error:", message);
    return jsonResponse({ error: message }, status);
  }
});
