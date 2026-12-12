import bcrypt from 'bcryptjs';
import { AppError } from '../../utils/AppError';
import { UserModel, type UserDoc } from '../users/user.model';
import { getGoogleVerifier } from './google.service';
import { issueRefreshToken, rotateRefreshToken, signAccessToken } from './token.service';

const BCRYPT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;
// Compared against when the email is unknown, so login timing does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', BCRYPT_ROUNDS);

type Meta = { userAgent?: string; ip?: string };

async function createSession(user: UserDoc, meta: Meta) {
  user.lastLoginAt = new Date();
  await user.save();
  const refresh = await issueRefreshToken(user._id, meta);
  return { user, accessToken: signAccessToken(String(user._id)), refresh };
}

export async function register(input: { name: string; email: string; password: string }, meta: Meta) {
  const exists = await UserModel.exists({ email: input.email });
  if (exists) throw AppError.conflict('An account with this email already exists');
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await UserModel.create({ name: input.name, email: input.email, passwordHash, authProviders: ['password'] });
  return createSession(user, meta);
}

export async function login(input: { email: string; password: string }, meta: Meta) {
  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !ok) throw AppError.unauthorized('Invalid email or password');
  return createSession(user, meta);
}

export async function loginWithGoogle(credential: string, meta: Meta) {
  const profile = await getGoogleVerifier().verify(credential);
  let user = await UserModel.findOne({ googleId: profile.googleId });
  if (!user) {
    // Link to an existing account with the same (Google-verified) email, or create a new one.
    user = await UserModel.findOne({ email: profile.email });
    if (user) {
      user.googleId = profile.googleId;
      if (!user.authProviders.includes('google')) user.authProviders.push('google');
      if (!user.avatarUrl && profile.avatarUrl) user.avatarUrl = profile.avatarUrl;
    } else {
      user = new UserModel({
        name: profile.name,
        email: profile.email,
        googleId: profile.googleId,
        avatarUrl: profile.avatarUrl,
        authProviders: ['google'],
      });
    }
  }
  return createSession(user, meta);
}

export async function refresh(rawToken: string | undefined, meta: Meta) {
  if (!rawToken) throw AppError.unauthorized('No session');
  const rotated = await rotateRefreshToken(rawToken, meta);
  const user = await UserModel.findById(rotated.userId);
  if (!user) throw AppError.unauthorized('Session expired. Please sign in again.');
  return { user, accessToken: signAccessToken(String(user._id)), refresh: rotated };
}

export async function changePassword(userId: string, currentPassword: string | undefined, newPassword: string) {
  const user = await UserModel.findById(userId).select('+passwordHash');
  if (!user) throw AppError.notFound('User');
  if (user.passwordHash) {
    if (!currentPassword || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw AppError.badRequest('Current password is incorrect');
    }
  }
  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  if (!user.authProviders.includes('password')) user.authProviders.push('password');
  await user.save();
}
