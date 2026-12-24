import { z } from 'zod';
import { WORKFLOW_STEP_ID, idRegex } from './prdIds';

/**
 * PRD structure, version 2. The single source of truth used to:
 *  1. derive the JSON Schema sent to the LLM (structured output),
 *  2. validate every model response before anything is persisted,
 *  3. validate manual (advanced) edits on PATCH /prd.
 *
 * PRDs stored in the earlier v1 shape are upgraded on read by `upgradePrdContent` (prd.legacy.ts).
 */
const text = (max: number) => z.string().trim().min(1).max(max);
/** Optional free text. The LLM sends "" when there is nothing to say (keeps the schema provider-friendly). */
const optText = (max: number) => z.string().trim().max(max);
/**
 * Item ID. The description carries the format to the model, because Gemini's structured output
 * ignores JSON Schema `pattern`; the regex is enforced here after the response (see prdIds.ts).
 */
const id = (prefix: string, example: string) =>
  z
    .string()
    .regex(idRegex(prefix), `IDs look like ${example}`)
    .describe(`Unique ID: "${prefix}-" followed by a zero-padded number, e.g. ${example}. Keep an existing item's ID unchanged.`);
/** A reference to another item's ID (must already exist in the PRD). */
const ref = (prefix: string, example: string) =>
  z.string().regex(idRegex(prefix), `IDs look like ${example}`).describe(`ID of an existing item, e.g. ${example}.`);

export const PRIORITIES = ['must', 'should', 'could', 'wont'] as const;
export const LEVELS = ['low', 'medium', 'high'] as const;
export const NFR_CATEGORIES = [
  'performance',
  'scalability',
  'security',
  'privacy',
  'availability',
  'reliability',
  'maintainability',
  'usability',
  'accessibility',
  'compliance',
  'other',
] as const;
export const ASSUMPTION_CATEGORIES = ['scope', 'product', 'business', 'user', 'technical', 'operational'] as const;
/** For scope assumptions: whether the item is assumed to be in or out of this release. */
export const SCOPE_BOUNDARIES = ['in', 'out', 'none'] as const;
export const QUESTION_TYPES = ['free_text', 'single_choice', 'multiple_choice'] as const;
export const DEPENDENCY_TYPES = ['third_party_service', 'api', 'library', 'data', 'team', 'infrastructure', 'other'] as const;

/**
 * Where a piece of information came from. This is how the PRD separates what the user said from
 * what the AI inferred:
 *  - user_brief: stated in the written brief or project details
 *  - uploaded_document: found in an uploaded requirements document (sourceRef = file name)
 *  - clarification_answer: comes from the user's answer to a clarification question (sourceRef = question id)
 *  - ai_assumption: inferred by the AI; must be confirmed by the user
 */
export const SOURCES = ['user_brief', 'uploaded_document', 'clarification_answer', 'ai_assumption'] as const;
export type Source = (typeof SOURCES)[number];
const sourced = {
  source: z.enum(SOURCES),
  sourceRef: optText(300),
};

export const GoalSchema = z.object({
  id: id('G', 'G-01'),
  goal: text(600),
  successMetric: optText(500),
  ...sourced,
});

export const PersonaSchema = z.object({
  id: id('PER', 'PER-01'),
  name: text(120),
  role: text(200),
  description: text(1500),
  goals: z.array(text(400)).max(10),
  painPoints: z.array(text(400)).max(10),
  ...sourced,
});

export const JOURNEY_SCENARIO_TYPES = ['alternative', 'failure'] as const;
export const WORKFLOW_STEP_TYPES = ['start', 'action', 'decision', 'end'] as const;

/** One step of a journey, from the persona's point of view. */
export const JourneyStepSchema = z.object({
  action: text(600),
  /** What the product does in response. "" when nothing visible happens. */
  systemResponse: optText(600),
  /** A choice the persona makes at this step (a decision point). "" when there is none. */
  decision: optText(400),
});

