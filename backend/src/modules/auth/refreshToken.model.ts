import { Schema, model, Types } from 'mongoose';

/**
 * One document per issued refresh token. Only an HMAC hash of the token is stored.
 * `family` groups a chain of rotated tokens; reuse of a revoked token revokes the whole family.
 */
const refreshTokenSchema = new Schema(
  {
    user: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByHash: { type: String, default: null },
    userAgent: { type: String },
    ip: { type: String },
  },
  { timestamps: true },
);
// MongoDB TTL index removes expired tokens automatically.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshTokenModel = model('RefreshToken', refreshTokenSchema);
