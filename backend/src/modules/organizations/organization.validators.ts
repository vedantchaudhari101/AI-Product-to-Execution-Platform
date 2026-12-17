import { z } from 'zod';
import { ROLES } from '../../config/roles';
import { emailSchema } from '../auth/auth.validators';
import { objectIdSchema } from '../../utils/objectId';

export const createOrgSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  description: z.string().trim().max(1000).optional().default(''),
});

export const updateOrgSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
  })
  .strict();

export const addMemberSchema = z.object({ email: emailSchema, role: z.enum(ROLES) });
export const updateMemberSchema = z.object({ role: z.enum(ROLES) });
export const joinSchema = z.object({ code: z.string().trim().min(6).max(64) });
export const memberParamsSchema = z.object({ id: objectIdSchema, userId: objectIdSchema });
