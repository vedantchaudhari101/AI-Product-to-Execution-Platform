import { FinishReason, GoogleGenAI, type GenerateContentResponse } from '@google/genai';
import { logger } from '../../config/logger';
import { LLMError, parseJsonText, type LLMProvider, type StructuredGenerationRequest, type StructuredGenerationResult } from './provider';
import { classifyGeminiError } from './gemini.errors';
import { withRetry, type RetryHooks, type RetryPolicy } from './retry';
import { runPrdGeneration, type BriefInput } from './prdTask';
import type { PrdContent } from './prd.schema';

/** Used when GEMINI_MODEL is not set. Override it in .env with any model your key can use. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

export interface GeminiServiceOptions {
  /** Read from process.env.GEMINI_API_KEY by the factory. Never logged, never sent to the client. */
  apiKey: string;
  model?: string;
  /** Deadline for one attempt, from sending the request to the last streamed byte. */
  timeoutMs: number;
  maxOutputTokens: number;
  /** Optional API host override (gateways, tests). */
  baseUrl?: string;
  /** Total attempts for transient failures, including the first. Default 4. */
  attempts?: number;
  /** Abort an attempt when an open stream sends nothing for this long. Default 120 s. */
  idleTimeoutMs?: number;
  /** Budget for all attempts and backoff waits together. Default 2 x timeoutMs. */
  totalTimeoutMs?: number;
  /** First backoff; doubles each retry, with full jitter. Default 2 s. */
  retryBaseDelayMs?: number;
  /** Longest single backoff, and the longest server retry hint we will wait for. Default 30 s. */
  retryMaxDelayMs?: number;
  /** Test seams for the retry loop (sleep, random, now). */
  retryHooks?: RetryHooks;
}

/** Finish reasons that mean Gemini withheld the output for policy reasons. */
const BLOCKED_FINISH_REASONS = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

/**
 * Reusable Gemini client built on the official @google/genai SDK.
 *
 * - `generateJson` asks for JSON output (responseMimeType application/json + responseJsonSchema)
 *   and returns the parsed object. Use it for any structured task.
 * - `generatePrd` runs the PRD task and returns a Zod-validated PRD.
 * - It implements LLMProvider, so LLM_PROVIDER=gemini plugs it into the existing PRD flow.
 *
 * Reliability:
 * - Responses are streamed. A long PRD can take minutes; a non-streamed call keeps the connection
 *   silent that whole time, which proxies, NAT and Node's 300 s header timeout can cut. Streaming
 *   gets headers back at once and lets a stalled connection be detected by an idle timeout.
 * - Retries are done here rather than by the SDK: the SDK does not retry dropped connections
 *   ("fetch failed"), and it does retry exhausted daily quotas, which never helps. See
 *   gemini.errors.ts for what is retried. Each retry repeats one stateless model call only; the
 *   caller persists the result once, so a retry cannot create a second PRD.
 *
 * Every failure is mapped to an LLMError with a stable code and a message that is safe to show
 * users and store: the API key is never part of it.
 */
export class GeminiService implements LLMProvider {
  readonly name = 'gemini';
  readonly model: string;
  private readonly client: GoogleGenAI;
  private readonly policy: RetryPolicy;
  private readonly idleTimeoutMs: number;

  constructor(private readonly opts: GeminiServiceOptions) {
    if (!opts.apiKey) throw new LLMError('NOT_CONFIGURED', 'GEMINI_API_KEY is not set on the backend');
    this.model = opts.model || DEFAULT_GEMINI_MODEL;
    this.idleTimeoutMs = opts.idleTimeoutMs ?? 120_000;
    this.policy = {
      maxAttempts: opts.attempts ?? 4,
      baseDelayMs: opts.retryBaseDelayMs ?? 2_000,
      maxDelayMs: opts.retryMaxDelayMs ?? 30_000,
      totalTimeoutMs: opts.totalTimeoutMs ?? opts.timeoutMs * 2,
    };
    this.client = new GoogleGenAI({
      apiKey: opts.apiKey,
      httpOptions: {
        // Tells Gemini how long we will wait (X-Server-Timeout). The client-side deadline is ours.
        headers: { 'X-Server-Timeout': String(Math.ceil(opts.timeoutMs / 1000)) },
        ...(opts.baseUrl ? { baseUrl: opts.baseUrl } : {}),
      },
    });
  }

