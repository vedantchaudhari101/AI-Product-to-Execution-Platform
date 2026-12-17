import { LLMError } from './provider';

export interface RetryPolicy {
  /** Total attempts, including the first. */
  maxAttempts: number;
  /** Backoff before the first retry; doubles on each retry. */
  baseDelayMs: number;
  /** Upper bound for one backoff, and for honouring a server's retry hint. */
  maxDelayMs: number;
  /** Wall-clock budget for all attempts and waits together. */
  totalTimeoutMs: number;
}

export interface AttemptContext {
  attempt: number;
  /** Time left in the total budget when this attempt starts. Attempts should not run longer. */
  remainingMs: number;
}

export interface RetryHooks {
  onRetry?: (info: { attempt: number; delayMs: number; error: LLMError }) => void;
  /** Test seams. */
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Exponential backoff with full jitter: a random wait in [0, base * 2^(n-1)], capped.
 * Full jitter spreads retries from many clients so they do not hit the API in lockstep.
 * A server hint (Retry-After / RetryInfo) is used as a floor.
 */
export function backoffDelay(retry: number, policy: RetryPolicy, hintMs: number | undefined, random: () => number): number {
  const ceiling = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (retry - 1));
  const jittered = Math.round(random() * ceiling);
  return Math.min(policy.maxDelayMs, Math.max(jittered, hintMs ?? 0));
}

/**
 * Runs `fn` and retries only errors marked `retryable` (network drops, timeouts, 429 rate limits,
 * 5xx). Permanent failures (bad key, bad request, exhausted quota, refusals) are thrown at once.
 * `fn` must be safe to repeat: it is one stateless model call, never a database write.
 */
export async function withRetry<T>(
  fn: (ctx: AttemptContext) => Promise<T>,
  policy: RetryPolicy,
  hooks: RetryHooks = {},
): Promise<T> {
  const sleep = hooks.sleep ?? defaultSleep;
  const random = hooks.random ?? Math.random;
  const now = hooks.now ?? Date.now;
  const startedAt = now();
  const attempts = Math.max(1, policy.maxAttempts);

  for (let attempt = 1; ; attempt++) {
    const remainingMs = policy.totalTimeoutMs - (now() - startedAt);
    try {
      return await fn({ attempt, remainingMs });
    } catch (raw) {
      const error = raw instanceof LLMError ? raw : new LLMError('API_ERROR', 'The AI request failed unexpectedly', { cause: raw });
      if (!error.retryable || attempt >= attempts) throw error.withAttempts(attempt);
      // A hint longer than we are willing to wait means waiting is pointless: report it instead.
      if (error.retryAfterMs !== undefined && error.retryAfterMs > policy.maxDelayMs) throw error.withAttempts(attempt);
      const delayMs = backoffDelay(attempt, policy, error.retryAfterMs, random);
      const left = policy.totalTimeoutMs - (now() - startedAt);
      // Leave a meaningful window for the next attempt, or stop now.
      if (left - delayMs < Math.min(10_000, policy.totalTimeoutMs / 10)) throw error.withAttempts(attempt);
      hooks.onRetry?.({ attempt, delayMs, error });
      await sleep(delayMs);
    }
  }
}
