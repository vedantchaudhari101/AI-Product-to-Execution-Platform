/**
 * Provider-agnostic contract for LLM calls. The rest of the app depends only on this interface,
 * so swapping vendors means adding one class and one switch case in providerFactory.ts.
 */
export interface StructuredGenerationRequest {
  system: string;
  prompt: string;
  /** JSON Schema the response must follow. */
  schema: Record<string, unknown>;
  schemaName: string;
  /**
   * How much the model should deliberate. Providers with a reasoning control map it (Gemini 3:
   * thinkingLevel); others ignore it. Omit for the provider's default.
   */
  effort?: 'low' | 'medium' | 'high';
}

export interface StructuredGenerationResult {
  /** Parsed JSON from the model. Untrusted: callers must validate it. */
  data: unknown;
  provider: string;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generateStructured(req: StructuredGenerationRequest): Promise<StructuredGenerationResult>;
}

export type LLMErrorCode =
  | 'NOT_CONFIGURED'
  | 'API_ERROR'
  | 'AUTH_ERROR'
  | 'BAD_REQUEST'
  | 'RATE_LIMITED'
  | 'QUOTA_EXHAUSTED'
  | 'UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'REFUSED'
  | 'TRUNCATED'
  | 'MALFORMED_JSON'
  | 'INVALID_OUTPUT';

export interface LLMErrorOptions {
  /** True only for transient failures where the same request may succeed if repeated. */
  retryable?: boolean;
  /** Server-suggested wait before retrying (Retry-After / RetryInfo). */
  retryAfterMs?: number;
  /** Upstream HTTP status, when there was one. */
  status?: number;
  /** Diagnostic detail for logs only (e.g. ECONNRESET). Never shown to users. */
  detail?: string;
  cause?: unknown;
}

/** Errors from providers carry a stable code so failures can be stored and shown to users. */
export class LLMError extends Error {
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly status?: number;
  readonly detail?: string;
  /** How many attempts were made before giving up (set by withRetry). */
  attempts = 1;

  constructor(
    public readonly code: LLMErrorCode,
    message: string,
    opts: LLMErrorOptions = {},
  ) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = 'LLMError';
    this.retryable = opts.retryable ?? false;
    this.retryAfterMs = opts.retryAfterMs;
    this.status = opts.status;
    this.detail = opts.detail;
  }

  /** Records the attempt count and, after retries, tells the user they already happened. */
  withAttempts(attempts: number): this {
    this.attempts = attempts;
    if (attempts > 1) this.message = `${this.message} (gave up after ${attempts} attempts)`;
    return this;
  }
}

/** Parses model text as JSON, tolerating a ```json fence some OpenAI-compatible models add. */
export function parseJsonText(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new LLMError('MALFORMED_JSON', 'The AI response was not valid JSON');
  }
}
