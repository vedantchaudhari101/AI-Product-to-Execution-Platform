import { getLLMProvider } from './providerFactory';
import { runPrdGeneration, type BriefInput, type GenerationExtras } from './prdTask';
import { runPrdRefinement, type RefinementInput, type RefinementResult } from './prdRefinement';
import type { PrdContent } from './prd.schema';

export { PRD_SYSTEM_PROMPT, buildPrdPrompt, type BriefInput } from './prdTask';

/** Generates a validated PRD with the env-configured LLM provider (see providerFactory). */
export async function generatePrdContent(
  brief: BriefInput,
  extras: GenerationExtras = {},
): Promise<{ content: PrdContent; provider: string; model: string }> {
  return runPrdGeneration(getLLMProvider(), brief, extras);
}

/** Produces a validated, merged refinement proposal with the env-configured LLM provider. */
export async function refinePrdContent(input: RefinementInput): Promise<RefinementResult> {
  return runPrdRefinement(getLLMProvider(), input);
}