/** A branch off the happy path: an alternative route or a failure and how it is handled. */
export const JourneyScenarioSchema = z.object({
  type: z.enum(JOURNEY_SCENARIO_TYPES),
  /** 1-based step number in `steps` where the branch starts. 0 when it applies to the whole journey. */
  atStep: z.number().int().min(0).max(50),
  trigger: text(500),
  handling: text(1000),
});

export const UserJourneySchema = z.object({
  id: id('UJ', 'UJ-01'),
  title: text(200),
  personaId: optText(20),
  goal: optText(600),
  trigger: optText(500),
  steps: z.array(JourneyStepSchema).min(1).max(20),
  outcome: text(800),
  scenarios: z.array(JourneyScenarioSchema).max(12),
  relatedRequirementIds: z.array(z.string().max(20)).max(30),
  ...sourced,
});

/** A node in a workflow. Steps are linked by `next`; decisions have one link per outcome. */
export const WorkflowStepSchema = z.object({
  id: z.string().regex(WORKFLOW_STEP_ID, 'Workflow step IDs look like S1').describe('Step ID local to this workflow: S1, S2, ... in order.'),
  type: z.enum(WORKFLOW_STEP_TYPES),
  label: text(300),
  /** Who performs the step (a persona, a role or "System"). */
  actor: optText(120),
  next: z
    .array(
      z.object({
        to: z.string().max(10),
        /** Branch label for decisions, e.g. "Payment approved". "" for a plain sequence. */
        condition: optText(200),
      }),
    )
    .max(6),
});

export const WorkflowSchema = z.object({
  id: id('WF', 'WF-01'),
  name: text(200),
  description: text(1500),
  trigger: optText(500),
  actors: z.array(text(120)).max(10),
  steps: z.array(WorkflowStepSchema).min(2).max(30),
  relatedJourneyIds: z.array(z.string().max(20)).max(20),
  ...sourced,
});

export const FunctionalRequirementSchema = z.object({
  id: id('FR', 'FR-001'),
  title: text(200),
  description: text(3000),
  priority: z.enum(PRIORITIES),
  module: text(120),
  acceptanceCriteria: z.array(text(1000)).min(1).max(15),
  relatedStoryIds: z.array(z.string().max(20)).max(30),
  ...sourced,
});

export const NonFunctionalRequirementSchema = z.object({
  id: id('NFR', 'NFR-001'),
  category: z.enum(NFR_CATEGORIES),
  title: text(200),
  description: text(3000),
  priority: z.enum(PRIORITIES),
  /** True when a target or threshold is an AI assumption that must be confirmed. */
  isAssumption: z.boolean(),
  acceptanceCriteria: z.array(text(1000)).max(10),
  ...sourced,
});

export const EpicSchema = z.object({
  id: id('EP', 'EP-01'),
  title: text(200),
  description: text(3000),
  businessValue: text(1500),
});

export const UserStorySchema = z.object({
  id: id('US', 'US-001'),
  title: text(200),
  description: text(1500),
  epicId: ref('EP', 'EP-01'),
  priority: z.enum(PRIORITIES),
  acceptanceCriteria: z.array(text(1000)).min(1).max(20),
  ...sourced,
});

export const BusinessRuleSchema = z.object({
  id: id('BR', 'BR-01'),
  rule: text(1500),
  rationale: optText(1000),
  ...sourced,
});

export const TechnicalConstraintSchema = z.object({
  id: id('TC', 'TC-01'),
  constraint: text(1500),
  impact: optText(1000),
  ...sourced,
});

export const ExternalDependencySchema = z.object({
  id: id('DEP', 'DEP-01'),
  name: text(200),
  type: z.enum(DEPENDENCY_TYPES),
  purpose: text(1000),
  ...sourced,
});

/** Assumptions are always AI-generated; the user confirms or rejects each one in the workspace. */
export const AssumptionSchema = z.object({
  id: id('A', 'A-01'),
  statement: text(1000),
  category: z.enum(ASSUMPTION_CATEGORIES),
  /** "in"/"out" for scope assumptions (what this release does or does not include); "none" otherwise. */
  scopeBoundary: z.enum(SCOPE_BOUNDARIES),
  rationale: optText(1000),
  impactIfWrong: optText(1000),
});

