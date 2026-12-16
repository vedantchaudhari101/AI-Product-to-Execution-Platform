import { Types } from 'mongoose';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/AppError';
import { enqueue } from '../../utils/jobs';
import { LLMError } from '../ai/provider';
import { refinePrdContent } from '../ai/prdGenerator';
import { diffPrd } from '../ai/prdDiff';
import { upgradePrdContent } from '../ai/prd.legacy';
import { PrdContentSchema, type PrdContent } from '../ai/prd.schema';
import type { RefinementInput } from '../ai/prdRefinement';
import { listDocuments } from '../documents/document.service';
import { assertProjectInOrg } from '../projects/project.service';
import { ProductBriefModel } from './productBrief.model';
import { PrdModel, PrdRefinementModel, PrdVersionModel } from './prd.model';
import { assertEditable, commitVersion, currentContent, hasAnswer, toBriefInput } from './prd.shared';

type RefinementDoc = InstanceType<typeof PrdRefinementModel>;

export function toRefinementSummary(r: RefinementDoc) {
  return {
    id: String(r._id),
    kind: r.kind,
    prompt: r.prompt,
    baseVersion: r.baseVersion,
    status: r.status,
    summary: r.summary,
    changes: r.changes.map((c) => ({ section: c.section, description: c.description })),
    changedSections: r.changedSections,
    warnings: r.warnings,
    error: r.error,
    resultVersion: r.resultVersion,
    rejectionReason: r.rejectionReason,
    createdBy: String(r.createdBy),
    createdAt: r.createdAt,
    decidedAt: r.decidedAt,
    aiModel: r.aiModel,
  };
}

/** Builds the full context the AI needs: current PRD, decisions, answers and project information. */
async function buildContext(orgId: Types.ObjectId, projectId: string, prd: InstanceType<typeof PrdModel>, instruction: string, kind: RefinementInput['kind']) {
  const project = await assertProjectInOrg(orgId, projectId);
  const brief = await ProductBriefModel.findOne({ project: project._id, organization: orgId });
  const docs = await listDocuments(orgId, projectId);
  const content = currentContent(prd)!;
  const reviews = new Map(prd.assumptionReviews.map((r) => [r.assumptionId, r]));
  const questionText = new Map(content.clarificationQuestions.map((q) => [q.id, q.question]));
  return {
    current: content,
    currentVersion: prd.currentVersion,
    instruction,
    kind,
    brief: toBriefInput(project, brief),
    documentNames: docs.filter((d) => d.usableForGeneration).map((d) => d.name),
    assumptions: content.assumptions.map((a) => {
      const r = reviews.get(a.id);
      return { id: a.id, statement: a.statement, status: (r?.status ?? 'pending') as 'pending' | 'confirmed' | 'rejected', note: r?.note ?? '' };
    }),
    answers: prd.questionAnswers.filter(hasAnswer).map((a) => ({
      id: a.questionId,
      question: questionText.get(a.questionId) ?? a.question,
      answer: [a.selectedOptions.join('; '), a.answer].filter((x) => x && x.trim()).join(' | Note: '),
    })),
  } satisfies RefinementInput;
}

/**
 * Starts an AI refinement in the background and returns the pending request. One refinement may run
 * per PRD at a time; a new request supersedes any proposal still awaiting review.
 */
export async function startRefinement(
  orgId: Types.ObjectId,
  projectId: string,
  userId: string,
  opts: { prompt: string; kind?: RefinementInput['kind'] },
) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOne({ project: projectId, organization: orgId });
  assertEditable(prd);
  if (await PrdRefinementModel.exists({ prd: prd._id, status: 'generating' })) {
    throw AppError.conflict('An AI refinement is already running for this PRD. Wait for it to finish.');
  }
  const kind = opts.kind ?? 'prompt';
  const context = await buildContext(orgId, projectId, prd, opts.prompt, kind);
  await PrdRefinementModel.updateMany({ prd: prd._id, status: 'ready' }, { $set: { status: 'superseded' } });
  const refinement = await PrdRefinementModel.create({
    organization: orgId,
    project: prd.project,
    prd: prd._id,
    kind,
    prompt: opts.prompt,
    baseVersion: prd.currentVersion,
    status: 'generating',
    startedAt: new Date(),
    createdBy: userId,
  });
  enqueue(`refine-prd:${projectId}`, () => runRefinement(refinement._id, context));
  return toRefinementSummary(refinement);
}

/** Background part: ask the model, merge + validate, store as a proposal. The PRD itself is untouched. */
export async function runRefinement(refinementId: Types.ObjectId, context: RefinementInput) {
  try {
    const result = await refinePrdContent(context);
    await PrdRefinementModel.updateOne(
      { _id: refinementId, status: 'generating' },
      {
        $set: {
          status: 'ready',
          proposedContent: result.content,
          summary: result.summary,
          changes: result.changes,
          changedSections: result.diff.changedSections,
          warnings: result.warnings,
          aiProvider: result.provider,
          aiModel: result.model,
        },
      },
    );
    logger.info({ refinementId: String(refinementId), sections: result.diff.changedSections }, 'PRD refinement proposed');
  } catch (err) {
    const message = err instanceof LLMError ? err.message : 'The AI refinement failed unexpectedly';
    if (!(err instanceof LLMError)) logger.error({ err, refinementId: String(refinementId) }, 'PRD refinement crashed');
    await PrdRefinementModel.updateOne({ _id: refinementId, status: 'generating' }, { $set: { status: 'failed', error: message } });
  }
}

