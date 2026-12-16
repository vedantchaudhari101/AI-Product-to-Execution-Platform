import { getLLMProvider } from './providerFactory';
import { runPrdGeneration, type BriefInput } from './prdTask';
import type { PrdContent } from './prd.schema';

export { PRD_SYSTEM_PROMPT, buildPrdPrompt, type BriefInput } from './prdTask';

/** Generates a validated PRD with the env-configured LLM provider (see providerFactory). */
export async function generatePrdContent(brief: BriefInput): Promise<{ content: PrdContent; provider: string; model: string }> {
  return runPrdGeneration(getLLMProvider(), brief);
}