export const ClarificationQuestionSchema = z.object({
  id: id('Q', 'Q-01'),
  question: text(1000),
  context: optText(1000),
  type: z.enum(QUESTION_TYPES),
  /** Choices for single_choice / multiple_choice questions; empty for free_text. */
  options: z.array(text(300)).max(10),
  required: z.boolean(),
  relatedSection: optText(120),
});

export const RiskSchema = z.object({
  id: id('R', 'R-01'),
  risk: text(1000),
  likelihood: z.enum(LEVELS),
  impact: z.enum(LEVELS),
  mitigation: text(1500),
});

export const MvpRecommendationSchema = z.object({
  id: id('MVP', 'MVP-01'),
  recommendation: text(1000),
  rationale: text(1500),
  relatedIds: z.array(z.string().max(20)).max(30),
});

/** Object shape without cross-field checks; reused for partial (refinement) schemas. */
export const PrdShape = {
  productName: text(150),
  executiveSummary: text(6000),
  productVision: text(3000),
  problemStatement: text(5000),
  goals: z.array(GoalSchema).min(1).max(20),
  targetAudience: z.array(text(500)).min(1).max(20),
  personas: z.array(PersonaSchema).max(12),
  /** Narrative scope only. Individual in/out-of-scope items are scope assumptions the user confirms. */
  scope: z.object({
    summary: text(3000),
  }),
  userJourneys: z.array(UserJourneySchema).max(20),
  workflows: z.array(WorkflowSchema).max(20),
  functionalRequirements: z.array(FunctionalRequirementSchema).min(1).max(120),
  nonFunctionalRequirements: z.array(NonFunctionalRequirementSchema).min(1).max(60),
  epics: z.array(EpicSchema).min(1).max(30),
  userStories: z.array(UserStorySchema).min(1).max(250),
  businessRules: z.array(BusinessRuleSchema).max(60),
  technicalConstraints: z.array(TechnicalConstraintSchema).max(40),
  externalDependencies: z.array(ExternalDependencySchema).max(40),
  assumptions: z.array(AssumptionSchema).max(50),
  clarificationQuestions: z.array(ClarificationQuestionSchema).max(40),
  risks: z.array(RiskSchema).max(40),
  mvpRecommendations: z.object({
    summary: text(3000),
    recommendations: z.array(MvpRecommendationSchema).max(30),
  }),
};

export type PrdSectionKey = keyof typeof PrdShape;
export const SECTION_KEYS = Object.keys(PrdShape) as PrdSectionKey[];

/** Human-readable section titles, used for prompts, diffs and change summaries. */
export const SECTION_TITLES: Record<PrdSectionKey, string> = {
  productName: 'Product name',
  executiveSummary: 'Executive summary',
  productVision: 'Product vision',
  problemStatement: 'Problem statement',
  goals: 'Goals and objectives',
  targetAudience: 'Target audience',
  personas: 'User personas',
  scope: 'Product scope',
  userJourneys: 'User journeys',
  workflows: 'Workflows and decision points',
  functionalRequirements: 'Functional requirements',
  nonFunctionalRequirements: 'Non-functional requirements',
  epics: 'Epics',
  userStories: 'User stories',
  businessRules: 'Business rules',
  technicalConstraints: 'Technical constraints',
  externalDependencies: 'External dependencies',
  assumptions: 'Assumptions',
  clarificationQuestions: 'Clarification questions',
  risks: 'Risks and challenges',
  mvpRecommendations: 'MVP recommendations',
};

/** ID-carrying lists: [section, items-with-id accessor]. Used for uniqueness checks and diffs. */
export function idLists(prd: PrdContent): [string, { id: string }[]][] {
  return [
    ['goals', prd.goals],
    ['personas', prd.personas],
    ['userJourneys', prd.userJourneys],
    ['workflows', prd.workflows],
    ['functionalRequirements', prd.functionalRequirements],
    ['nonFunctionalRequirements', prd.nonFunctionalRequirements],
    ['epics', prd.epics],
    ['userStories', prd.userStories],
    ['businessRules', prd.businessRules],
    ['technicalConstraints', prd.technicalConstraints],
    ['externalDependencies', prd.externalDependencies],
    ['assumptions', prd.assumptions],
    ['clarificationQuestions', prd.clarificationQuestions],
    ['risks', prd.risks],
    ['mvpRecommendations.recommendations', prd.mvpRecommendations.recommendations],
  ];
}

