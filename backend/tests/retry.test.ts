import { LLMError } from '../src/modules/ai/provider';
import { backoffDelay, withRetry, type RetryPolicy } from '../src/modules/ai/retry';

const policy: RetryPolicy = { maxAttempts: 4, baseDelayMs: 1000, maxDelayMs: 8000, totalTimeoutMs: 600_000 };
const transient = () => new LLMError('UNAVAILABLE', 'busy', { retryable: true });

describe('backoffDelay', () => {
  it('uses full jitter under an exponential ceiling', () => {
    expect(backoffDelay(1, policy, undefined, () => 1)).toBe(1000);
    expect(backoffDelay(3, policy, undefined, () => 1)).toBe(4000);
    expect(backoffDelay(3, policy, undefined, () => 0.5)).toBe(2000);
    expect(backoffDelay(3, policy, undefined, () => 0)).toBe(0);
    expect(backoffDelay(10, policy, undefined, () => 1)).toBe(8000);
  });

  it('treats a server hint as a floor, capped by the maximum delay', () => {
    expect(backoffDelay(1, policy, 5000, () => 0)).toBe(5000);
    expect(backoffDelay(1, policy, 20_000, () => 0)).toBe(8000);
  });
});

describe('withRetry', () => {
  const noSleep = { sleep: async () => {}, random: () => 1 };

  it('retries transient errors and returns the first success', async () => {
    let calls = 0;
    const result = await withRetry(async () => (++calls < 3 ? Promise.reject(transient()) : 'ok'), policy, noSleep);
    expect(result).toBe('ok');
    expect(calls).toBe(3);
  });

  it('throws permanent errors immediately', async () => {
    let calls = 0;
    const err = await withRetry(async () => {
      calls++;
      throw new LLMError('AUTH_ERROR', 'bad key');
    }, policy, noSleep).catch((e) => e);
    expect(err).toMatchObject({ code: 'AUTH_ERROR', attempts: 1 });
    expect(calls).toBe(1);
  });

  it('does not retry unknown errors', async () => {
    let calls = 0;
    const err = await withRetry(async () => {
      calls++;
      throw new Error('boom');
    }, policy, noSleep).catch((e) => e);
    expect(err).toBeInstanceOf(LLMError);
    expect(calls).toBe(1);
  });

  it('stops when the total time budget would be exceeded', async () => {
    let t = 0;
    let calls = 0;
    const err = await withRetry(
      async () => {
        calls++;
        t += 60_000; // each attempt takes 60 s
        throw transient();
      },
      { ...policy, totalTimeoutMs: 120_000 },
      { sleep: async (ms) => void (t += ms), random: () => 0, now: () => t },
    ).catch((e) => e);
    expect(err.code).toBe('UNAVAILABLE');
    expect(calls).toBe(2);
  });

  it('passes the remaining budget to each attempt', async () => {
    let t = 0;
    const seen: number[] = [];
    await withRetry(
      async ({ remainingMs }) => {
        seen.push(remainingMs);
        t += 10_000;
        if (seen.length < 2) throw transient();
      },
      { ...policy, totalTimeoutMs: 100_000 },
      { sleep: async () => {}, random: () => 0, now: () => t },
    );
    expect(seen).toEqual([100_000, 90_000]);
  });
});
