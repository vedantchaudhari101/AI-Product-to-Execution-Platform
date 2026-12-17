import { ApiError } from '@google/genai';
import { LLMError } from './provider';

/**
 * Turns anything thrown while calling Gemini into an LLMError that says whether a retry can help.
 *
 * Retryable: dropped or reset connections, DNS hiccups, stalled or cut-off streams, timeouts,
 *   408, per-minute rate limits (429 with a per-minute quota), 500, 502, 503, 504.
 * Not retryable: invalid or unauthorised API keys, invalid requests, unknown models, exhausted
 *   daily or zero quotas, and anything we cannot identify.
 *
 * Messages are safe to store and show to users; the API key is redacted from anything upstream.
 */

/** Error codes from Node's network stack and undici that mean the connection failed or broke. */
const NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'ENETDOWN',
  'EHOSTUNREACH',
  'UND_ERR_SOCKET',
  'UND_ERR_CLOSED',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_ABORTED',
]);
const TIMEOUT_CODES = new Set(['UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']);

interface GoogleErrorBody {
  code?: number;
  message?: string;
  status?: string;
  details?: { '@type'?: string; reason?: string; retryDelay?: string; violations?: { quotaId?: string; quotaMetric?: string; quotaValue?: string }[] }[];
}

/** The SDK puts the JSON error body in ApiError.message, sometimes behind a "got status: X." prefix. */
export function parseGoogleError(message: string): GoogleErrorBody | null {
  const start = message.indexOf('{');
  if (start < 0) return null;
  try {
    const parsed = JSON.parse(message.slice(start)) as { error?: GoogleErrorBody };
    return parsed.error && typeof parsed.error === 'object' ? parsed.error : null;
  } catch {
    return null;
  }
}

/** "35s" / "1.5s" (google.protobuf.Duration JSON form) to milliseconds. */
export function parseRetryDelay(value: string | undefined): number | undefined {
  const m = value?.match(/^(\d+(?:\.\d+)?)s$/);
  return m ? Math.ceil(Number(m[1]) * 1000) : undefined;
}

/** Walks the `cause` chain for a Node/undici error code such as ECONNRESET. */
function causeCode(err: unknown): string | undefined {
  let cur: unknown = err;
  for (let i = 0; i < 5 && cur && typeof cur === 'object'; i++) {
    const code = (cur as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    cur = (cur as { cause?: unknown }).cause;
  }
  return undefined;
}

function seconds(ms: number) {
  return Math.max(1, Math.round(ms / 1000));
}

export interface ClassifyContext {
  model: string;
  apiKey: string;
  /** Set when our own timer aborted the request. */
  abortedBy?: 'idle' | 'deadline';
  timeoutMs: number;
  idleTimeoutMs: number;
}

export function classifyGeminiError(err: unknown, ctx: ClassifyContext): LLMError {
  if (err instanceof LLMError) return err;
  const redact = (s: string) => (ctx.apiKey ? s.split(ctx.apiKey).join('[redacted]') : s).slice(0, 300);

  if (ctx.abortedBy === 'idle') {
    return new LLMError('TIMEOUT', `Gemini stopped sending data for ${seconds(ctx.idleTimeoutMs)} seconds.`, {
      retryable: true,
      detail: 'stream idle timeout',
      cause: err,
    });
  }
  if (ctx.abortedBy === 'deadline') {
    return new LLMError('TIMEOUT', `Gemini did not finish within ${seconds(ctx.timeoutMs)} seconds.`, {
      retryable: true,
      detail: 'attempt deadline',
      cause: err,
    });
  }

  if (err instanceof ApiError) return classifyApiError(err, ctx, redact);

  const e = err as { name?: string; message?: string } | undefined;
  const code = causeCode(err);
  const message = e?.message ?? '';

  if (code && TIMEOUT_CODES.has(code)) {
    return new LLMError('TIMEOUT', 'Gemini took too long to respond.', { retryable: true, detail: code, cause: err });
  }
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError') {
    return new LLMError('TIMEOUT', `Gemini did not finish within ${seconds(ctx.timeoutMs)} seconds.`, { retryable: true, detail: e.name, cause: err });
  }
  // undici reports every transport failure as TypeError("fetch failed") with the real code in `cause`;
  // a body cut off mid-stream surfaces as "terminated" or an incomplete SSE segment.
  if (
    (code && NETWORK_CODES.has(code)) ||
    /fetch failed|terminated|other side closed|socket hang up|network|Incomplete JSON segment/i.test(message)
  ) {
    return new LLMError('NETWORK_ERROR', "Could not connect to Gemini: the connection was refused, dropped or cut off. Check the server's internet access and try again.", { retryable: true, detail: code ?? redact(message), cause: err });
  }
  return new LLMError('API_ERROR', 'The request to Gemini failed unexpectedly.', { detail: redact(`${e?.name ?? 'Error'}: ${message}`), cause: err });
}