export const PrdObjectSchema = z.object(PrdShape);

export const PrdContentSchema = PrdObjectSchema.superRefine((prd, ctx) => {
  // Cross-field checks the model can get wrong: unique IDs, valid references, well-formed questions.
  for (const [path, items] of idLists(prd as PrdContent)) {
    const seen = new Set<string>();
    items.forEach((item, i) => {
      if (seen.has(item.id)) ctx.addIssue({ code: 'custom', path: [...path.split('.'), i, 'id'], message: `Duplicate id ${item.id}` });
      seen.add(item.id);
    });
  }
  const epicIds = new Set(prd.epics.map((e) => e.id));
  prd.userStories.forEach((s, i) => {
    if (!epicIds.has(s.epicId)) {
      ctx.addIssue({ code: 'custom', path: ['userStories', i, 'epicId'], message: `Story ${s.id} references unknown epic ${s.epicId}` });
    }
  });
  prd.workflows.forEach((wf, w) => {
    const stepIds = new Set<string>();
    wf.steps.forEach((step, i) => {
      if (stepIds.has(step.id)) ctx.addIssue({ code: 'custom', path: ['workflows', w, 'steps', i, 'id'], message: `Duplicate step ${step.id} in ${wf.id}` });
      stepIds.add(step.id);
    });
    wf.steps.forEach((step, i) =>
      step.next.forEach((n, j) => {
        if (!stepIds.has(n.to)) ctx.addIssue({ code: 'custom', path: ['workflows', w, 'steps', i, 'next', j, 'to'], message: `${wf.id} step ${step.id} links to unknown step ${n.to}` });
      }),
    );
  });
  prd.clarificationQuestions.forEach((q, i) => {
    if (q.type !== 'free_text' && q.options.length < 2) {
      ctx.addIssue({ code: 'custom', path: ['clarificationQuestions', i, 'options'], message: `Question ${q.id} is ${q.type} but has fewer than 2 options` });
    }
  });
});

export type PrdContent = z.infer<typeof PrdObjectSchema>;
export type ClarificationQuestion = z.infer<typeof ClarificationQuestionSchema>;
export type Assumption = z.infer<typeof AssumptionSchema>;
export type UserJourney = z.infer<typeof UserJourneySchema>;
export type Workflow = z.infer<typeof WorkflowSchema>;

/**
 * Repairs harmless model slips before validation so a good PRD is not thrown away for them:
 * dangling story references are dropped, choice questions without options become free text,
 * free-text questions lose stray options. Anything structurally wrong still fails validation.
 */
export function normalizePrd(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const prd = structuredClone(raw) as Record<string, unknown>;
  const stories = Array.isArray(prd.userStories) ? (prd.userStories as { id?: unknown }[]) : [];
  const storyIds = new Set(stories.map((s) => s?.id).filter((x): x is string => typeof x === 'string'));
  if (Array.isArray(prd.functionalRequirements)) {
    for (const fr of prd.functionalRequirements as Record<string, unknown>[]) {
      if (fr && Array.isArray(fr.relatedStoryIds)) fr.relatedStoryIds = (fr.relatedStoryIds as unknown[]).filter((x) => typeof x === 'string' && storyIds.has(x));
    }
  }
  if (Array.isArray(prd.assumptions)) prd.assumptions = (prd.assumptions as unknown[]).map(normalizeAssumption);
  if (Array.isArray(prd.userJourneys)) prd.userJourneys = (prd.userJourneys as unknown[]).map(normalizeJourney);
  if (!('workflows' in prd)) prd.workflows = [];
  if (Array.isArray(prd.workflows)) {
    for (const wf of prd.workflows as Record<string, unknown>[]) {
      if (!wf || !Array.isArray(wf.steps)) continue;
      const steps = wf.steps as Record<string, unknown>[];
      const ids = new Set(steps.map((st) => st?.id).filter((x): x is string => typeof x === 'string'));
      for (const st of steps) {
        if (st && Array.isArray(st.next)) st.next = (st.next as { to?: unknown }[]).filter((n) => n && typeof n.to === 'string' && ids.has(n.to));
      }
    }
  }
  if (Array.isArray(prd.clarificationQuestions)) {
    for (const q of prd.clarificationQuestions as Record<string, unknown>[]) {
      if (!q) continue;
      const opts = Array.isArray(q.options) ? (q.options as unknown[]).filter((o) => typeof o === 'string' && o.trim()) : [];
      if (q.type === 'free_text') q.options = [];
      else if (opts.length < 2) {
        q.type = 'free_text';
        q.options = [];
      } else q.options = opts;
    }
  }
  return prd;
}

