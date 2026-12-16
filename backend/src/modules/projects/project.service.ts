import { Types, type PipelineStage } from 'mongoose';
import { AppError } from '../../utils/AppError';
import { ProjectModel, type ProjectStatus } from './project.model';
import { ProductBriefModel } from '../requirements/productBrief.model';
import { PrdModel, PrdRefinementModel, PrdVersionModel } from '../requirements/prd.model';
import { deleteProjectDocuments } from '../documents/document.service';
import type { ListProjectsQuery } from './project.validators';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Joins owner, brief and PRD status so lists and dashboard need one round trip. */
const enrichStages: PipelineStage[] = [
  { $lookup: { from: 'prds', localField: '_id', foreignField: 'project', as: 'prd', pipeline: [{ $project: { content: 0, sources: 0 } }] } },
  { $lookup: { from: 'productbriefs', localField: '_id', foreignField: 'project', as: 'brief', pipeline: [{ $project: { status: 1, submittedAt: 1 } }] } },
  { $lookup: { from: 'users', localField: 'owner', foreignField: '_id', as: 'ownerDoc', pipeline: [{ $project: { name: 1, email: 1 } }] } },
  { $addFields: { prd: { $first: '$prd' }, brief: { $first: '$brief' }, ownerDoc: { $first: '$ownerDoc' } } },
  {
    $addFields: {
      prdGenerationStatus: { $ifNull: ['$prd.generationStatus', 'not_started'] },
      prdApprovalStatus: { $ifNull: ['$prd.approvalStatus', 'draft'] },
    },
  },
];

type EnrichedProject = {
  _id: Types.ObjectId;
  organization: Types.ObjectId;
  name: string;
  description: string;
  status: ProjectStatus;
  targetDeadline: Date | null;
  teamSize: number | null;
  createdAt: Date;
  updatedAt: Date;
  ownerDoc?: { _id: Types.ObjectId; name: string; email: string };
  brief?: { status: string; submittedAt: Date | null };
  prd?: {
    currentVersion: number;
    generationError: string | null;
    approvedAt: Date | null;
    lastGeneratedAt: Date | null;
    contentIndex?: { assumptionIds: string[]; questionIds: string[]; requiredQuestionIds: string[]; functionalRequirements: number; userStories: number } | null;
    assumptionReviews?: { assumptionId: string; status: string }[];
    questionAnswers?: { questionId: string; answer?: string; selectedOptions?: string[] }[];
  };
  prdGenerationStatus: string;
  prdApprovalStatus: string;
};

/** Review progress for project cards: assumptions decided and questions answered in the current PRD. */
function reviewProgress(prd: EnrichedProject['prd']) {
  const idx = prd?.contentIndex;
  if (!idx) return null;
  const status = new Map((prd.assumptionReviews ?? []).map((r) => [r.assumptionId, r.status]));
  const answered = new Set(
    (prd.questionAnswers ?? []).filter((a) => (a.answer && a.answer.trim()) || (a.selectedOptions && a.selectedOptions.length)).map((a) => a.questionId),
  );
  return {
    functionalRequirements: idx.functionalRequirements,
    userStories: idx.userStories,
    assumptions: idx.assumptionIds.length,
    assumptionsConfirmed: idx.assumptionIds.filter((id) => status.get(id) === 'confirmed').length,
    assumptionsRejected: idx.assumptionIds.filter((id) => status.get(id) === 'rejected').length,
    questions: idx.questionIds.length,
    questionsAnswered: idx.questionIds.filter((id) => answered.has(id)).length,
    requiredQuestions: idx.requiredQuestionIds.length,
    requiredQuestionsAnswered: idx.requiredQuestionIds.filter((id) => answered.has(id)).length,
  };
}

