import { LLMError, type LLMProvider } from './provider';
import { formatIssues, prdJsonSchema, PrdContentSchema, type PrdContent } from './prd.schema';

/**
 * The PRD generation task, independent of which LLM runs it. Kept separate from providerFactory so
 * provider services (e.g. GeminiService.generatePrd) can reuse it without an import cycle.
 */
export interface BriefInput {
  projectName: string;
  projectDescription: string;
  productDescription: string;
  problemStatement: string;
  targetAudience: string;
  objectives: string[];
  expectedFeatures: string[];
  constraints: string;
  targetDeadline: Date | null;
  teamSize: number | null;
}

export const PRD_SYSTEM_PROMPT = `You are a senior product manager and software architect. You turn product briefs into structured, realistic Product Requirements Documents that an engineering team can execute.

Rules:
- Base everything on the brief. Where the brief is silent, you may make reasonable assumptions, but record each one as an assumption with origin "ai_inferred". Use origin "user_provided" only for statements that come directly from the brief.
- Do not invent numeric performance, uptime or scale targets. If a non-functional requirement needs a number the brief does not give, describe it qualitatively or mark it with isAssumption: true and say the target must be confirmed.
- Functional requirement IDs use FR-001, FR-002, ...; non-functional NFR-001, ...; epics EP-01, EP-02, ...; user stories US-001, ...
- Every user story belongs to an existing epic (epicId), its description uses the form "As a <user>, I want <functionality>, so that <benefit>.", and it has 2-6 testable acceptance criteria.
- Priorities use MoSCoW: must, should, could, wont. Scope the "must" items to what fits the stated deadline and team size.
- List genuinely missing information as openQuestions.
- Be specific and concise. Avoid filler.`;

const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join('\n') : '(not provided)');

export function buildPrdPrompt(b: BriefInput): string {
  return `Create a PRD for the following product brief. Everything between <brief> tags is user-provided.

<brief>
Project name: ${b.projectName}
Short description: ${b.projectDescription || '(not provided)'}
Target deadline: ${b.targetDeadline ? b.targetDeadline.toISOString().slice(0, 10) : '(not provided)'}
Estimated team size: ${b.teamSize ?? '(not provided)'}

Product description:
${b.productDescription || '(not provided)'}

Problem statement:
${b.problemStatement || '(not provided)'}

Target audience:
${b.targetAudience || '(not provided)'}

Main objectives:
${list(b.objectives)}

Expected features:
${list(b.expectedFeatures)}

Additional constraints or requirements:
${b.constraints || '(not provided)'}
</brief>`;
}

/**
 * Runs PRD generation on the given provider and returns a PRD that has passed Zod validation.
 * The model never writes to the database: the caller persists only what this returns.
 */
export async function runPrdGeneration(
  provider: LLMProvider,
  brief: BriefInput,
): Promise<{ content: PrdContent; provider: string; model: string }> {
  const result = await provider.generateStructured({
    system: PRD_SYSTEM_PROMPT,
    prompt: buildPrdPrompt(brief),
    schema: prdJsonSchema(),
    schemaName: 'ProductRequirementsDocument',
  });
  const parsed = PrdContentSchema.safeParse(result.data);
  if (!parsed.success) {
    throw new LLMError('INVALID_OUTPUT', `The AI response did not match the PRD structure: ${formatIssues(parsed.error, 5).join('; ')}`);
  }
  return { content: parsed.data, provider: result.provider, model: result.model };
}
