import { env } from '../../config/env';
import { DEFAULT_GEMINI_MODEL, GeminiService } from './gemini.service';
import { AnthropicProvider, DEFAULT_ANTHROPIC_MODEL } from './anthropic.provider';
import { OpenAICompatibleProvider } from './openai.provider';
import { LLMError, type LLMProvider } from './provider';

let override: LLMProvider | null = null;

/** Test seam only. Production code always uses the env-configured provider. */
export function setLLMProviderOverride(p: LLMProvider | null) {
  override = p;
}

/** Gemini reads GEMINI_API_KEY / GEMINI_MODEL, falling back to the generic LLM_* values. */
const geminiKey = () => env.GEMINI_API_KEY || env.LLM_API_KEY;
const geminiModel = () => env.GEMINI_MODEL || env.LLM_MODEL || DEFAULT_GEMINI_MODEL;

/** Safe to return to clients: provider and model names only, never the key. */
export function getAIStatus() {
  if (override) return { configured: true, provider: override.name, model: override.model };
  if (env.LLM_PROVIDER === 'gemini') return { configured: !!geminiKey(), provider: 'gemini', model: geminiModel() };
  const configured = env.LLM_PROVIDER !== 'none' && !!env.LLM_API_KEY && (env.LLM_PROVIDER === 'anthropic' || !!env.LLM_MODEL);
  const model = env.LLM_MODEL || (env.LLM_PROVIDER === 'anthropic' ? DEFAULT_ANTHROPIC_MODEL : null);
  return { configured, provider: env.LLM_PROVIDER === 'none' ? null : env.LLM_PROVIDER, model };
}

export function getLLMProvider(): LLMProvider {
  if (override) return override;
  const opts = { maxTokens: env.LLM_MAX_TOKENS, timeoutMs: env.LLM_TIMEOUT_MS, baseURL: env.LLM_BASE_URL || undefined };
  if (!getAIStatus().configured) {
    throw new LLMError(
      'NOT_CONFIGURED',
      'AI generation is not configured. Set GEMINI_API_KEY in the backend .env (or LLM_PROVIDER and LLM_API_KEY for another provider).',
    );
  }
  switch (env.LLM_PROVIDER) {
    case 'gemini':
      return new GeminiService({
        apiKey: geminiKey(),
        model: geminiModel(),
        timeoutMs: env.LLM_TIMEOUT_MS,
        maxOutputTokens: env.GEMINI_MAX_OUTPUT_TOKENS,
        attempts: env.GEMINI_MAX_ATTEMPTS,
        fallbackModels: env.GEMINI_FALLBACK_MODELS.split(','),
        idleTimeoutMs: env.GEMINI_STREAM_IDLE_TIMEOUT_MS,
        totalTimeoutMs: env.GEMINI_TOTAL_TIMEOUT_MS,
        retryBaseDelayMs: env.GEMINI_RETRY_BASE_DELAY_MS,
        retryMaxDelayMs: env.GEMINI_RETRY_MAX_DELAY_MS,
        baseUrl: env.LLM_BASE_URL || undefined,
      });
    case 'anthropic':
      return new AnthropicProvider(env.LLM_API_KEY, env.LLM_MODEL || DEFAULT_ANTHROPIC_MODEL, opts);
    case 'openai':
      return new OpenAICompatibleProvider(env.LLM_API_KEY, env.LLM_MODEL, opts);
    default:
      throw new LLMError('NOT_CONFIGURED', 'AI generation is not configured');
  }
}
