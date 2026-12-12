import { api, as, registerUser, resetDb, setupDb, teardownDb } from './helpers';
import { setGoogleVerifier } from '../src/modules/auth/google.service';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { UserModel } from '../src/modules/users/user.model';

beforeAll(setupDb);
afterEach(resetDb);
afterAll(teardownDb);

const cookieValue = (setCookie: string[] | string | undefined) => {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const c = list.find((s) => s.startsWith('refresh_token='));
  return c?.split(';')[0];
};

describe('registration', () => {
  it('creates a user, hashes the password and sets an HTTP-only refresh cookie', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'Ada', email: 'Ada@Example.com', password: 'Password123' });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({ name: 'Ada', email: 'ada@example.com' });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(typeof res.body.data.accessToken).toBe('string');
    const raw = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('refresh_token='))!;
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/Path=\/api\/auth/);

    const stored = await UserModel.findOne({ email: 'ada@example.com' }).select('+passwordHash');
    expect(stored!.passwordHash).toBeDefined();
    expect(stored!.passwordHash).not.toBe('Password123');
    expect(stored!.passwordHash!.startsWith('$2')).toBe(true);
    // Only the hash of the refresh token is stored.
    const token = cookieValue(res.headers['set-cookie'] as unknown as string[])!.split('=')[1];
    const record = await RefreshTokenModel.findOne({ user: stored!._id });
    expect(record!.tokenHash).not.toBe(token);
  });

  it('rejects a duplicate email', async () => {
    await api().post('/api/auth/register').send({ name: 'Al', email: 'dup@example.com', password: 'Password123' });
    const res = await api().post('/api/auth/register').send({ name: 'Ann', email: 'DUP@example.com', password: 'Password123' });
    expect(res.status).toBe(409);
  });

  it('validates input', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'A', email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });
});

describe('login', () => {
  it('logs in with correct credentials', async () => {
    const { email } = await registerUser();
    const res = await api().post('/api/auth/login').send({ email, password: 'Password123' });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(cookieValue(res.headers['set-cookie'] as unknown as string[])).toBeTruthy();
  });

  it('rejects a wrong password and an unknown email with the same message', async () => {
    const { email } = await registerUser();
    const wrong = await api().post('/api/auth/login').send({ email, password: 'Wrong12345' });
    const unknown = await api().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'Password123' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });
});

describe('JWT-protected routes', () => {
  it('requires a bearer token', async () => {
    expect((await api().get('/api/auth/me')).status).toBe(401);
    expect((await api().get('/api/auth/me').set('Authorization', 'Bearer garbage')).status).toBe(401);
  });

  it('returns the current user with a valid token', async () => {
    const { token, user } = await registerUser('Grace');
    const res = await as(token).get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ id: user.id, name: 'Grace' });
    expect(res.body.data.organizations).toEqual([]);
  });

  it('rejects a token for a deleted user', async () => {
    const { token, user } = await registerUser();
    await UserModel.deleteOne({ _id: user.id });
    expect((await as(token).get('/api/auth/me')).status).toBe(401);
  });
});

describe('refresh token rotation', () => {
  it('rotates the refresh token and detects reuse of an old one', async () => {
    const { cookie } = await registerUser();
    const first = cookieValue(cookie as unknown as string[])!;

    const r1 = await api().post('/api/auth/refresh').set('Cookie', first);
    expect(r1.status).toBe(200);
    expect(r1.body.data.accessToken).toBeTruthy();
    const second = cookieValue(r1.headers['set-cookie'] as unknown as string[])!;
    expect(second).not.toBe(first);

    // Replaying the first (now revoked) token is treated as theft: the whole family is revoked.
    const replay = await api().post('/api/auth/refresh').set('Cookie', first);
    expect(replay.status).toBe(401);
    const afterTheft = await api().post('/api/auth/refresh').set('Cookie', second);
    expect(afterTheft.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const { cookie } = await registerUser();
    const c = cookieValue(cookie as unknown as string[])!;
    expect((await api().post('/api/auth/logout').set('Cookie', c)).status).toBe(200);
    expect((await api().post('/api/auth/refresh').set('Cookie', c)).status).toBe(401);
  });

  it('refresh without a cookie is unauthorized', async () => {
    expect((await api().post('/api/auth/refresh')).status).toBe(401);
  });
});

describe('Google login', () => {
  it('returns 503 when Google is not configured', async () => {
    const res = await api().post('/api/auth/google').send({ credential: 'some-google-id-token' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('GOOGLE_NOT_CONFIGURED');
  });

  it('creates an account from a verified Google profile and links on next login', async () => {
    setGoogleVerifier({
      verify: async () => ({ googleId: 'g-123', email: 'lin@example.com', name: 'Lin', avatarUrl: 'https://example.com/a.png' }),
    });
    const res = await api().post('/api/auth/google').send({ credential: 'verified-token-xyz' });
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ email: 'lin@example.com', authProviders: ['google'] });
    const again = await api().post('/api/auth/google').send({ credential: 'verified-token-xyz' });
    expect(again.body.data.user.id).toBe(res.body.data.user.id);
    expect(await UserModel.countDocuments({ email: 'lin@example.com' })).toBe(1);
    // A Google-only account cannot log in with a password.
    const pw = await api().post('/api/auth/login').send({ email: 'lin@example.com', password: 'Password123' });
    expect(pw.status).toBe(401);
  });
});

describe('profile', () => {
  it('updates the profile and changes the password', async () => {
    const { token, email } = await registerUser();
    const upd = await as(token).patch('/api/users/me').send({ name: 'New Name' });
    expect(upd.status).toBe(200);
    expect(upd.body.data.name).toBe('New Name');
    const bad = await as(token).post('/api/users/me/password').send({ currentPassword: 'nope', newPassword: 'Another123' });
    expect(bad.status).toBe(400);
    const good = await as(token).post('/api/users/me/password').send({ currentPassword: 'Password123', newPassword: 'Another123' });
    expect(good.status).toBe(200);
    expect((await api().post('/api/auth/login').send({ email, password: 'Another123' })).status).toBe(200);
  });
});
