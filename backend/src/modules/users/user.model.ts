import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Optional: Google-only accounts have no password. select:false keeps it out of every query by default.
    passwordHash: { type: String, select: false },
    googleId: { type: String, unique: true, sparse: true },
    avatarUrl: { type: String },
    authProviders: { type: [String], enum: ['password', 'google'], default: [] },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

export type User = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<User>;
export const UserModel = model('User', userSchema);

/** Public shape returned by the API. Never includes password hash or Google ID. */
export function toPublicUser(u: UserDoc | (User & { _id: unknown })) {
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    avatarUrl: u.avatarUrl ?? null,
    authProviders: u.authProviders ?? [],
    createdAt: u.createdAt,
  };
}
