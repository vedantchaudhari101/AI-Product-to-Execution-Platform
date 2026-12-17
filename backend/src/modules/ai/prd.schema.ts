import { z } from 'zod';

/**
 * The single source of truth for PRD structure. Used to:
 *  1. derive the JSON Schema sent to the LLM (structured output),
 *  2. validate the model's response before anything is persisted,
 *  3. validate user edits on PATCH /prd.
 */
const text = (max: number) => z.string().trim().min(1).max(max);

export const PRIORITIES = ['must', 'should', 'could', 'wont'] as const;
export const NFR_CATEGORIES = [
  'performance',
  'scalability',
  'security',
  'availability',
  'reliability',
  'maintainability',
  'usability',
  'compliance',
  'other',
] as const;

/** Where a statement came from: stated in the user's brief, or inferred by the AI. */
export const ORIGINS = ['user_provided', 'ai_inferred'] as const;

export const StatementSchema = z.object({
  statement: text(1000),
  origin: z.enum(ORIGINS),
});

export const FunctionalRequirementSchema = z.object({
  id: z.string().regex(/^FR-\d{1,4}$/, 'Functional requirement IDs look like FR-001'),
  title: text(200),
  description: text(3000),
  priority: z.enum(PRIORITIES),
  module: text(120),
});

export const NonFunctionalRequirementSchema = z.object({
  id: z.string().regex(/^NFR-\d{1,4}$/, 'Non-functional requirement IDs look like NFR-001'),
  category: z.enum(NFR_CATEGORIES),
  title: text(200),
  description: text(3000),
  priority: z.enum(PRIORITIES),
  // True when the requirement (e.g. a target or threshold) is an AI assumption to be confirmed.
  isAssumption: z.boolean(),
});

export const EpicSchema = z.object({
  id: z.string().regex(/^EP-\d{1,4}$/, 'Epic IDs look like EP-01'),
  title: text(200),
  description: text(3000),
  businessValue: text(1500),
});

export const UserStorySchema = z.object({
  id: z.string().regex(/^US-\d{1,4}$/, 'User story IDs look like US-001'),
  title: text(200),
  description: text(1500),
  priority: z.enum(PRIORITIES),
  epicId: z.string().regex(/^EP-\d{1,4}$/),
  acceptanceCriteria: z.array(text(1000)).min(1).max(20),
});

export const PrdContentSchema = z
  .object({
    overview: z.object({
      productName: text(150),
      summary: text(5000),
      problemStatement: text(5000),
      targetAudience: z.array(text(500)).min(1).max(20),
      goals: z.array(text(500)).min(1).max(20),
      assumptions: z.array(StatementSchema).max(30),
    }),
    functionalRequirements: z.array(FunctionalRequirementSchema).min(1).max(100),
    nonFunctionalRequirements: z.array(NonFunctionalRequirementSchema).min(1).max(60),
    epics: z.array(EpicSchema).min(1).max(30),
    userStories: z.array(UserStorySchema).min(1).max(200),
    constraintsAndAssumptions: z.object({
      technicalAssumptions: z.array(StatementSchema).max(30),
      productAssumptions: z.array(StatementSchema).max(30),
      limitations: z.array(text(1000)).max(30),
      openQuestions: z.array(text(1000)).max(30),
    }),
  })
  .superRefine((prd, ctx) => {
    // Cross-field checks the model can get wrong: unique IDs and valid epic references.
    const dupes = (ids: string[], path: string) => {
      const seen = new Set<string>();
      ids.forEach((id, i) => {
        if (seen.has(id)) ctx.addIssue({ code: 'custom', path: [path, i, 'id'], message: `Duplicate id ${id}` });
        seen.add(id);
      });
    };
    dupes(prd.functionalRequirements.map((r) => r.id), 'functionalRequirements');
    dupes(prd.nonFunctionalRequirements.map((r) => r.id), 'nonFunctionalRequirements');
    dupes(prd.epics.map((e) => e.id), 'epics');
    dupes(prd.userStories.map((s) => s.id), 'userStories');
    const epicIds = new Set(prd.epics.map((e) => e.id));
    prd.userStories.forEach((s, i) => {
      if (!epicIds.has(s.epicId)) {
        ctx.addIssue({ code: 'custom', path: ['userStories', i, 'epicId'], message: `Story ${s.id} references unknown epic ${s.epicId}` });
      }
    });
  });

export type PrdContent = z.infer<typeof PrdContentSchema>;

/** Converts Zod issues to short, human-readable strings for storage and display. */
export function formatIssues(error: z.ZodError, max = 8): string[] {
  return error.issues.slice(0, max).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
}

/**
 * JSON Schema for the LLM. Constraints providers don't support in structured output
 * (lengths, counts, patterns) are removed here; Zod still enforces them after the response.
 */
export function prdJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(PrdContentSchema, { target: 'draft-7', io: 'output' }) as Record<string, unknown>;
  const STRIP = new Set(['minLength', 'maxLength', 'minItems', 'maxItems', 'pattern', 'minimum', 'maximum', '$schema']);
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) if (!STRIP.has(k)) out[k] = walk(v);
      if (out.type === 'object') out.additionalProperties = false;
      return out;
    }
    return node;
  };
  return walk(schema) as Record<string, unknown>;
}
