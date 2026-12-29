import type { Project } from '@/api/types';

/** Where a project's plan stands on its way from idea to approved PRD. */
export const PLAN_STAGES = [
  { key: 'brief', label: 'Brief', filter: 'not_started' },
  { key: 'drafting', label: 'Drafting', filter: 'generating' },
  { key: 'review', label: 'In review', filter: 'awaiting_approval' },
  { key: 'approved', label: 'Approved', filter: 'approved' },
] as const;
export type PlanStage = (typeof PLAN_STAGES)[number]['key'];

export function stageOf(p: Project): PlanStage {
  if (p.prd.approvalStatus === 'approved') return 'approved';
  if (p.prd.generationStatus === 'completed') return 'review';
  if (p.prd.generationStatus === 'not_started') return 'brief';
  return 'drafting';
}

export const isStuck = (p: Project) => p.prd.generationStatus === 'failed' && p.prd.approvalStatus !== 'approved';

export function openReviewItems(p: Project) {
  const r = p.prd.review;
  return {
    assumptions: r ? r.assumptions - r.assumptionsConfirmed - r.assumptionsRejected : 0,
    questions: r ? r.questions - r.questionsAnswered : 0,
  };
}

const URGENCY: Record<PlanStage, number> = { review: 1, brief: 2, drafting: 3, approved: 4 };
/** Most pressing first: failed drafts, then reviews, then briefs that still need writing. */
export const byUrgency = (a: Project, b: Project) => (isStuck(a) ? 0 : URGENCY[stageOf(a)]) - (isStuck(b) ? 0 : URGENCY[stageOf(b)]);
