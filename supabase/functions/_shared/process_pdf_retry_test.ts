import { DAILY_QUOTA_WAIT_MESSAGE, isDailyQuotaMessage, nextDailyQuotaReset, planRetry } from "./process_pdf_retry.ts";

const limits = { maxAttempts: 3, maxRateLimitRetries: 16 };
const now = Date.UTC(2026, 11, 3, 12, 0, 0);
const minutesAfter = (iso: string | null) => (Date.parse(String(iso)) - now) / 60_000;
function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

Deno.test("cota do Gemini reenfileira com backoff e devolve a tentativa", () => {
  const first = planRetry({ attempt_count: 1, rate_limit_retries: 0 }, "provider_rate_limit", true, limits, now);
  assert(first.retry && first.attemptCount === 0 && first.rateLimitRetries === 1, "primeira cota deve reenfileirar");
  assert(minutesAfter(first.nextRetryAt) === 15, "primeira espera deve ser 15 min");

  const later = planRetry({ attempt_count: 3, rate_limit_retries: 5 }, "provider_rate_limit", true, limits, now);
  assert(later.retry && later.attemptCount === 2, "cota nao consome tentativas regulares");
  assert(minutesAfter(later.nextRetryAt) === 180, "espera limitada a 3 h");
});

Deno.test("cota esgota apos o limite de novas tentativas", () => {
  const plan = planRetry({ attempt_count: 1, rate_limit_retries: 16 }, "provider_rate_limit", true, limits, now);
  assert(!plan.retry && plan.nextRetryAt === null, "deve falhar ao esgotar o limite");
});

Deno.test("outros erros transitorios agendam nova tentativa e respeitam o maximo", () => {
  const retry = planRetry({ attempt_count: 2 }, "provider_timeout", true, limits, now);
  assert(retry.retry && minutesAfter(retry.nextRetryAt) === 4, "timeout deve reenfileirar em 4 min");
  const exhausted = planRetry({ attempt_count: 3 }, "provider_timeout", true, limits, now);
  assert(!exhausted.retry, "nao deve passar do maximo de tentativas");
  const fatal = planRetry({ attempt_count: 1 }, "schema_invalid", false, limits, now);
  assert(!fatal.retry, "erro nao transitorio falha direto");
});

Deno.test("cota diaria do Gemini espera a virada no Pacifico, sem gastar tentativa", () => {
  const message = 'provider unavailable: gemini 429 {"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20 per day"}}';
  // 2026-12-03 12:00 UTC = 04:00 no Pacifico (PST, UTC-8): proxima meia-noite = 2026-12-04 08:00 UTC.
  const plan = planRetry({ attempt_count: 1, rate_limit_retries: 2 }, "provider_rate_limit", true, limits, now, message);
  assert(plan.retry && plan.attemptCount === 0 && plan.rateLimitRetries === 3, "cota diaria deve reenfileirar");
  assert(plan.nextRetryAt === "2026-12-04T08:10:00.000Z", `espera ate a virada + 10 min, veio ${plan.nextRetryAt}`);
});

Deno.test("limite por minuto continua com o backoff curto", () => {
  const plan = planRetry({ attempt_count: 1, rate_limit_retries: 0 }, "provider_rate_limit", true, limits, now, "provider unavailable: gemini 429 Quota exceeded per minute");
  assert(minutesAfter(plan.nextRetryAt) === 15, "limite por minuto mantem 15 min");
});

Deno.test("virada da cota respeita o horario de verao do Pacifico", () => {
  // 2026-07-01 20:00 UTC = 13:00 PDT (UTC-7): proxima meia-noite = 2026-07-02 07:00 UTC.
  assert(nextDailyQuotaReset(Date.UTC(2026, 6, 1, 20, 0, 0), 0) === "2026-07-02T07:00:00.000Z", "PDT");
  assert(isDailyQuotaMessage(DAILY_QUOTA_WAIT_MESSAGE), "a mensagem de espera tambem marca o bloqueio");
  assert(!isDailyQuotaMessage("provider unavailable: gemini 503"), "503 nao e cota diaria");
});
