import { Types } from 'mongoose';
import { z } from 'zod';

export const objectIdSchema = z.string().refine((v) => Types.ObjectId.isValid(v) && /^[a-f\d]{24}$/i.test(v), {
  message: 'Invalid id',
});

export const idParamSchema = z.object({ id: objectIdSchema });
