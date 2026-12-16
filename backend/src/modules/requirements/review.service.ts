import { Types } from 'mongoose';
import { AppError } from '../../utils/AppError';
import { assertProjectInOrg } from '../projects/project.service';
import { PrdModel } from './prd.model';
import { assertEditable, currentContent, hasAnswer } from './prd.shared';
import { startRefinement } from './refinement.service';
import { toPrdDto } from './prd.service';
import type { AnswerInput, AssumptionReviewInput } from './requirements.validators';

async function loadPrd(orgId: Types.ObjectId, projectId: string) {
  await assertProjectInOrg(orgId, projectId);
  const prd = await PrdModel.findOne({ project: projectId, organization: orgId });
  const content = currentContent(prd);
  if (!prd || !content) throw AppError.badRequest('Generate a PRD first');
  return { prd, content };
}

/**
 * Records the user's decision on one AI assumption. "pending" clears a decision. Decisions are
 * kept by assumption id across versions; nothing is treated as confirmed until the user says so.
 */
export async function reviewAssumption(orgId: Types.ObjectId, projectId: string, assumptionId: string, userId: string, input: AssumptionReviewInput) {
  const { prd, content } = await loadPrd(orgId, projectId);
  const assumption = content.assumptions.find((a) => a.id === assumptionId);
  if (!assumption) throw AppError.notFound(`Assumption ${assumptionId}`);
  const review = {
    assumptionId,
    statement: assumption.statement,
    status: input.status,
    note: input.note ?? prd.assumptionReviews.find((r) => r.assumptionId === assumptionId)?.note ?? '',
    updatedBy: new Types.ObjectId(userId),
    updatedAt: new Date(),
  };
  // Pull-then-push keeps one review per assumption.
  await PrdModel.updateOne({ _id: prd._id }, { $pull: { assumptionReviews: { assumptionId } } });
  await PrdModel.updateOne({ _id: prd._id }, { $push: { assumptionReviews: review } });
  return toPrdDto(await PrdModel.findById(prd._id), projectId);
}

/**
 * Saves answers (drafts or final) for any number of questions. Choice answers must use the
 * question's own options; empty answers clear a saved answer.
 */
export async function saveAnswers(orgId: Types.ObjectId, projectId: string, userId: string, answers: AnswerInput[]) {
  const { prd, content } = await loadPrd(orgId, projectId);
  const questions = new Map(content.clarificationQuestions.map((q) => [q.id, q]));
  const now = new Date();
  const next = new Map(prd.questionAnswers.map((a) => [a.questionId, a.toObject ? a.toObject() : a]));
  for (const a of answers) {
    const q = questions.get(a.questionId);
    if (!q) throw AppError.badRequest(`Unknown question ${a.questionId}`);
    const selected = [...new Set(a.selectedOptions ?? [])];
    if (q.type === 'free_text' && selected.length) throw AppError.badRequest(`${q.id} is a free-text question`);
    if (q.type !== 'free_text') {
      const invalid = selected.filter((o) => !q.options.includes(o));
      if (invalid.length) throw AppError.badRequest(`${q.id}: "${invalid[0]}" is not one of the options`);
      if (q.type === 'single_choice' && selected.length > 1) throw AppError.badRequest(`${q.id} accepts one option`);
    }
    const value = { answer: (a.answer ?? '').trim(), selectedOptions: selected };
    if (!hasAnswer(value)) {
      next.delete(q.id);
      continue;
    }
    next.set(q.id, {
      questionId: q.id,
      question: q.question,
      ...value,
      status: 'answered',
      incorporatedInVersion: null,
      updatedBy: new Types.ObjectId(userId),
      updatedAt: now,
    } as never);
  }
  await PrdModel.updateOne({ _id: prd._id }, { $set: { questionAnswers: [...next.values()] } });
  return toPrdDto(await PrdModel.findById(prd._id), projectId);
}

/**
 * Saves any final answers, checks that every required question is answered, and asks the AI for a
 * proposed PRD that incorporates the answers and assumption decisions. The user reviews it before
 * anything is saved as a version.
 */
export async function submitAnswers(orgId: Types.ObjectId, projectId: string, userId: string, answers: AnswerInput[]) {
  if (answers.length) await saveAnswers(orgId, projectId, userId, answers);
  const { prd, content } = await loadPrd(orgId, projectId);
  assertEditable(prd);
  const withAnswer = new Set(prd.questionAnswers.filter(hasAnswer).map((a) => a.questionId));
  const answered = new Set(prd.questionAnswers.filter((a) => hasAnswer(a) && a.status === 'answered').map((a) => a.questionId));
  const missing = content.clarificationQuestions.filter((q) => q.required && !withAnswer.has(q.id));
  if (missing.length) {
    throw new AppError(400, 'INCOMPLETE_ANSWERS', `Answer the required questions first: ${missing.map((q) => q.id).join(', ')}`, { missing: missing.map((q) => q.id) });
  }
  const decided = prd.assumptionReviews.filter((r) => r.status !== 'pending' && content.assumptions.some((a) => a.id === r.assumptionId)).length;
  if (!answered.size && !decided) throw AppError.badRequest('Answer at least one question or review an assumption before updating the PRD');
  const parts = [];
  if (answered.size) parts.push(`${answered.size} answer${answered.size === 1 ? '' : 's'}`);
  if (decided) parts.push(`${decided} assumption decision${decided === 1 ? '' : 's'}`);
  return startRefinement(orgId, projectId, userId, {
    kind: 'clarifications',
    prompt: `Update the PRD with ${parts.join(' and ')}.`,
  });
}
