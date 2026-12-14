// Retry schedule for process extraction jobs. Kept free of runtime
// dependencies so it can be unit tested without Supabase credentials.

export type JobRetryPlan = {
  retry: boolean;
  attemptCount: number;
  rateLimitRetries: number;
  nextRetryAt: string | null;
};

export type RetryLimits = {
  maxAttempts: number;
  maxRateLimitRetries: number;
};

const RATE_LIMIT_BASE_DELAY_MINUTES = 15;
// A cota diaria gratuita do Gemini volta a meia-noite do Pacifico. Nova tentativa 10 min depois.
const DAILY_QUOTA_RESET_MARGIN_MINUTES = 10;
export const DAILY_QUOTA_WAIT_MESSAGE = "Aguardando a cota diaria do Gemini; o PDF nao foi baixado nesta tentativa.";

// Reconhece o 429 da cota diaria (ex.: generate_content_free_tier_requests, "per day"), que so volta
// no dia seguinte, ao contrario do limite por minuto.
export function isDailyQuotaMessage(message: string | null | undefined): boolean {
  const text = String(message || "").toLowerCase();
  if (text.includes("cota diaria do gemini")) return true;
  if (!text.includes("429") && !text.includes("resource_exhausted")) return false;
  return text.includes("per day") || text.includes("perday") || text.includes("free_tier_requests");
}

// Proxima meia-noite em America/Los_Angeles (com a margem), em ISO.
export function nextDailyQuotaReset(now = Date.now(), marginMinutes = DAILY_QUOTA_RESET_MARGIN_MINUTES): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(now));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const wallAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const offsetMs = wallAsUtc - Math.floor(now / 1000) * 1000; // hora local do Pacifico - UTC
  const nextMidnightWallAsUtc = Date.UTC(get("year"), get("month") - 1, get("day") + 1, 0, 0, 0);
  return new Date(nextMidnightWallAsUtc - offsetMs + marginMinutes * 60_000).toISOString();
}
const RATE_LIMIT_MAX_DELAY_MINUTES = 180;
const RETRY_BASE_DELAY_MINUTES = 2;

export function planRetry(
  job: { attempt_count: number; rate_limit_retries?: number | null },
  code: string,
  retryable: boolean,
  limits: RetryLimits,
  now = Date.now(),
  errorMessage?: string | null,
): JobRetryPlan {
  const attemptCount = job.attempt_count;
  const rateLimitRetries = job.rate_limit_retries ?? 0;

  // Quota/rate-limit errors are transient: they get their own, longer retry
  // budget with exponential backoff and give the attempt back.
  if (code === "provider_rate_limit") {
    if (rateLimitRetries >= limits.maxRateLimitRetries) {
      return { retry: false, attemptCount, rateLimitRetries, nextRetryAt: null };
    }
    if (isDailyQuotaMessage(errorMessage)) {
      // Tentar antes da virada so baixa o PDF de novo e volta com o mesmo 429.
      return {
        retry: true,
        attemptCount: Math.max(attemptCount - 1, 0),
        rateLimitRetries: rateLimitRetries + 1,
        nextRetryAt: nextDailyQuotaReset(now),
      };
    }
    const delayMinutes = Math.min(
      RATE_LIMIT_BASE_DELAY_MINUTES * 2 ** rateLimitRetries,
      RATE_LIMIT_MAX_DELAY_MINUTES,
    );
    return {
      retry: true,
      attemptCount: Math.max(attemptCount - 1, 0),
      rateLimitRetries: rateLimitRetries + 1,
      nextRetryAt: new Date(now + delayMinutes * 60_000).toISOString(),
    };
  }

  if (retryable && attemptCount < limits.maxAttempts) {
    const delayMinutes = RETRY_BASE_DELAY_MINUTES * 2 ** Math.max(attemptCount - 1, 0);
    return {
      retry: true,
      attemptCount,
      rateLimitRetries,
      nextRetryAt: new Date(now + delayMinutes * 60_000).toISOString(),
    };
  }

  return { retry: false, attemptCount, rateLimitRetries, nextRetryAt: null };
}
