import { Types } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/AppError';
import { enqueue } from '../../utils/jobs';
import { LLMError } from '../ai/provider';
import { getAIStatus } from '../ai/providerFactory';
import { generatePrdContent, type BriefInput } from '../ai/prdGenerator';
import { budgetDocuments, type SourceDocument } from '../ai/prdTask';
import { upgradePrdContent } from '../ai/prd.legacy';
import { diffPrd } from '../ai/prdDiff';
import type { PrdContent } from '../ai/prd.schema';
import { loadDocumentsForGeneration } from '../documents/document.service';
import { ProjectModel } from '../projects/project.model';
import { assertProjectInOrg } from '../projects/project.service';
import { ProductBriefModel } from './productBrief.model';
import { PrdModel, PrdRefinementModel, PrdVersionModel, type GenerationStage } from './prd.model';
import { assertEditable, commitVersion, contentIndex, currentContent, reviewSummary, toBriefInput, type PrdDoc } from './prd.shared';
import { toRefinementSummary } from './refinement.service';

export async function toPrdDto(prd: PrdDoc | null, projectId: string) {
  if (!prd) {
    return {
      id: null,
      projectId,
      content: null,
      currentVersion: 0,
      generationStatus: 'not_started',
      generationError: null,
      generationStage: null,
      generationStartedAt: null,
      approvalStatus: 'draft',
      approvedAt: null,
      approvedBy: null,
      approvedVersion: null,
      lastGeneratedAt: null,
      aiProvider: null,
      aiModel: null,
      updatedAt: null,
      sources: [],
      assumptionReviews: [],
      questionAnswers: [],
      reviewSummary: reviewSummary({ assumptionReviews: [], questionAnswers: [] } as never, null),
      activeRefinement: null,
    };
  }
  const content = currentContent(prd);
  const active = await PrdRefinementModel.findOne({ prd: prd._id, status: { $in: ['generating', 'ready'] } })
    .select('-proposedContent')
    .sort({ createdAt: -1 });
  return {
    id: String(prd._id),
    projectId,
    content,
    currentVersion: prd.currentVersion,
    generationStatus: prd.generationStatus,
    generationError: prd.generationError,
    generationStage: prd.generationStatus === 'generating' ? (prd.generationStage ?? 'preparing') : null,
    generationStartedAt: prd.generationStatus === 'generating' ? prd.generationStartedAt : null,
    approvalStatus: prd.approvalStatus,
    approvedAt: prd.approvedAt,
    approvedBy: prd.approvedBy ? String(prd.approvedBy) : null,
    approvedVersion: prd.approvedVersion,
    lastGeneratedAt: prd.lastGeneratedAt,
    aiProvider: prd.aiProvider,
    aiModel: prd.aiModel,
    updatedAt: prd.updatedAt,
    sources: (prd.sources ?? []).map((s) => ({ documentId: String(s.documentId), name: s.name, format: s.format, charsUsed: s.charsUsed, truncated: s.truncated })),
    assumptionReviews: prd.assumptionReviews.map((r) => ({
      assumptionId: r.assumptionId,
      statement: r.statement,
      status: r.status,
      note: r.note,
      updatedAt: r.updatedAt,
    })),
    questionAnswers: prd.questionAnswers.map((a) => ({
      questionId: a.questionId,
      question: a.question,
      answer: a.answer,
      selectedOptions: a.selectedOptions,
      status: a.status,
      incorporatedInVersion: a.incorporatedInVersion,
      updatedAt: a.updatedAt,
    })),
    reviewSummary: reviewSummary(prd, content),
    activeRefinement: active ? toRefinementSummary(active) : null,
  };
}

export async function getPrd(orgId: Types.ObjectId, projectId: string) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOne({ project: projectId, organization: orgId });
  return toPrdDto(prd, projectId);
}

export function assertAIConfigured() {
  if (!getAIStatus().configured) {
    throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI generation is not configured on the server. An administrator must set GEMINI_API_KEY (or LLM_PROVIDER and LLM_API_KEY) in the backend .env.');
  }
}

/**
 * A "generating" PRD older than this is assumed orphaned (e.g. server restarted mid-call).
 * It must outlast a full call including retries, or a still-running job could be overtaken.
 */
export const staleAfterMs = () => Math.max(env.LLM_TIMEOUT_MS * 3, env.GEMINI_TOTAL_TIMEOUT_MS) + 60_000;