/** Assumptions written before scope boundaries existed get "none" (or in/out when obvious from a scope category). */
export function normalizeAssumption(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const a = raw as Record<string, unknown>;
  const boundary = a.scopeBoundary === 'in' || a.scopeBoundary === 'out' ? a.scopeBoundary : 'none';
  return { ...a, scopeBoundary: a.category === 'scope' ? boundary : 'none' };
}

const LEGACY_JOURNEY = 'Carried over from the earlier journey format';

/**
 * Journeys written before structured steps existed had `steps: string[]` and no goal, scenarios or
 * source. They are converted without inventing content: missing fields stay empty.
 */
export function normalizeJourney(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const j = raw as Record<string, unknown>;
  const legacy = Array.isArray(j.steps) && j.steps.some((s) => typeof s === 'string');
  const steps = Array.isArray(j.steps)
    ? j.steps.map((s) => (typeof s === 'string' ? { action: s, systemResponse: '', decision: '' } : s))
    : j.steps;
  return {
    ...j,
    goal: j.goal ?? '',
    trigger: j.trigger ?? '',
    steps,
    scenarios: Array.isArray(j.scenarios) ? j.scenarios : [],
    relatedRequirementIds: Array.isArray(j.relatedRequirementIds) ? j.relatedRequirementIds : [],
    source: j.source ?? 'ai_assumption',
    sourceRef: j.sourceRef ?? (legacy ? LEGACY_JOURNEY : ''),
  };
}

/**
 * Sections every newly generated PRD must contain. The Zod schema allows them to be empty (older and
 * upgraded PRDs may not have them), but a fresh generation without them is incomplete.
 */
export function missingGeneratedSections(prd: PrdContent): string[] {
  const missing: string[] = [];
  if (!prd.personas.length) missing.push('personas');
  if (!prd.userJourneys.length) missing.push('userJourneys');
  if (!prd.workflows.length) missing.push('workflows');
  return missing;
}

/** Converts Zod issues to short, human-readable strings for storage and display. */
export function formatIssues(error: z.ZodError, max = 8): string[] {
  return error.issues.slice(0, max).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
}

/**
 * Converts a Zod schema to JSON Schema for LLM structured output. Constraints providers don't
 * support (lengths, counts, patterns) are removed here; Zod still enforces them after the response.
 */
export function toLlmJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: 'draft-7', io: 'output' }) as Record<string, unknown>;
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
  return walk(json) as Record<string, unknown>;
}

export function prdJsonSchema(): Record<string, unknown> {
  return toLlmJsonSchema(PrdObjectSchema);
}

/** Small counts stored next to the PRD so lists and the dashboard can show progress cheaply. */
export function prdCounts(prd: PrdContent) {
  return {
    functionalRequirements: prd.functionalRequirements.length,
    nonFunctionalRequirements: prd.nonFunctionalRequirements.length,
    userStories: prd.userStories.length,
    epics: prd.epics.length,
    assumptions: prd.assumptions.length,
    questions: prd.clarificationQuestions.length,
    userJourneys: prd.userJourneys.length,
    workflows: prd.workflows.length,
    requiredQuestions: prd.clarificationQuestions.filter((q) => q.required).length,
  };
}
