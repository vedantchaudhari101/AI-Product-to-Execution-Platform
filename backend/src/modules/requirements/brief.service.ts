import type { Types } from 'mongoose';
import { AppError } from '../../utils/AppError';
import { ProjectModel } from '../projects/project.model';
import { assertProjectInOrg } from '../projects/project.service';
import { ProductBriefModel } from './productBrief.model';
import type { SaveBriefInput } from './requirements.validators';
import { countUsableDocuments } from '../documents/document.service';

export const MIN_DESCRIPTION_LENGTH = 30;

function toBriefDto(
  brief: InstanceType<typeof ProductBriefModel>,
  project: { name: string; description: string; targetDeadline?: Date | null; teamSize?: number | null },
) {
  return {
    projectName: project.name,
    projectDescription: project.description,
    targetDeadline: project.targetDeadline ?? null,
    teamSize: project.teamSize ?? null,
    productDescription: brief.productDescription,
    problemStatement: brief.problemStatement,
    targetAudience: brief.targetAudience,
    objectives: brief.objectives,
    expectedFeatures: brief.expectedFeatures,
    constraints: brief.constraints,
    status: brief.status,
    submittedAt: brief.submittedAt,
    updatedAt: brief.updatedAt,
  };
}
export type BriefDto = ReturnType<typeof toBriefDto>;

async function loadOrCreate(orgId: Types.ObjectId, projectId: string, userId?: string) {
  const project = await assertProjectInOrg(orgId, projectId);
  let brief = await ProductBriefModel.findOne({ project: project._id, organization: orgId });
  if (!brief) brief = await ProductBriefModel.create({ project: project._id, organization: orgId, updatedBy: userId });
  return { project, brief };
}

export async function getBrief(orgId: Types.ObjectId, projectId: string) {
  const { project, brief } = await loadOrCreate(orgId, projectId);
  return toBriefDto(brief, project);
}

export async function saveBrief(orgId: Types.ObjectId, projectId: string, userId: string, input: SaveBriefInput) {
  const { project, brief } = await loadOrCreate(orgId, projectId, userId);
  const { projectName, targetDeadline, teamSize, ...briefFields } = input;
  const projectUpdate: Record<string, unknown> = {};
  if (projectName !== undefined) projectUpdate.name = projectName;
  if (targetDeadline !== undefined) projectUpdate.targetDeadline = targetDeadline;
  if (teamSize !== undefined) projectUpdate.teamSize = teamSize;
  if (Object.keys(projectUpdate).length) {
    await ProjectModel.updateOne({ _id: project._id, organization: orgId }, { $set: projectUpdate }, { runValidators: true });
    Object.assign(project, projectUpdate);
  }
  brief.set({ ...briefFields, updatedBy: userId });
  await brief.save();
  return toBriefDto(brief, project);
}

/**
 * Marks the brief submitted after checking there is enough to generate from: a written description,
 * at least one readable uploaded document, or both.
 */
export async function submitBrief(orgId: Types.ObjectId, projectId: string, userId: string) {
  const { project, brief } = await loadOrCreate(orgId, projectId, userId);
  if (brief.productDescription.trim().length < MIN_DESCRIPTION_LENGTH && !(await countUsableDocuments(orgId, project._id))) {
    throw AppError.badRequest(`Describe the product in at least ${MIN_DESCRIPTION_LENGTH} characters, or upload a readable requirements document, before submitting`);
  }
  brief.status = 'submitted';
  brief.submittedAt = new Date();
  brief.updatedBy = userId as unknown as Types.ObjectId;
  await brief.save();
  if (project.status === 'draft') await ProjectModel.updateOne({ _id: project._id }, { $set: { status: 'planning' } });
  return { project, brief };
}