/**
 * Validates preconditions, marks the PRD as generating and hands the LLM call to a background job.
 * Generation needs a submitted brief, at least one readable uploaded document, or both.
 * Returns immediately; clients poll GET /prd for the result.
 */
export async function startGeneration(orgId: Types.ObjectId, projectId: string, userId: string, opts: { instructions?: string } = {}) {
  const project = await assertProjectInOrg(orgId, projectId);
  const brief = await ProductBriefModel.findOne({ project: project._id, organization: orgId });
  const documents = await loadDocumentsForGeneration(orgId, project._id);
  const briefReady = brief?.status === 'submitted';
  if (!briefReady && !documents.length) {
    throw AppError.badRequest('Submit the product brief or upload a readable requirements document before generating a PRD');
  }
  assertAIConfigured();

  const existing = await PrdModel.findOne({ project: project._id, organization: orgId });
  if (existing?.approvalStatus === 'approved') throw AppError.conflict('This PRD is approved. Reopen it before regenerating.');
  const now = new Date();
  if (existing?.generationStatus === 'generating' && existing.generationStartedAt && now.getTime() - existing.generationStartedAt.getTime() < staleAfterMs()) {
    throw AppError.conflict('A PRD is already being generated for this project');
  }
  if (existing && (await PrdRefinementModel.exists({ prd: existing._id, status: 'generating' }))) {
    throw AppError.conflict('An AI refinement is in progress. Wait for it to finish before regenerating.');
  }

  const generatingFields = { generationStatus: 'generating' as const, generationError: null, generationStartedAt: now, generationStage: 'preparing' as const };
  let prd: PrdDoc | null;
  if (existing) {
    // Conditional update guards against two concurrent requests both starting a generation.
    prd = await PrdModel.findOneAndUpdate(
      { _id: existing._id, updatedAt: existing.updatedAt, approvalStatus: 'draft' },
      { $set: generatingFields },
      { returnDocument: 'after' },
    );
    if (!prd) throw AppError.conflict('The PRD changed while starting generation. Try again.');
  } else {
    try {
      prd = await PrdModel.create({ organization: orgId, project: project._id, ...generatingFields });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw AppError.conflict('A PRD is already being generated for this project');
      throw err;
    }
  }

  const input = toBriefInput(project, brief);
  const prdId = prd._id;
  // The start time identifies this run: only the run that set it may complete or fail the PRD.
  const runId = now;
  enqueue(`generate-prd:${projectId}`, () => runGeneration(prdId, input, userId, documents, opts.instructions, runId));
  return toPrdDto(prd, projectId);
}

/** Background part: call the LLM, validate, then persist. The model never touches the database. */
export async function runGeneration(
  prdId: Types.ObjectId,
  input: BriefInput,
  userId: string,
  documents: (SourceDocument & { id: string; format: string })[] = [],
  instructions?: string,
  runId?: Date,
) {
  // Transient LLM failures are retried inside the provider call, before anything is written, and
  // the result is committed once with a filter on this run's id. A run that was declared stale and
  // replaced by a newer one therefore cannot add a duplicate version or overwrite the newer status.
  const thisRun = { generationStatus: 'generating' as const, ...(runId ? { generationStartedAt: runId } : {}) };
  // Stage updates don't touch updatedAt: it guards concurrent starts and edits.
  const setStage = async (stage: GenerationStage) => {
    await PrdModel.updateOne({ _id: prdId, ...thisRun }, { $set: { generationStage: stage } }, { timestamps: false });
  };
  try {
    const { content, provider, model } = await generatePrdContent(input, { documents, instructions, onStage: setStage });
    const prd = await PrdModel.findOne({ _id: prdId, ...thisRun });
    if (!prd) {
      logger.warn({ prdId: String(prdId) }, 'PRD generation finished after it was superseded; result discarded');
      return;
    }
    await setStage('saving');
    const used = budgetDocuments(documents);
    const sources = used.map((d) => ({ documentId: new Types.ObjectId(d.id), name: d.name, format: d.format, charsUsed: d.charsUsed, truncated: d.truncated }));
    await commitVersion(prd, {
      content,
      source: 'generated',
      changeSummary: prd.currentVersion === 0 ? 'Initial AI-generated PRD' : 'Regenerated by AI',
      userId,
      expectedVersion: prd.currentVersion,
      filter: thisRun,
      set: {
        generationStatus: 'completed',
        generationError: null,
        generationStage: null,
        lastGeneratedAt: new Date(),
        approvalStatus: 'draft',
        aiProvider: provider,
        aiModel: model,
        sources,
      },
      aiProvider: provider,
      aiModel: model,
      sources,
    });
    await ProjectModel.updateOne({ _id: prd.project, status: 'draft' }, { $set: { status: 'planning' } });
    logger.info({ prdId: String(prdId), version: prd.currentVersion + 1, provider, model, documents: documents.length }, 'PRD generated');
  } catch (err) {
    const message = err instanceof LLMError ? err.message : err instanceof AppError ? err.message : 'PRD generation failed unexpectedly';
    if (!(err instanceof LLMError) && !(err instanceof AppError)) logger.error({ err, prdId: String(prdId) }, 'PRD generation crashed');
    else logger.warn({ prdId: String(prdId), code: (err as LLMError).code, attempts: (err as LLMError).attempts }, message);
    // Previous content (if any) is kept so a failed regeneration never loses work.
    await PrdModel.updateOne({ _id: prdId, ...thisRun }, { $set: { generationStatus: 'failed', generationError: message, generationStage: null } });
  }
}

