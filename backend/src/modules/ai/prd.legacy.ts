import { normalizeAssumption, normalizeJourney, type PrdContent, type Source } from './prd.schema';

/**
 * PRD v1 (the original Phase 1 shape: `overview` + `constraintsAndAssumptions`). Older PRDs and
 * versions in MongoDB are stored like this. They are upgraded to v2 when read, never rewritten in
 * place, so the stored history stays exactly as it was generated.
 */
type V1Statement = { statement: string; origin: 'user_provided' | 'ai_inferred' };
export interface PrdContentV1 {
  overview: {
    productName: string;
    summary: string;
    problemStatement: string;
    targetAudience: string[];
    goals: string[];
    assumptions: V1Statement[];
  };
  functionalRequirements: { id: string; title: string; description: string; priority: PrdContent['functionalRequirements'][number]['priority']; module: string }[];
  nonFunctionalRequirements: {
    id: string;
    category: PrdContent['nonFunctionalRequirements'][number]['category'];
    title: string;
    description: string;
    priority: PrdContent['nonFunctionalRequirements'][number]['priority'];
    isAssumption: boolean;
  }[];
  epics: PrdContent['epics'];
  userStories: { id: string; title: string; description: string; priority: PrdContent['userStories'][number]['priority']; epicId: string; acceptanceCriteria: string[] }[];
  constraintsAndAssumptions: {
    technicalAssumptions: V1Statement[];
    productAssumptions: V1Statement[];
    limitations: string[];
    openQuestions: string[];
  };
}

export const isV1 = (c: unknown): c is PrdContentV1 => !!c && typeof c === 'object' && 'overview' in c && 'constraintsAndAssumptions' in c;

const UPGRADED = 'Carried over from the earlier PRD format';
const pad = (n: number, w: number) => String(n).padStart(w, '0');
const fromOrigin = (o: V1Statement['origin']): Source => (o === 'user_provided' ? 'user_brief' : 'ai_assumption');

/** Maps a v1 PRD onto the v2 structure without inventing content. Missing v2 sections stay empty. */
export function upgradeV1(v1: PrdContentV1): Record<string, unknown> {
  const o = v1.overview;
  const c = v1.constraintsAndAssumptions;
  const allStatements = [
    ...o.assumptions.map((s) => ({ ...s, kind: 'product' as const })),
    ...c.productAssumptions.map((s) => ({ ...s, kind: 'product' as const })),
    ...c.technicalAssumptions.map((s) => ({ ...s, kind: 'technical' as const })),
  ];
  const inferred = allStatements.filter((s) => s.origin === 'ai_inferred');
  const stated = allStatements.filter((s) => s.origin === 'user_provided');

  return {
    productName: o.productName,
    executiveSummary: o.summary,
    productVision: o.summary,
    problemStatement: o.problemStatement,
    goals: o.goals.map((g, i) => ({ id: `G-${pad(i + 1, 2)}`, goal: g, successMetric: '', source: 'user_brief', sourceRef: UPGRADED })),
    targetAudience: o.targetAudience,
    personas: [],
    scope: {
      summary: 'This PRD was created before scope was tracked separately. Ask the AI assistant to add a scope section.',
      inScope: [],
      outOfScope: c.limitations.map((l) => ({ feature: l, reason: 'Listed as a limitation in the earlier PRD', source: 'user_brief', sourceRef: UPGRADED })),
    },
    userJourneys: [],
    workflows: [],
    functionalRequirements: v1.functionalRequirements.map((r) => ({
      ...r,
      acceptanceCriteria: ['To be defined. This requirement predates per-requirement acceptance criteria; ask the AI assistant to add them.'],
      relatedStoryIds: [],
      source: 'user_brief',
      sourceRef: UPGRADED,
    })),
    nonFunctionalRequirements: v1.nonFunctionalRequirements.map((r) => ({
      ...r,
      acceptanceCriteria: [],
      source: r.isAssumption ? 'ai_assumption' : 'user_brief',
      sourceRef: UPGRADED,
    })),
    epics: v1.epics,
    userStories: v1.userStories.map((s) => ({ ...s, source: 'user_brief', sourceRef: UPGRADED })),
    businessRules: stated
      .filter((s) => s.kind === 'product')
      .map((s, i) => ({ id: `BR-${pad(i + 1, 2)}`, rule: s.statement, rationale: '', source: fromOrigin(s.origin), sourceRef: UPGRADED })),
    technicalConstraints: stated
      .filter((s) => s.kind === 'technical')
      .map((s, i) => ({ id: `TC-${pad(i + 1, 2)}`, constraint: s.statement, impact: '', source: fromOrigin(s.origin), sourceRef: UPGRADED })),
    externalDependencies: [],
    assumptions: inferred.map((s, i) => ({ id: `A-${pad(i + 1, 2)}`, statement: s.statement, category: s.kind, scopeBoundary: 'none', rationale: '', impactIfWrong: '' })),
    clarificationQuestions: c.openQuestions.map((q, i) => ({
      id: `Q-${pad(i + 1, 2)}`,
      question: q,
      context: '',
      type: 'free_text',
      options: [],
      required: false,
      relatedSection: '',
    })),
    risks: [],
    mvpRecommendations: {
      summary: 'This PRD was created before MVP recommendations were included. Ask the AI assistant to add them.',
      recommendations: [],
    },
  };
}