function classifyApiError(err: ApiError, ctx: ClassifyContext, redact: (s: string) => string): LLMError {
  const status = err.status;
  const body = parseGoogleError(err.message);
  const upstream = redact(body?.message ?? err.message);
  const details = body?.details ?? [];
  const reasons = details.map((d) => d.reason).filter(Boolean) as string[];
  const base = { status, detail: `${status} ${body?.status ?? ''} ${upstream}`.trim(), cause: err };

  if (reasons.includes('API_KEY_INVALID') || status === 401 || status === 403 || /API key not valid|API_KEY_INVALID/i.test(upstream)) {
    return new LLMError('AUTH_ERROR', 'Gemini rejected the API key. Check GEMINI_API_KEY in the backend .env.', base);
  }
  if (status === 404) {
    return new LLMError('BAD_REQUEST', `Gemini model "${ctx.model}" was not found or is not available to this key. Check GEMINI_MODEL.`, base);
  }
  if (status === 429) return classifyRateLimit(details, upstream, base);
  if (status === 408 || status === 499) {
    return new LLMError('TIMEOUT', 'Gemini cancelled the request because it took too long.', { ...base, retryable: true });
  }
  if (status >= 500) {
    const overloaded = status === 503 || status === 529;
    return new LLMError(
      'UNAVAILABLE',
      overloaded
        ? `Gemini is overloaded right now (${status}). Try again in a few minutes.`
        : `Gemini had a temporary server error (${status}). Try again in a few minutes.`,
      { ...base, retryable: true, retryAfterMs: parseRetryDelay(details.find((d) => d.retryDelay)?.retryDelay) },
    );
  }
  return new LLMError('BAD_REQUEST', `Gemini rejected the request (${status}): ${upstream}`, base);
}

/**
 * Gemini uses 429 RESOURCE_EXHAUSTED for two different things:
 * - a per-minute rate limit, which clears within seconds (retry, honouring RetryInfo);
 * - a daily quota or a quota of 0 (model not on this plan), which will not clear by retrying.
 */
function classifyRateLimit(details: NonNullable<GoogleErrorBody['details']>, upstream: string, base: { status: number; detail: string; cause: unknown }): LLMError {
  const violations = details.flatMap((d) => d.violations ?? []);
  const retryAfterMs = parseRetryDelay(details.find((d) => d.retryDelay)?.retryDelay);
  const daily = violations.some((v) => /per ?day/i.test(`${v.quotaId ?? ''} ${v.quotaMetric ?? ''}`));
  const zero = violations.some((v) => v.quotaValue === '0') || /limit: 0\b/.test(upstream);
  if (daily || zero) {
    return new LLMError(
      'QUOTA_EXHAUSTED',
      zero
        ? 'This Gemini API key has no quota for the configured model. Enable billing for the key or set GEMINI_MODEL to a model your plan includes.'
        : 'The daily Gemini API quota for this key is used up. It resets daily; to continue sooner, enable billing or use another key.',
      base,
    );
  }
  const wait = retryAfterMs ? ` Try again in about ${seconds(retryAfterMs)} seconds.` : ' Try again in a minute.';
  return new LLMError('RATE_LIMITED', `Gemini's rate limit was reached.${wait}`, { ...base, retryable: true, retryAfterMs });
}
