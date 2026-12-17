import { ApiError, FinishReason, GoogleGenAI, type GenerateContentResponse } from '@google/genai';
import { LLMError, parseJsonText, type LLMProvider, type StructuredGenerationRequest, type StructuredGenerationResult } from './provider';
import { runPrdGeneration, type BriefInput } from './prdTask';
import type { PrdContent } from './prd.schema';

/** Used when GEMINI_MODEL is not set. Override it in .env with any model your key can use. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

export interface GeminiServiceOptions {
  /** Read from process.env.GEMINI_API_KEY by the factory. Never logged, never sent to the client. */
  apiKey: string;
  model?: string;
  timeoutMs: number;
  maxOutputTokens: number;
  /** Optional API host override (gateways, tests). */
  baseUrl?: string;
  /** Total attempts for retryable failures (429, 5xx), including the first. */
  attempts?: number;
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
 * Every failure is mapped to an LLMError with a stable code and a message that is safe to show
 * users and store: the API key is never part of it.
 */
export class GeminiService implements LLMProvider {
  readonly name = 'gemini';
  readonly model: string;
  private readonly client: GoogleGenAI;

  constructor(private readonly opts: GeminiServiceOptions) {
    if (!opts.apiKey) throw new LLMError('NOT_CONFIGURED', 'GEMINI_API_KEY is not set on the backend');
    this.model = opts.model || DEFAULT_GEMINI_MODEL;
    this.client = new GoogleGenAI({
      apiKey: opts.apiKey,
      httpOptions: {
        timeout: opts.timeoutMs,
        retryOptions: { attempts: opts.attempts ?? 3 },
        ...(opts.baseUrl ? { baseUrl: opts.baseUrl } : {}),
      },
    });
  }

  /** Generates JSON that follows `schema`. The returned data is untrusted: validate it before use. */
  async generateJson(req: StructuredGenerationRequest): Promise<StructuredGenerationResult> {
    let response: GenerateContentResponse;
    try {
      response = await this.client.models.generateContent({
        model: this.model,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          responseMimeType: 'application/json',
          responseJsonSchema: req.schema,
          maxOutputTokens: this.opts.maxOutputTokens,
        },
      });
    } catch (err) {
      throw this.toLLMError(err);
    }

    if (response.promptFeedback?.blockReason) {
      throw new LLMError('REFUSED', `Gemini blocked the request (${response.promptFeedback.blockReason})`);
    }
    const candidate = response.candidates?.[0];
    const finish = candidate?.finishReason;
    if (finish && BLOCKED_FINISH_REASONS.has(finish)) {
      throw new LLMError('REFUSED', `Gemini declined to generate this output (${finish})`);
    }
    if (finish === FinishReason.MAX_TOKENS) {
      throw new LLMError('TRUNCATED', 'The Gemini response was cut off before it finished. Raise GEMINI_MAX_OUTPUT_TOKENS.');
    }
    const text = response.text;
    if (!text) throw new LLMError('MALFORMED_JSON', 'The Gemini response contained no output');

    return {
      data: parseJsonText(text),
      provider: this.name,
      model: response.modelVersion || this.model,
      usage: {
        inputTokens: response.usageMetadata?.promptTokenCount,
        outputTokens: response.usageMetadata?.candidatesTokenCount,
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

  private toLLMError(err: unknown): LLMError {
    if (err instanceof LLMError) return err;
    if (err instanceof ApiError) {
      const status = err.status;
      if (status === 400) return new LLMError('API_ERROR', `Gemini rejected the request: ${this.safe(err.message)}`);
      if (status === 401 || status === 403) return new LLMError('API_ERROR', 'Gemini rejected the API key. Check GEMINI_API_KEY in the backend .env.');
      if (status === 404) return new LLMError('API_ERROR', `Gemini model "${this.model}" was not found. Check GEMINI_MODEL.`);
      if (status === 429) return new LLMError('API_ERROR', 'Gemini rate limit or quota was reached. Try again shortly.');
      if (status >= 500) return new LLMError('API_ERROR', `Gemini is temporarily unavailable (${status}). Try again shortly.`);
      return new LLMError('API_ERROR', `Gemini error (${status}): ${this.safe(err.message)}`);
    }
    const e = err as { name?: string; message?: string } | undefined;
    if (e?.name === 'AbortError' || e?.name === 'TimeoutError' || /timed? ?out/i.test(e?.message ?? '')) {
      return new LLMError('TIMEOUT', 'Gemini timed out');
    }
    return new LLMError('API_ERROR', 'Could not reach Gemini');
  }

  /** Trims a provider message and strips the API key if it ever appears in it. */
  private safe(message: string): string {
    const key = this.opts.apiKey;
    const cleaned = key ? message.split(key).join('[redacted]') : message;
    return cleaned.slice(0, 300);
  }
}