/** Advanced manual edit: the full PRD is validated by Zod (in the route) and saved as a new version. */
export async function updatePrd(
  orgId: Types.ObjectId,
  projectId: string,
  userId: string,
  input: { content: PrdContent; baseVersion: number; changeSummary: string },
) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOne({ project: projectId, organization: orgId });
  if (!prd || !prd.content) throw AppError.notFound('PRD');
  assertEditable(prd);
  if (prd.currentVersion !== input.baseVersion) {
    throw AppError.conflict(`The PRD was changed by someone else (now version ${prd.currentVersion}). Reload to see the latest version.`);
  }
  const updated = await commitVersion(prd, {
    content: input.content,
    source: 'edited',
    changeSummary: input.changeSummary || 'Edited manually',
    userId,
    expectedVersion: input.baseVersion,
  });
  return toPrdDto(updated, projectId);
}

/** Restores an earlier version by saving its content as a new version. History is never rewritten. */
export async function restoreVersion(orgId: Types.ObjectId, projectId: string, userId: string, version: number) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOne({ project: projectId, organization: orgId });
  assertEditable(prd);
  if (version === prd.currentVersion) throw AppError.badRequest(`Version ${version} is already the current version`);
  const old = await PrdVersionModel.findOne({ prd: prd._id, organization: orgId, version }).lean();
  if (!old) throw AppError.notFound('PRD version');
  const content = upgradePrdContent(old.content)!;
  const updated = await commitVersion(prd, {
    content,
    source: 'restored',
    changeSummary: `Restored from version ${version}`,
    userId,
    expectedVersion: prd.currentVersion,
    restoredFrom: version,
    sources: old.sources,
  });
  return toPrdDto(updated, projectId);
}

export async function approvePrd(orgId: Types.ObjectId, projectId: string, userId: string) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOneAndUpdate(
    { project: projectId, organization: orgId, approvalStatus: 'draft', generationStatus: { $ne: 'generating' }, content: { $ne: null } },
    { $set: { approvalStatus: 'approved', approvedBy: new Types.ObjectId(userId), approvedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!prd) {
    const current = await PrdModel.findOne({ project: projectId, organization: orgId });
    if (!current || !current.content) throw AppError.badRequest('There is no generated PRD to approve yet');
    if (current.approvalStatus === 'approved') throw AppError.conflict('This PRD is already approved');
    throw AppError.conflict('Wait for the current generation to finish before approving');
  }
  prd.approvedVersion = prd.currentVersion;
  await prd.save();
  // Pending proposals cannot be accepted into an approved PRD.
  await PrdRefinementModel.updateMany({ prd: prd._id, status: 'ready' }, { $set: { status: 'superseded' } });
  // An approved PRD means planning is done and the project is ready for execution (Phase 2).
  await ProjectModel.updateOne({ _id: prd.project, status: { $in: ['draft', 'planning'] } }, { $set: { status: 'active' } });
  return toPrdDto(prd, projectId);
}

export async function reopenPrd(orgId: Types.ObjectId, projectId: string) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOneAndUpdate(
    { project: projectId, organization: orgId, approvalStatus: 'approved' },
    { $set: { approvalStatus: 'draft', approvedBy: null, approvedAt: null, approvedVersion: null } },
    { returnDocument: 'after' },
  );
  if (!prd) throw AppError.conflict('Only an approved PRD can be reopened');
  await ProjectModel.updateOne({ _id: prd.project, status: 'active' }, { $set: { status: 'planning' } });
  return toPrdDto(prd, projectId);
}

