/**
 * TEST-ONLY server for browser end-to-end runs when no LLM API key is available.
 * Starts the real app (real MongoDB, real auth, real validation, uploads and persistence) but
 * injects a scripted LLM provider. Generation returns a fixed demo PRD after a short delay;
 * refinement requests return realistic partial-section responses built from the current PRD in
 * the prompt, so the real merge, validation, diff and versioning code all run. Never used by
 * `npm run dev` / `npm start`.
 */
import { connectDatabase } from '../../src/config/db';
import { env } from '../../src/config/env';
import { createApp } from '../../src/app';
import { setLLMProviderOverride } from '../../src/modules/ai/providerFactory';
import type { PrdContent } from '../../src/modules/ai/prd.schema';
import { addRefundsRefinement, refinementResponse, ScriptedProvider } from '../fixtures';
import { demoPrd } from './demoPrd';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const currentFrom = (prompt: string): PrdContent => JSON.parse(prompt.split('<current_prd>')[1].split('</current_prd>')[0]);

function refine(prompt: string) {
  const current = currentFrom(prompt);
  if (prompt.startsWith('Update the PRD using the user')) {
    const rejected = [...prompt.matchAll(/- (A-\d+) \[rejected\]/g)].map((m) => m[1]);
    const answered = [...prompt.matchAll(/- (Q-\d+): /g)].map((m) => m[1]);
    const provider = /Q-01:[^\n]*\n\s+Answer: ([^\n|]+)/.exec(prompt)?.[1]?.trim() ?? 'the chosen provider';
    return refinementResponse(
      {
        externalDependencies: current.externalDependencies.map((d) =>
          d.id === 'DEP-01' ? { ...d, name: `${provider} payment gateway`, source: 'clarification_answer' as const, sourceRef: 'Q-01' } : d,
        ),
        assumptions: current.assumptions.filter((a) => !rejected.includes(a.id)),
        clarificationQuestions: current.clarificationQuestions.filter((q) => !answered.includes(q.id)),
      },
      {
        summary: `Integrated ${provider} as the payment provider, resolved ${answered.length} answered question(s) and removed ${rejected.length} rejected assumption(s).`,
        removals: [...rejected.map((id) => ({ id, reason: 'Rejected by the user' })), ...answered.map((id) => ({ id, reason: 'Answered by the user' }))],
      },
    );
  }
  if (/refund/i.test(prompt)) return addRefundsRefinement(current);
  return refinementResponse(
    { productVision: `${current.productVision} Built for transparency at every step.` },
    { summary: 'Sharpened the product vision.' },
  );
}

async function main() {
  await connectDatabase();
  setLLMProviderOverride(
    new ScriptedProvider(async (req) => {
      await sleep(req.schemaName === 'PrdRefinement' ? 1500 : Number(process.env.E2E_GENERATION_DELAY_MS ?? 3000));
      return req.schemaName === 'PrdRefinement' ? refine(req.prompt) : structuredClone(demoPrd);
    }),
  );
  createApp().listen(env.PORT, () => console.log(`[e2e] test server with scripted LLM on :${env.PORT}`));
}
void main();
