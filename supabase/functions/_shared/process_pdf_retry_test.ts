import { planRetry } from "./process_pdf_retry.ts";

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
