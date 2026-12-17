import { env } from '../../config/env';
import { AnthropicProvider, DEFAULT_ANTHROPIC_MODEL } from './anthropic.provider';
import { OpenAICompatibleProvider } from './openai.provider';
import { LLMError, type LLMProvider } from './provider';

let override: LLMProvider | null = null;

/** Test seam only. Production code always uses the env-configured provider. */
export function setLLMProviderOverride(p: LLMProvider | null) {
  override = p;
}

export function getAIStatus() {
  if (override) return { configured: true, provider: override.name, model: override.model };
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
      'AI generation is not configured. Set LLM_PROVIDER, LLM_API_KEY (and LLM_MODEL for openai) on the backend.',
    );
  }
  switch (env.LLM_PROVIDER) {
    case 'anthropic':
      return new AnthropicProvider(env.LLM_API_KEY, env.LLM_MODEL || DEFAULT_ANTHROPIC_MODEL, opts);
    case 'openai':
      return new OpenAICompatibleProvider(env.LLM_API_KEY, env.LLM_MODEL, opts);
    default:
      throw new LLMError('NOT_CONFIGURED', 'AI generation is not configured');
  }
}
