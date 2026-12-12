import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../utils/AppError';
import { verifyAccessToken } from '../modules/auth/token.service';
import { UserModel } from '../modules/users/user.model';

/** Verifies the Bearer access token and that the user still exists. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.get('authorization');
  if (!header?.startsWith('Bearer ')) throw AppError.unauthorized();
  const { userId } = verifyAccessToken(header.slice(7).trim());
  if (!Types.ObjectId.isValid(userId) || !(await UserModel.exists({ _id: userId }))) {
    throw AppError.unauthorized('User no longer exists');
  }
  req.user = { id: userId, _id: new Types.ObjectId(userId) };
  next();
}