async function loadRefinement(orgId: Types.ObjectId, projectId: string, refinementId: string) {
  await assertProjectInOrg(orgId, projectId);
  const r = await PrdRefinementModel.findOne({ _id: refinementId, project: projectId, organization: orgId });
  if (!r) throw AppError.notFound('Refinement');
  return r;
}

export async function listRefinements(orgId: Types.ObjectId, projectId: string) {
  await assertProjectInOrg(orgId, projectId);
  const items = await PrdRefinementModel.find({ project: projectId, organization: orgId }).select('-proposedContent').sort({ createdAt: -1 }).limit(100);
  return items.map(toRefinementSummary);
}

/** Proposal details with a section-level diff against the version it was based on. */
export async function getRefinement(orgId: Types.ObjectId, projectId: string, refinementId: string) {
  const r = await loadRefinement(orgId, projectId, refinementId);
  let diff = null;
  if (r.proposedContent) {
    const base = await PrdVersionModel.findOne({ prd: r.prd, version: r.baseVersion }).lean();
    const baseContent = upgradePrdContent(base?.content ?? null);
    if (baseContent) diff = diffPrd(baseContent, r.proposedContent as PrdContent);
  }
  return { ...toRefinementSummary(r), proposedContent: (r.proposedContent as PrdContent | null) ?? null, diff };
}

/** Accepting saves the proposal as a new PRD version. Only possible while it is based on the current version. */
export async function acceptRefinement(orgId: Types.ObjectId, projectId: string, refinementId: string, userId: string) {
  const r = await loadRefinement(orgId, projectId, refinementId);
  if (r.status !== 'ready') throw AppError.conflict(`This proposal is ${r.status} and can no longer be accepted`);
  const prd = await PrdModel.findById(r.prd);
  assertEditable(prd);
  if (prd.currentVersion !== r.baseVersion) {
    await PrdRefinementModel.updateOne({ _id: r._id, status: 'ready' }, { $set: { status: 'superseded' } });
    throw AppError.conflict(`The PRD has changed since this proposal was created (now version ${prd.currentVersion}). Run the request again.`);
  }
  // Re-validate before persisting: stored proposals are treated as untrusted model output.
  const content = PrdContentSchema.parse(r.proposedContent);
  const claimed = await PrdRefinementModel.findOneAndUpdate({ _id: r._id, status: 'ready' }, { $set: { status: 'accepted' } }, { returnDocument: 'after' });
  if (!claimed) throw AppError.conflict('This proposal was already handled');
  try {
    const label = r.kind === 'clarifications' ? 'Applied clarification answers' : `AI refinement: "${r.prompt.slice(0, 120)}${r.prompt.length > 120 ? '…' : ''}"`;
    const updated = await commitVersion(prd, {
      content,
      source: 'refined',
      changeSummary: r.summary ? `${label}. ${r.summary}` : label,
      userId,
      expectedVersion: r.baseVersion,
      refinementId: r._id,
      aiProvider: r.aiProvider,
      aiModel: r.aiModel,
    });
    const version = updated.currentVersion;
    await PrdRefinementModel.updateOne({ _id: r._id }, { $set: { resultVersion: version, decidedBy: userId, decidedAt: new Date() } });
    if (r.kind === 'clarifications') {
      // Answers sent with this request are now reflected in the PRD.
      const answered = prd.questionAnswers.filter(hasAnswer).map((a) => a.questionId);
      await PrdModel.updateOne(
        { _id: prd._id },
        { $set: { 'questionAnswers.$[a].status': 'incorporated', 'questionAnswers.$[a].incorporatedInVersion': version } },
        { arrayFilters: [{ 'a.questionId': { $in: answered }, 'a.status': 'answered' }] },
      );
    }
    return (await PrdModel.findById(prd._id))!;
  } catch (err) {
    await PrdRefinementModel.updateOne({ _id: r._id, status: 'accepted', resultVersion: null }, { $set: { status: 'ready' } });
    throw err;
  }
}

export async function rejectRefinement(orgId: Types.ObjectId, projectId: string, refinementId: string, userId: string, reason: string) {
  const r = await loadRefinement(orgId, projectId, refinementId);
  const updated = await PrdRefinementModel.findOneAndUpdate(
    { _id: r._id, status: { $in: ['ready', 'generating'] } },
    { $set: { status: 'rejected', rejectionReason: reason, decidedBy: new Types.ObjectId(userId), decidedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!updated) throw AppError.conflict(`This proposal is ${r.status} and can no longer be rejected`);
  return toRefinementSummary(updated);
}
