import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { ok } from '../../utils/response';
import { AppError } from '../../utils/AppError';
import { UserModel, toPublicUser } from './user.model';
import { passwordSchema } from '../auth/auth.validators';
import { changePassword } from '../auth/auth.service';
import { revokeAllForUser } from '../auth/token.service';
import { clearRefreshCookie } from '../auth/cookies';

const router = Router();
router.use(requireAuth);

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    avatarUrl: z.union([z.url().max(1000), z.literal(''), z.null()]).optional(),
  })
  .strict();

const changePasswordSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: passwordSchema,
});

router.get('/me', async (req: Request, res: Response) => {
  const user = await UserModel.findById(req.user!.id);
  if (!user) throw AppError.notFound('User');
  ok(res, toPublicUser(user));
});

router.patch('/me', validate({ body: updateProfileSchema }), async (req: Request, res: Response) => {
  const { name, avatarUrl } = req.body as z.infer<typeof updateProfileSchema>;
  const update: Record<string, unknown> = {};
  if (name !== undefined) update.name = name;
  if (avatarUrl !== undefined) update.avatarUrl = avatarUrl || null;
  const user = await UserModel.findByIdAndUpdate(req.user!.id, { $set: update }, { returnDocument: 'after', runValidators: true });
  if (!user) throw AppError.notFound('User');
  ok(res, toPublicUser(user));
});

/** Changing the password signs out every session, including this one's refresh token. */
router.post('/me/password', validate({ body: changePasswordSchema }), async (req: Request, res: Response) => {
  await changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword);
  await revokeAllForUser(req.user!.id);
  clearRefreshCookie(res);
  ok(res, { passwordChanged: true });
});

export default router;
