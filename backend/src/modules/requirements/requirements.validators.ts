import { z } from 'zod';
import { PrdContentSchema } from '../ai/prd.schema';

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

export const versionParamSchema = z.object({ id: z.string(), version: z.coerce.number().int().min(1) });