type LegacyScopeItem = { feature: string; description?: string; reason?: string; priority?: string; source?: Source; sourceRef?: string };
const PRIORITY_LABEL: Record<string, string> = { must: 'must have', should: 'should have', could: 'could have', wont: "won't have" };
const SOURCE_LABEL: Record<string, string> = {
  user_brief: 'stated in the brief',
  uploaded_document: 'from an uploaded document',
  clarification_answer: 'from a clarification answer',
  ai_assumption: 'inferred by the AI',
};
const origin = (i: LegacyScopeItem) =>
  [SOURCE_LABEL[i.source ?? ''] ?? '', i.sourceRef && i.sourceRef !== UPGRADED ? i.sourceRef : ''].filter(Boolean).join(': ');
const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/**
 * PRDs written before scope moved into assumptions had `scope.inScope` / `scope.outOfScope` lists.
 * Each item becomes a scope assumption (ids continue after the existing ones, so they are stable on
 * every read) and keeps its wording; nothing new is invented.
 */
function scopeItemsToAssumptions(scope: { inScope?: LegacyScopeItem[]; outOfScope?: LegacyScopeItem[] }, existing: { id: string }[]) {
  let n = Math.max(0, ...existing.map((a) => Number(/^A-(\d+)$/.exec(a.id)?.[1] ?? 0)));
  const next = () => `A-${pad(++n, 2)}`;
  const inScope = (scope.inScope ?? []).map((i) => ({
    id: next(),
    statement: clip(`${i.feature} is in scope for this release${i.description ? `: ${i.description}` : '.'}`, 1000),
    category: 'scope',
    scopeBoundary: 'in',
    rationale: clip(`Listed as in scope${i.priority ? ` (${PRIORITY_LABEL[i.priority] ?? i.priority})` : ''}${origin(i) ? `; ${origin(i)}` : ''}.`, 1000),
    impactIfWrong: '',
  }));
  const outOfScope = (scope.outOfScope ?? []).map((i) => ({
    id: next(),
    statement: clip(`${i.feature} is out of scope for this release.`, 1000),
    category: 'scope',
    scopeBoundary: 'out',
    rationale: clip([i.reason ?? '', origin(i) ? `(${origin(i)})` : ''].filter(Boolean).join(' '), 1000),
    impactIfWrong: '',
  }));
  return [...inScope, ...outOfScope];
}

/**
 * Early v2 PRDs had journeys with plain-string steps and no workflows section. They are filled in on
 * read (empty, never invented) so every reader sees the current shape.
 */
export function upgradeV2(content: Record<string, unknown>): PrdContent {
  const journeys = Array.isArray(content.userJourneys) ? content.userJourneys : [];
  const scope = (content.scope ?? {}) as { summary?: string; inScope?: LegacyScopeItem[]; outOfScope?: LegacyScopeItem[] };
  const assumptions = (Array.isArray(content.assumptions) ? content.assumptions : []).map(normalizeAssumption) as { id: string }[];
  return {
    ...content,
    scope: { summary: scope.summary ?? '' },
    assumptions: [...assumptions, ...scopeItemsToAssumptions(scope, assumptions)],
    userJourneys: journeys.map(normalizeJourney),
    workflows: Array.isArray(content.workflows) ? content.workflows : [],
  } as PrdContent;
}

/** Returns current-shape content for anything stored in the database (v1 and older v2 shapes are upgraded). */
export function upgradePrdContent(content: unknown): PrdContent | null {
  if (!content) return null;
  return upgradeV2(isV1(content) ? upgradeV1(content) : (content as Record<string, unknown>));
}
