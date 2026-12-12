import { z } from 'zod';
import { PROJECT_STATUSES } from './project.model';

const deadline = z
  .union([z.iso.date(), z.iso.datetime({ offset: true }), z.null()])
  .transform((v) => (v ? new Date(v) : null));

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(150),
  description: z.string().trim().max(2000).optional().default(''),
  targetDeadline: deadline.optional(),
  teamSize: z.number().int().min(1).max(1000).nullable().optional(),
});

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().max(2000).optional(),
    targetDeadline: deadline.optional(),
    teamSize: z.number().int().min(1).max(1000).nullable().optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
  })
  .strict();

export const PRD_FILTERS = ['not_started', 'generating', 'failed', 'awaiting_approval', 'approved'] as const;

export const listProjectsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  prdStatus: z.enum(PRD_FILTERS).optional(),
  includeArchived: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  sort: z.enum(['updatedAt', 'createdAt', 'name', 'targetDeadline']).optional().default('updatedAt'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
