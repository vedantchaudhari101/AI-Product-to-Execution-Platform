import { Types } from 'mongoose';
import { AppError } from '../../utils/AppError';
import { upgradePrdContent } from '../ai/prd.legacy';
import { diffPrd } from '../ai/prdDiff';
import type { BriefInput } from '../ai/prdTask';
import type { PrdContent } from '../ai/prd.schema';
import { ProjectModel } from '../projects/project.model';
import { PrdModel, PrdRefinementModel, PrdVersionModel, type VersionSource } from './prd.model';

export type PrdDoc = InstanceType<typeof PrdModel>;
type ProjectLike = { name: string; description: string; targetDeadline?: Date | null; teamSize?: number | null };
type BriefLike = {
  productDescription: string;
  problemStatement: string;
  targetAudience: string;
  objectives: string[];
  expectedFeatures: string[];
  constraints: string;
};

export function toBriefInput(project: ProjectLike, brief: BriefLike | null): BriefInput {
  return {
    projectName: project.name,
    projectDescription: project.description,
    productDescription: brief?.productDescription ?? '',
    problemStatement: brief?.problemStatement ?? '',
    targetAudience: brief?.targetAudience ?? '',
    objectives: brief?.objectives ?? [],
    expectedFeatures: brief?.expectedFeatures ?? [],
    constraints: brief?.constraints ?? '',
    targetDeadline: project.targetDeadline ?? null,
    teamSize: project.teamSize ?? null,
  };
}

/** Current content in v2 shape, whatever shape it is stored in. */
export const currentContent = (prd: { content?: unknown } | null): PrdContent | null => upgradePrdContent(prd?.content ?? null);

export function contentIndex(content: PrdContent) {
  return {
    assumptionIds: content.assumptions.map((a) => a.id),
    questionIds: content.clarificationQuestions.map((q) => q.id),
    requiredQuestionIds: content.clarificationQuestions.filter((q) => q.required).map((q) => q.id),
    functionalRequirements: content.functionalRequirements.length,
    userStories: content.userStories.length,
  };
}

/** Review progress for the current content: what has been confirmed, rejected and answered. */
export function reviewSummary(prd: Pick<PrdDoc, 'assumptionReviews' | 'questionAnswers'>, content: PrdContent | null) {
  const empty = { assumptions: { total: 0, confirmed: 0, rejected: 0, pending: 0 }, questions: { total: 0, required: 0, answered: 0, requiredAnswered: 0 } };
  if (!content) return empty;
  const reviews = new Map(prd.assumptionReviews.map((r) => [r.assumptionId, r.status]));
  const a = { ...empty.assumptions, total: content.assumptions.length };
  for (const item of content.assumptions) {
    const s = reviews.get(item.id) ?? 'pending';
    a[s as 'confirmed' | 'rejected' | 'pending'] += 1;
  }
  const answered = new Set(prd.questionAnswers.filter((x) => hasAnswer(x)).map((x) => x.questionId));
  const q = { total: content.clarificationQuestions.length, required: 0, answered: 0, requiredAnswered: 0 };
  for (const item of content.clarificationQuestions) {
    if (item.required) q.required += 1;
    if (answered.has(item.id)) {
      q.answered += 1;
      if (item.required) q.requiredAnswered += 1;
    }
  }
  return { assumptions: a, questions: q };
}

export const hasAnswer = (a: { answer?: string | null; selectedOptions?: string[] | null }) =>
  !!(a.answer && a.answer.trim()) || !!(a.selectedOptions && a.selectedOptions.length);

/** Marks proposals that were based on an older version as superseded (they can no longer be accepted). */
export async function supersedeStaleRefinements(prdId: Types.ObjectId, newVersion: number, exceptId?: Types.ObjectId) {
  await PrdRefinementModel.updateMany(
    { prd: prdId, status: 'ready', baseVersion: { $lt: newVersion }, ...(exceptId ? { _id: { $ne: exceptId } } : {}) },
    { $set: { status: 'superseded' } },
  );
}

interface CommitOptions {
  content: PrdContent;
  source: VersionSource;
  changeSummary: string;
  userId: string | Types.ObjectId;
  expectedVersion: number;
  /** Extra filter conditions for the conditional update (defaults to: PRD is a draft). */
  filter?: Record<string, unknown>;
  set?: Record<string, unknown>;
  aiProvider?: string | null;
  aiModel?: string | null;
  refinementId?: Types.ObjectId | null;
  restoredFrom?: number | null;
  sources?: unknown[];
}

/**
 * The only way a new PRD version is written. Uses optimistic concurrency on currentVersion, stores
 * an immutable snapshot with the sections that changed, and invalidates stale proposals.
 */
export async function commitVersion(prd: PrdDoc, opts: CommitOptions): Promise<PrdDoc> {
  const version = opts.expectedVersion + 1;
  const previous = currentContent(prd);
  const updated = await PrdModel.findOneAndUpdate(
    { _id: prd._id, currentVersion: opts.expectedVersion, ...(opts.filter ?? { approvalStatus: 'draft' }) },
    { $set: { content: opts.content, currentVersion: version, contentIndex: contentIndex(opts.content), ...(opts.set ?? {}) } },
    { returnDocument: 'after' },
  );
  if (!updated) throw AppError.conflict('The PRD changed in the meantime. Reload to see the latest version and try again.');
  await PrdVersionModel.create({
    organization: prd.organization,
    project: prd.project,
    prd: prd._id,
    version,
    source: opts.source,
    content: opts.content,
    changeSummary: opts.changeSummary,
    changedSections: previous ? diffPrd(previous, opts.content).changedSections : [],
    refinement: opts.refinementId ?? null,
    restoredFrom: opts.restoredFrom ?? null,
    sources: opts.sources ?? prd.sources ?? [],
    createdBy: opts.userId,
    aiProvider: opts.aiProvider ?? null,
    aiModel: opts.aiModel ?? null,
  });
  await supersedeStaleRefinements(prd._id, version, opts.refinementId ?? undefined);
  await ProjectModel.updateOne({ _id: prd.project }, { $currentDate: { updatedAt: true } });
  return updated;
}

export function assertEditable(prd: PrdDoc | null): asserts prd is PrdDoc {
  if (!prd || !prd.content) throw AppError.badRequest('Generate a PRD first');
  if (prd.approvalStatus === 'approved') throw AppError.conflict('Approved PRDs are read-only. Reopen it to make changes.');
  if (prd.generationStatus === 'generating') throw AppError.conflict('Wait for the current generation to finish');
}

export const oid = (id: string) => new Types.ObjectId(id);