export async function listVersions(orgId: Types.ObjectId, projectId: string) {
  await assertProjectInOrg(orgId, projectId);
  const versions = await PrdVersionModel.find({ project: projectId, organization: orgId })
    .select('-content')
    .sort({ version: -1 })
    .populate('createdBy', 'name')
    .populate('refinement', 'prompt kind summary')
    .lean();
  return versions.map((v) => {
    const by = v.createdBy as unknown as { _id: unknown; name: string } | null;
    const ref = v.refinement as unknown as { _id: unknown; prompt: string; kind: string; summary: string } | null;
    return {
      version: v.version,
      source: v.source,
      changeSummary: v.changeSummary,
      changedSections: v.changedSections ?? [],
      restoredFrom: v.restoredFrom ?? null,
      refinement: ref ? { id: String(ref._id), prompt: ref.prompt, kind: ref.kind, summary: ref.summary } : null,
      sources: (v.sources ?? []).map((s) => ({ name: s.name, format: s.format })),
      createdAt: v.createdAt,
      createdBy: by ? { id: String(by._id), name: by.name } : null,
      aiProvider: v.aiProvider,
      aiModel: v.aiModel,
    };
  });
}

async function loadVersionContent(orgId: Types.ObjectId, projectId: string, version: number) {
  const v = await PrdVersionModel.findOne({ project: projectId, organization: orgId, version }).lean();
  if (!v) throw AppError.notFound(`PRD version ${version}`);
  return { doc: v, content: upgradePrdContent(v.content)! };
}

export async function getVersion(orgId: Types.ObjectId, projectId: string, version: number) {
  await assertProjectInOrg(orgId, projectId);
  const { doc: v, content } = await loadVersionContent(orgId, projectId, version);
  return { version: v.version, source: v.source, changeSummary: v.changeSummary, changedSections: v.changedSections ?? [], createdAt: v.createdAt, content };
}

/** Section-level diff between two saved versions. */
export async function compareVersions(orgId: Types.ObjectId, projectId: string, from: number, to: number) {
  await assertProjectInOrg(orgId, projectId);
  const [a, b] = await Promise.all([loadVersionContent(orgId, projectId, from), loadVersionContent(orgId, projectId, to)]);
  return { from, to, diff: diffPrd(a.content, b.content) };
}

export async function getRequirements(orgId: Types.ObjectId, projectId: string) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOne({ project: projectId, organization: orgId });
  const content = currentContent(prd);
  return {
    generationStatus: prd?.generationStatus ?? 'not_started',
    approvalStatus: prd?.approvalStatus ?? 'draft',
    version: prd?.currentVersion ?? 0,
    functionalRequirements: content?.functionalRequirements ?? [],
    nonFunctionalRequirements: content?.nonFunctionalRequirements ?? [],
    epics: content?.epics ?? [],
    userStories: content?.userStories ?? [],
  };
}

/** On boot, fail generations and refinements orphaned by a restart so users can retry. */
export async function recoverStaleGenerations() {
  const cutoff = new Date(Date.now() - staleAfterMs());
  const res = await PrdModel.updateMany(
    { generationStatus: 'generating', generationStartedAt: { $lt: cutoff } },
    { $set: { generationStatus: 'failed', generationError: 'Generation was interrupted. Please try again.', generationStage: null } },
  );
  if (res.modifiedCount) logger.warn({ count: res.modifiedCount }, 'Marked interrupted PRD generations as failed');
  const refs = await PrdRefinementModel.updateMany(
    { status: 'generating', startedAt: { $lt: cutoff } },
    { $set: { status: 'failed', error: 'The refinement was interrupted. Please try again.' } },
  );
  if (refs.modifiedCount) logger.warn({ count: refs.modifiedCount }, 'Marked interrupted PRD refinements as failed');
}

/** Safe, idempotent backfill: PRDs saved before contentIndex existed get one (content itself is untouched). */
export async function backfillContentIndexes() {
  // Also refresh PRDs still stored with in/out-of-scope lists: those items are read as scope assumptions.
  const prds = await PrdModel.find({ content: { $ne: null }, $or: [{ contentIndex: null }, { 'content.scope.inScope': { $exists: true } }] }).select('content');
  for (const prd of prds) {
    const content = currentContent(prd);
    if (content) await PrdModel.updateOne({ _id: prd._id }, { $set: { contentIndex: contentIndex(content) } });
  }
  if (prds.length) logger.info({ count: prds.length }, 'Backfilled PRD content indexes');
}