  /** Generates JSON that follows `schema`. The returned data is untrusted: validate it before use. */
  async generateJson(req: StructuredGenerationRequest): Promise<StructuredGenerationResult> {
    const startedAt = Date.now();
    try {
      const result = await withRetry((ctx) => this.attempt(req, Math.min(this.opts.timeoutMs, Math.max(1, ctx.remainingMs))), this.policy, {
        ...this.opts.retryHooks,
        onRetry: (info) => {
          logger.warn(
            { provider: 'gemini', model: this.model, attempt: info.attempt, nextDelayMs: info.delayMs, code: info.error.code, status: info.error.status, detail: info.error.detail },
            'Gemini call failed with a transient error; retrying',
          );
          this.opts.retryHooks?.onRetry?.(info);
        },
      });
      return result;
    } catch (err) {
      const e = err as LLMError;
      logger.warn(
        { provider: 'gemini', model: this.model, code: e.code, status: e.status, detail: e.detail, attempts: e.attempts, elapsedMs: Date.now() - startedAt },
        'Gemini call failed',
      );
      throw err;
    }
  }

  /** One streamed request. Throws a classified LLMError on any failure. */
  private async attempt(req: StructuredGenerationRequest, deadlineMs: number): Promise<StructuredGenerationResult> {
    const controller = new AbortController();
    let abortedBy: 'idle' | 'deadline' | undefined;
    const abort = (why: 'idle' | 'deadline') => {
      abortedBy ??= why;
      controller.abort();
    };
    const deadline = setTimeout(() => abort('deadline'), deadlineMs);
    let idle: NodeJS.Timeout | undefined;
    const touch = () => {
      clearTimeout(idle);
      idle = setTimeout(() => abort('idle'), this.idleTimeoutMs);
    };

    let text = '';
    let last: GenerateContentResponse | undefined;
    let finish: string | undefined;
    let blockReason: string | undefined;
    try {
      const stream = await this.client.models.generateContentStream({
        model: this.model,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          responseMimeType: 'application/json',
          responseJsonSchema: req.schema,
          maxOutputTokens: this.opts.maxOutputTokens,
          abortSignal: controller.signal,
        },
      });
      // Before the first chunk the model may still be thinking, so only the deadline applies.
      for await (const chunk of stream) {
        touch();
        last = chunk;
        blockReason ??= chunk.promptFeedback?.blockReason;
        const candidate = chunk.candidates?.[0];
        for (const part of candidate?.content?.parts ?? []) {
          if (typeof part.text === 'string' && !part.thought) text += part.text;
        }
        if (candidate?.finishReason) finish = candidate.finishReason;
      }
    } catch (err) {
      throw classifyGeminiError(err, {
        model: this.model,
        apiKey: this.opts.apiKey,
        abortedBy,
        timeoutMs: deadlineMs,
        idleTimeoutMs: this.idleTimeoutMs,
      });
    } finally {
      clearTimeout(deadline);
      clearTimeout(idle);
    }

    if (blockReason) throw new LLMError('REFUSED', `Gemini blocked the request (${blockReason})`);
    if (finish && BLOCKED_FINISH_REASONS.has(finish)) {
      throw new LLMError('REFUSED', `Gemini declined to generate this output (${finish})`);
    }
    if (finish === FinishReason.MAX_TOKENS) {
      throw new LLMError('TRUNCATED', 'The Gemini response was cut off before it finished. Raise GEMINI_MAX_OUTPUT_TOKENS.');
    }
    if (!finish) {
      // The stream closed without a finish reason: the connection ended early, so the output is partial.
      throw new LLMError('NETWORK_ERROR', 'The connection to Gemini closed before the response was complete.', {
        retryable: true,
        detail: `stream ended without finishReason after ${text.length} chars`,
      });
    }
    if (!text) throw new LLMError('MALFORMED_JSON', 'The Gemini response contained no output');

    return {
      data: parseJsonText(text),
      provider: this.name,
      model: last?.modelVersion || this.model,
      usage: {
        inputTokens: last?.usageMetadata?.promptTokenCount,
        outputTokens: last?.usageMetadata?.candidatesTokenCount,
      },
    };
  }

  /** LLMProvider contract used by the provider-agnostic PRD pipeline. */
  generateStructured(req: StructuredGenerationRequest): Promise<StructuredGenerationResult> {
    return this.generateJson(req);
  }

  /** Generates a structured PRD from a product brief and validates it against the PRD schema. */
  generatePrd(brief: BriefInput): Promise<{ content: PrdContent; provider: string; model: string }> {
    return runPrdGeneration(this, brief);
  }
}
