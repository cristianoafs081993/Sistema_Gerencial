// Registro do uso de IA (tokens) em public.ai_usage_events.
// Usado pela simulação de custo da IA (get_ai_cost_simulation). Falhas aqui nunca
// interrompem a extração: o registro é só observabilidade.

export type AiUsageContext = {
  userId?: string | null;
  feature: string;
  jobId?: string | null;
  runId?: string | null;
  keySource?: "siages" | "usuario";
};

export type GeminiUsage = {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  documentTokens: number;
};

export type InsertClient = {
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;
  };
};

const toCount = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
};

/** Lê o usageMetadata de uma resposta do Gemini (generateContent). */
export function extractGeminiUsage(response: unknown): GeminiUsage | null {
  const usage = (response as { usageMetadata?: Record<string, unknown> } | null)?.usageMetadata;
  if (!usage || typeof usage !== "object") return null;

  const details = Array.isArray(usage.promptTokensDetails) ? usage.promptTokensDetails : [];
  const documentTokens = details.reduce((total: number, detail: unknown) => {
    const modality = String((detail as { modality?: unknown })?.modality ?? "").toUpperCase();
    return modality === "DOCUMENT" || modality === "IMAGE"
      ? total + toCount((detail as { tokenCount?: unknown }).tokenCount)
      : total;
  }, 0);

  return {
    inputTokens: toCount(usage.promptTokenCount),
    outputTokens: toCount(usage.candidatesTokenCount),
    thinkingTokens: toCount(usage.thoughtsTokenCount),
    documentTokens,
  };
}

export function buildAiUsageRow(
  context: AiUsageContext,
  provider: string,
  model: string,
  usage: GeminiUsage,
) {
  return {
    user_id: context.userId ?? null,
    feature: context.feature,
    provider,
    model,
    key_source: context.keySource ?? "siages",
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    thinking_tokens: usage.thinkingTokens,
    document_tokens: usage.documentTokens,
    job_id: context.jobId ?? null,
    run_id: context.runId ?? null,
  };
}

/** Grava o uso; nunca lança erro. */
export async function recordAiUsage(
  client: InsertClient,
  context: AiUsageContext | null | undefined,
  provider: string,
  model: string,
  response: unknown,
) {
  if (!context) return;
  try {
    const usage = extractGeminiUsage(response);
    if (!usage) return;
    const { error } = await client.from("ai_usage_events").insert(buildAiUsageRow(context, provider, model, usage));
    if (error) console.warn("[ai-usage] Falha ao registrar uso:", error.message);
  } catch (error) {
    console.warn("[ai-usage] Falha ao registrar uso:", error instanceof Error ? error.message : String(error));
  }
}
