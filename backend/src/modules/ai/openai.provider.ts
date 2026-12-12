import { LLMError, parseJsonText, type LLMProvider, type StructuredGenerationRequest, type StructuredGenerationResult } from './provider';

/**
 * Any OpenAI-compatible Chat Completions endpoint (OpenAI, Azure OpenAI proxies, Groq, Ollama, ...).
 * Uses JSON mode plus the schema in the prompt; the backend validates the result with Zod regardless.
 */
export class OpenAICompatibleProvider implements LLMProvider {
  readonly name = 'openai';

  constructor(
    private apiKey: string,
    readonly model: string,
    private opts: { maxTokens: number; timeoutMs: number; baseURL?: string },
  ) {}

  async generateStructured(req: StructuredGenerationRequest): Promise<StructuredGenerationResult> {
    const base = (this.opts.baseURL || 'https://api.openai.com/v1').replace(/\/$/, '');
    let res: Response;
    try {
      res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
        signal: AbortSignal.timeout(this.opts.timeoutMs),
        body: JSON.stringify({
          model: this.model,
          max_tokens: this.opts.maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: `${req.system}\n\nRespond with a single JSON object matching this JSON Schema (${req.schemaName}):\n${JSON.stringify(req.schema)}` },
            { role: 'user', content: req.prompt },
          ],
        }),
      });
    } catch (err) {
      if ((err as Error).name === 'TimeoutError') throw new LLMError('TIMEOUT', 'The AI provider timed out');
      throw new LLMError('API_ERROR', 'Could not reach the AI provider');
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new LLMError('API_ERROR', `AI provider error (${res.status}): ${body.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string; refusal?: string }; finish_reason?: string }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const choice = json.choices?.[0];
    if (choice?.message?.refusal) throw new LLMError('REFUSED', 'The AI model declined to generate this PRD');
    if (choice?.finish_reason === 'length') throw new LLMError('TRUNCATED', 'The AI response was cut off before it finished');
    const text = choice?.message?.content;
    if (!text) throw new LLMError('MALFORMED_JSON', 'The AI response contained no output');
    return {
      data: parseJsonText(text),
      provider: this.name,
      model: json.model ?? this.model,
      usage: { inputTokens: json.usage?.prompt_tokens, outputTokens: json.usage?.completion_tokens },
    };
  }
}
