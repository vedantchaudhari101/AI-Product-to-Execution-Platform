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

/** Errors from providers carry a stable code so failures can be stored and shown to users. */
export class LLMError extends Error {
  constructor(
    public readonly code: 'NOT_CONFIGURED' | 'API_ERROR' | 'TIMEOUT' | 'REFUSED' | 'TRUNCATED' | 'MALFORMED_JSON' | 'INVALID_OUTPUT',
    message: string,
  ) {
    super(message);
    this.name = 'LLMError';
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
