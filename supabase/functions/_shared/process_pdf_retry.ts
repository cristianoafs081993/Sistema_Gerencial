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
const RATE_LIMIT_MAX_DELAY_MINUTES = 180;
const RETRY_BASE_DELAY_MINUTES = 2;

export function planRetry(
  job: { attempt_count: number; rate_limit_retries?: number | null },
  code: string,
  retryable: boolean,
  limits: RetryLimits,
  now = Date.now(),
): JobRetryPlan {
  const attemptCount = job.attempt_count;
  const rateLimitRetries = job.rate_limit_retries ?? 0;

  // Quota/rate-limit errors are transient: they get their own, longer retry
  // budget with exponential backoff and give the attempt back.
  if (code === "provider_rate_limit") {
    if (rateLimitRetries >= limits.maxRateLimitRetries) {
      return { retry: false, attemptCount, rateLimitRetries, nextRetryAt: null };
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