export function toProjectDto(p: EnrichedProject) {
  return {
    id: String(p._id),
    organizationId: String(p.organization),
    name: p.name,
    description: p.description,
    status: p.status,
    targetDeadline: p.targetDeadline,
    teamSize: p.teamSize,
    owner: p.ownerDoc ? { id: String(p.ownerDoc._id), name: p.ownerDoc.name, email: p.ownerDoc.email } : null,
    briefStatus: p.brief?.status ?? 'missing',
    prd: {
      generationStatus: p.prdGenerationStatus,
      approvalStatus: p.prdApprovalStatus,
      currentVersion: p.prd?.currentVersion ?? 0,
      generationError: p.prd?.generationError ?? null,
      lastGeneratedAt: p.prd?.lastGeneratedAt ?? null,
      approvedAt: p.prd?.approvedAt ?? null,
      review: reviewProgress(p.prd),
    },
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}
export type ProjectDto = ReturnType<typeof toProjectDto>;

function prdFilter(f: ListProjectsQuery['prdStatus']): Record<string, unknown> {
  switch (f) {
    case 'awaiting_approval':
      return { prdGenerationStatus: 'completed', prdApprovalStatus: 'draft' };
    case 'approved':
      return { prdApprovalStatus: 'approved' };
    case undefined:
      return {};
    default:
      return { prdGenerationStatus: f };
  }
}

export async function listProjects(orgId: Types.ObjectId, q: ListProjectsQuery) {
  const match: Record<string, unknown> = { organization: orgId };
  if (q.status) match.status = q.status;
  else if (!q.includeArchived) match.status = { $ne: 'archived' };
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    match.$or = [{ name: rx }, { description: rx }];
  }
  const sortDir = q.sort === 'name' || q.sort === 'targetDeadline' ? 1 : -1;
  const [result] = await ProjectModel.aggregate<{ items: EnrichedProject[]; total: { n: number }[] }>([
    { $match: match },
    ...enrichStages,
    { $match: prdFilter(q.prdStatus) },
    { $sort: { [q.sort]: sortDir, _id: -1 } },
    { $facet: { items: [{ $skip: (q.page - 1) * q.limit }, { $limit: q.limit }], total: [{ $count: 'n' }] } },
  ]);
  return { items: result.items.map(toProjectDto), total: result.total[0]?.n ?? 0, page: q.page, limit: q.limit };
}

export async function getProject(orgId: Types.ObjectId, projectId: string) {
  const [p] = await ProjectModel.aggregate<EnrichedProject>([
    { $match: { _id: new Types.ObjectId(projectId), organization: orgId } },
    ...enrichStages,
  ]);
  if (!p) throw AppError.notFound('Project');
  return toProjectDto(p);
}

/** Tenant-scoped existence check used by the requirements module. */
export async function assertProjectInOrg(orgId: Types.ObjectId, projectId: string) {
  const project = await ProjectModel.findOne({ _id: projectId, organization: orgId });
  if (!project) throw AppError.notFound('Project');
  return project;
}

export async function createProject(
  orgId: Types.ObjectId,
  userId: string,
  input: { name: string; description?: string; targetDeadline?: Date | null; teamSize?: number | null },
) {
  const project = await ProjectModel.create({ ...input, organization: orgId, owner: userId, status: 'draft' });
  await ProductBriefModel.create({ organization: orgId, project: project._id, updatedBy: userId });
  return getProject(orgId, String(project._id));
}

export async function updateProject(orgId: Types.ObjectId, projectId: string, input: Record<string, unknown>) {
  const updated = await ProjectModel.findOneAndUpdate({ _id: projectId, organization: orgId }, { $set: input }, { returnDocument: 'after', runValidators: true });
  if (!updated) throw AppError.notFound('Project');
  return getProject(orgId, projectId);
}

export async function deleteProject(orgId: Types.ObjectId, projectId: string) {
  const project = await ProjectModel.findOneAndDelete({ _id: projectId, organization: orgId });
  if (!project) throw AppError.notFound('Project');
  await Promise.all([
    ProductBriefModel.deleteMany({ project: project._id, organization: orgId }),
    PrdModel.deleteMany({ project: project._id, organization: orgId }),
    PrdVersionModel.deleteMany({ project: project._id, organization: orgId }),
    PrdRefinementModel.deleteMany({ project: project._id, organization: orgId }),
    deleteProjectDocuments(orgId, project._id),
  ]);
}

export async function getDashboardStats(orgId: Types.ObjectId) {
  const [stats] = await ProjectModel.aggregate<{
    total: number;
    active: number;
    completed: number;
    archived: number;
    awaitingApproval: number;
    approved: number;
    generating: number;
    failed: number;
  }>([
    { $match: { organization: orgId } },
    ...enrichStages,
    {
      $group: {
        _id: null,
        total: { $sum: { $cond: [{ $ne: ['$status', 'archived'] }, 1, 0] } },
        active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        archived: { $sum: { $cond: [{ $eq: ['$status', 'archived'] }, 1, 0] } },
        awaitingApproval: {
          $sum: { $cond: [{ $and: [{ $eq: ['$prdGenerationStatus', 'completed'] }, { $eq: ['$prdApprovalStatus', 'draft'] }, { $ne: ['$status', 'archived'] }] }, 1, 0] },
        },
        approved: { $sum: { $cond: [{ $eq: ['$prdApprovalStatus', 'approved'] }, 1, 0] } },
        generating: { $sum: { $cond: [{ $eq: ['$prdGenerationStatus', 'generating'] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ['$prdGenerationStatus', 'failed'] }, 1, 0] } },
      },
    },
    { $project: { _id: 0 } },
  ]);
  const recent = await listProjects(orgId, { sort: 'updatedAt', page: 1, limit: 5, includeArchived: false });
  return {
    totals: stats ?? { total: 0, active: 0, completed: 0, archived: 0, awaitingApproval: 0, approved: 0, generating: 0, failed: 0 },
    recentProjects: recent.items,
  };
}
