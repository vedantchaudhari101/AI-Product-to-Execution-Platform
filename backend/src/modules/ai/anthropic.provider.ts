import Anthropic from '@anthropic-ai/sdk';
import { LLMError, parseJsonText, type LLMProvider, type StructuredGenerationRequest, type StructuredGenerationResult } from './provider';

export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';

/**
 * Claude via the official SDK, using structured outputs (output_config.format = json_schema)
 * and streaming, since full PRDs are long. Server-side refusal fallbacks are enabled.
 */
export class AnthropicProvider implements LLMProvider {
  readonly name = 'anthropic';
  private client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string = DEFAULT_ANTHROPIC_MODEL,
    private opts: { maxTokens: number; timeoutMs: number; baseURL?: string },
  ) {
    this.client = new Anthropic({ apiKey, timeout: opts.timeoutMs, maxRetries: 2, ...(opts.baseURL ? { baseURL: opts.baseURL } : {}) });
  }

  async generateStructured(req: StructuredGenerationRequest): Promise<StructuredGenerationResult> {
    let message;
    try {
      const params = {
        model: this.model,
        max_tokens: this.opts.maxTokens,
        system: req.system,
        messages: [{ role: 'user' as const, content: req.prompt }],
        output_config: { effort: 'medium' as const, format: { type: 'json_schema' as const, schema: req.schema } },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      };
      // `fallbacks` may be newer than the installed SDK typings; it is a documented API field.
      message = await this.client.beta.messages.stream(params as unknown as Parameters<typeof this.client.beta.messages.stream>[0]).finalMessage();
    } catch (err) {
      if (err instanceof Anthropic.APIConnectionTimeoutError) throw new LLMError('TIMEOUT', 'The AI provider timed out');
      if (err instanceof Anthropic.AuthenticationError) throw new LLMError('API_ERROR', 'The AI provider rejected the API key');
      if (err instanceof Anthropic.RateLimitError) throw new LLMError('API_ERROR', 'The AI provider rate limit was reached. Try again shortly.');
      if (err instanceof Anthropic.APIError) throw new LLMError('API_ERROR', `AI provider error (${err.status ?? 'network'}): ${err.message}`);
      throw new LLMError('API_ERROR', 'Could not reach the AI provider');
    }
    if (message.stop_reason === 'refusal') throw new LLMError('REFUSED', 'The AI model declined to generate this PRD');
    if (message.stop_reason === 'max_tokens') throw new LLMError('TRUNCATED', 'The AI response was cut off before it finished');
    const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    if (!text) throw new LLMError('MALFORMED_JSON', 'The AI response contained no output');
    return {
      data: parseJsonText(text),
      provider: this.name,
      model: message.model,
      usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
    };
  }
}
