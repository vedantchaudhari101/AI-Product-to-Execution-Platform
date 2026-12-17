import { z } from 'zod';
import { PrdContentSchema } from '../ai/prd.schema';
import { objectIdSchema } from '../../utils/objectId';
import { ASSUMPTION_STATUSES } from './prd.model';

const listField = z.array(z.string().trim().min(1).max(500)).max(50);
const deadline = z.union([z.iso.date(), z.iso.datetime({ offset: true }), z.null()]).transform((v) => (v ? new Date(v) : null));

/** Saving a draft: every field optional. */
export const saveBriefSchema = z
  .object({
    projectName: z.string().trim().min(2).max(150).optional(),
    productDescription: z.string().max(20000).optional(),
    problemStatement: z.string().max(5000).optional(),
    targetAudience: z.string().max(3000).optional(),
    objectives: listField.optional(),
    expectedFeatures: listField.optional(),
    constraints: z.string().max(5000).optional(),
    targetDeadline: deadline.optional(),
    teamSize: z.number().int().min(1).max(1000).nullable().optional(),
  })
  .strict();
export type SaveBriefInput = z.infer<typeof saveBriefSchema>;

export const updatePrdSchema = z.object({
  content: PrdContentSchema,
  baseVersion: z.number().int().min(1),
  changeSummary: z.string().trim().max(500).optional().default(''),
});

export const generatePrdSchema = z
  .object({ instructions: z.string().trim().max(4000).optional() })
  .strict()
  .optional()
  .default({});

export const versionParamSchema = z.object({ id: objectIdSchema, version: z.coerce.number().int().min(1) });
export const compareQuerySchema = z.object({ from: z.coerce.number().int().min(1), to: z.coerce.number().int().min(1) });

export const refineSchema = z.object({
  prompt: z.string().trim().min(3, 'Describe the change you want').max(4000),
});
export const refinementParamSchema = z.object({ id: objectIdSchema, refinementId: objectIdSchema });
export const rejectSchema = z.object({ reason: z.string().trim().max(1000).optional().default('') });

export const assumptionParamSchema = z.object({ id: objectIdSchema, assumptionId: z.string().regex(/^A-\d{1,4}$/) });
export const assumptionReviewSchema = z.object({
  status: z.enum(ASSUMPTION_STATUSES),
  note: z.string().trim().max(2000).optional(),
});
export type AssumptionReviewInput = z.infer<typeof assumptionReviewSchema>;

const answerSchema = z.object({
  questionId: z.string().regex(/^Q-\d{1,4}$/),
  answer: z.string().max(5000).optional(),
  selectedOptions: z.array(z.string().max(300)).max(10).optional(),
});
export type AnswerInput = z.infer<typeof answerSchema>;
export const saveAnswersSchema = z.object({ answers: z.array(answerSchema).max(40) });
export const submitAnswersSchema = z.object({ answers: z.array(answerSchema).max(40).optional().default([]) });
