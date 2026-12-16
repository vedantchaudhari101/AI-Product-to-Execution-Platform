import { Types } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/AppError';
import { enqueue } from '../../utils/jobs';
import { LLMError } from '../ai/provider';
import { getAIStatus } from '../ai/providerFactory';
import { generatePrdContent, type BriefInput } from '../ai/prdGenerator';
import type { PrdContent } from '../ai/prd.schema';
import { ProjectModel } from '../projects/project.model';
import { assertProjectInOrg } from '../projects/project.service';
import { ProductBriefModel } from './productBrief.model';
import { PrdModel, PrdVersionModel } from './prd.model';

type PrdDoc = InstanceType<typeof PrdModel>;

export function toPrdDto(prd: PrdDoc | null, projectId: string) {
  if (!prd) {
    return {
      id: null,
      projectId,
      content: null,
      currentVersion: 0,
      generationStatus: 'not_started',
      generationError: null,
      approvalStatus: 'draft',
      approvedAt: null,
      approvedBy: null,
      approvedVersion: null,
      lastGeneratedAt: null,
      aiProvider: null,
      aiModel: null,
      updatedAt: null,
    };
  }
  return {
    id: String(prd._id),
    projectId,
    content: (prd.content as PrdContent | null) ?? null,
    currentVersion: prd.currentVersion,
    generationStatus: prd.generationStatus,
    generationError: prd.generationError,
    approvalStatus: prd.approvalStatus,
    approvedAt: prd.approvedAt,
    approvedBy: prd.approvedBy ? String(prd.approvedBy) : null,
    approvedVersion: prd.approvedVersion,
    lastGeneratedAt: prd.lastGeneratedAt,
    aiProvider: prd.aiProvider,
    aiModel: prd.aiModel,
    updatedAt: prd.updatedAt,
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

/** A "generating" PRD older than this is assumed orphaned (e.g. server restarted mid-call). */
const staleAfterMs = () => env.LLM_TIMEOUT_MS * 3 + 60_000;

/**
 * Validates preconditions, marks the PRD as generating and hands the LLM call to a background job.
 * Returns immediately; clients poll GET /prd for the result.
 */
export async function startGeneration(orgId: Types.ObjectId, projectId: string, userId: string) {
  const project = await assertProjectInOrg(orgId, projectId);
  const brief = await ProductBriefModel.findOne({ project: project._id, organization: orgId });
  if (!brief || brief.status !== 'submitted') throw AppError.badRequest('Submit the product brief before generating a PRD');

  assertAIConfigured();

  const existing = await PrdModel.findOne({ project: project._id, organization: orgId });
  if (existing?.approvalStatus === 'approved') throw AppError.conflict('This PRD is approved. Reopen it before regenerating.');
  const now = new Date();
  if (existing?.generationStatus === 'generating' && existing.generationStartedAt && now.getTime() - existing.generationStartedAt.getTime() < staleAfterMs()) {
    throw AppError.conflict('A PRD is already being generated for this project');
  }

  const generatingFields = { generationStatus: 'generating' as const, generationError: null, generationStartedAt: now };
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

  const input: BriefInput = {
    projectName: project.name,
    projectDescription: project.description,
    productDescription: brief.productDescription,
    problemStatement: brief.problemStatement,
    targetAudience: brief.targetAudience,
    objectives: brief.objectives,
    expectedFeatures: brief.expectedFeatures,
    constraints: brief.constraints,
    targetDeadline: project.targetDeadline ?? null,
    teamSize: project.teamSize ?? null,
  };
  const prdId = prd._id;
  enqueue(`generate-prd:${projectId}`, () => runGeneration(prdId, input, userId));
  return toPrdDto(prd, projectId);
}

/** Background part: call the LLM, validate, then persist. The model never touches the database. */
export async function runGeneration(prdId: Types.ObjectId, input: BriefInput, userId: string) {
  try {
    const { content, provider, model } = await generatePrdContent(input);
    const prd = await PrdModel.findById(prdId);
    if (!prd || prd.generationStatus !== 'generating') return; // deleted or superseded meanwhile
    const version = prd.currentVersion + 1;
    await PrdVersionModel.create({
      organization: prd.organization,
      project: prd.project,
      prd: prd._id,
      version,
      source: 'generated',
      content,
      changeSummary: version === 1 ? 'Initial AI-generated PRD' : 'Regenerated by AI',
      createdBy: userId,
      aiProvider: provider,
      aiModel: model,
    });
    await PrdModel.updateOne(
      { _id: prd._id },
      {
        $set: {
          content,
          currentVersion: version,
          generationStatus: 'completed',
          generationError: null,
          lastGeneratedAt: new Date(),
          approvalStatus: 'draft',
          aiProvider: provider,
          aiModel: model,
        },
      },
    );
    await ProjectModel.updateOne({ _id: prd.project, status: 'draft' }, { $set: { status: 'planning' } });
    await ProjectModel.updateOne({ _id: prd.project }, { $currentDate: { updatedAt: true } });
    logger.info({ prdId: String(prdId), version, provider, model }, 'PRD generated');
  } catch (err) {
    const message = err instanceof LLMError ? err.message : 'PRD generation failed unexpectedly';
    if (!(err instanceof LLMError)) logger.error({ err, prdId: String(prdId) }, 'PRD generation crashed');
    else logger.warn({ code: err.code, prdId: String(prdId) }, err.message);
    // Previous content (if any) is kept so a failed regeneration never loses work.
    await PrdModel.updateOne({ _id: prdId, generationStatus: 'generating' }, { $set: { generationStatus: 'failed', generationError: message } });
  }
}

export async function updatePrd(
  orgId: Types.ObjectId,
  projectId: string,
  userId: string,
  input: { content: PrdContent; baseVersion: number; changeSummary: string },
) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOne({ project: projectId, organization: orgId });
  if (!prd || !prd.content) throw AppError.notFound('PRD');
  if (prd.approvalStatus === 'approved') throw AppError.conflict('Approved PRDs are read-only. Reopen it to make changes.');
  if (prd.generationStatus === 'generating') throw AppError.conflict('Wait for the current generation to finish before editing');
  if (prd.currentVersion !== input.baseVersion) {
    throw AppError.conflict(`The PRD was changed by someone else (now version ${prd.currentVersion}). Reload to see the latest version.`);
  }
  const version = prd.currentVersion + 1;
  const updated = await PrdModel.findOneAndUpdate(
    { _id: prd._id, currentVersion: input.baseVersion, approvalStatus: 'draft' },
    { $set: { content: input.content, currentVersion: version } },
    { returnDocument: 'after' },
  );
  if (!updated) throw AppError.conflict('The PRD changed while saving. Reload and try again.');
  await PrdVersionModel.create({
    organization: orgId,
    project: prd.project,
    prd: prd._id,
    version,
    source: 'edited',
    content: input.content,
    changeSummary: input.changeSummary || 'Edited',
    createdBy: userId,
  });
  await ProjectModel.updateOne({ _id: prd.project }, { $currentDate: { updatedAt: true } });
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
    .lean();
  return versions.map((v) => ({
    version: v.version,
    source: v.source,
    changeSummary: v.changeSummary,
    createdAt: v.createdAt,
    createdBy: v.createdBy ? { id: String((v.createdBy as unknown as { _id: unknown })._id), name: (v.createdBy as unknown as { name: string }).name } : null,
    aiProvider: v.aiProvider,
    aiModel: v.aiModel,
  }));
}

export async function getVersion(orgId: Types.ObjectId, projectId: string, version: number) {
  await assertProjectInOrg(orgId, projectId);
  const v = await PrdVersionModel.findOne({ project: projectId, organization: orgId, version }).lean();
  if (!v) throw AppError.notFound('PRD version');
  return { version: v.version, source: v.source, changeSummary: v.changeSummary, createdAt: v.createdAt, content: v.content as PrdContent };
}

export async function getRequirements(orgId: Types.ObjectId, projectId: string) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOne({ project: projectId, organization: orgId });
  const content = prd?.content as PrdContent | null | undefined;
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

/** On boot, fail any generation orphaned by a restart so users can retry. */
export async function recoverStaleGenerations() {
  const cutoff = new Date(Date.now() - staleAfterMs());
  const res = await PrdModel.updateMany(
    { generationStatus: 'generating', generationStartedAt: { $lt: cutoff } },
    { $set: { generationStatus: 'failed', generationError: 'Generation was interrupted. Please try again.' } },
  );
  if (res.modifiedCount) logger.warn({ count: res.modifiedCount }, 'Marked interrupted PRD generations as failed');
}
