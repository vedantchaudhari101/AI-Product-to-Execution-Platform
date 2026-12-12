import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Types } from 'mongoose';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';
import { RefreshTokenModel } from './refreshToken.model';

const ISSUER = 'ai-product-platform';

export function signAccessToken(userId: string): string {
  return jwt.sign({ typ: 'access' }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    issuer: ISSUER,
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): { userId: string } {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: ISSUER, algorithms: ['HS256'] }) as jwt.JwtPayload;
    if (payload.typ !== 'access' || !payload.sub) throw new Error('wrong token type');
    return { userId: payload.sub };
  } catch {
    throw AppError.unauthorized('Invalid or expired access token');
  }
}

/** HMAC with a server secret, so a leaked database alone cannot be used to forge lookups. */
export function hashRefreshToken(raw: string): string {
  return crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(raw).digest('hex');
}

type Meta = { userAgent?: string; ip?: string };

export async function issueRefreshToken(userId: Types.ObjectId | string, meta: Meta, family?: string) {
  const raw = crypto.randomBytes(48).toString('base64url');
  const tokenHash = hashRefreshToken(raw);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await RefreshTokenModel.create({
    user: userId,
    tokenHash,
    family: family ?? crypto.randomUUID(),
    expiresAt,
    userAgent: meta.userAgent?.slice(0, 300),
    ip: meta.ip,
  });
  return { raw, tokenHash, expiresAt };
}

/**
 * Rotates a refresh token: the presented token is atomically revoked and a new one in the same
 * family is issued. Presenting an already-revoked token is treated as theft and revokes the family.
 */
export async function rotateRefreshToken(raw: string, meta: Meta) {
  const tokenHash = hashRefreshToken(raw);
  const now = new Date();
  const current = await RefreshTokenModel.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
    { returnDocument: 'before' },
  );
  if (!current) {
    const existing = await RefreshTokenModel.findOne({ tokenHash });
    if (existing?.revokedAt) {
      await RefreshTokenModel.updateMany({ family: existing.family, revokedAt: null }, { $set: { revokedAt: now } });
    }
    throw AppError.unauthorized('Session expired. Please sign in again.');
  }
  const next = await issueRefreshToken(current.user, meta, current.family);
  await RefreshTokenModel.updateOne({ _id: current._id }, { $set: { replacedByHash: next.tokenHash } });
  return { userId: String(current.user), ...next };
}

export async function revokeRefreshToken(raw: string): Promise<void> {
  await RefreshTokenModel.updateOne({ tokenHash: hashRefreshToken(raw), revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function revokeAllForUser(userId: string): Promise<void> {
  await RefreshTokenModel.updateMany({ user: userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}
