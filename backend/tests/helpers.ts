import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { drainJobs } from '../src/utils/jobs';

export const app = createApp();
export const api = () => request(app);

export async function setupDb() {
  await mongoose.connect(process.env.MONGODB_URI!);
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}

export async function resetDb() {
  await drainJobs();
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

export async function teardownDb() {
  await drainJobs();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

let counter = 0;
export async function registerUser(name = 'Test User') {
  counter += 1;
  const email = `user${counter}_${Date.now()}@example.com`;
  const res = await api().post('/api/auth/register').send({ name, email, password: 'Password123' });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.data.accessToken as string, user: res.body.data.user as { id: string; email: string }, email, cookie: res.headers['set-cookie'] };
}

export async function createOrg(token: string, name = 'Acme Inc') {
  const res = await api().post('/api/organizations').set('Authorization', `Bearer ${token}`).send({ name });
  if (res.status !== 201) throw new Error(`org create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; role: string };
}

/** Builds an authed request scoped to an organization. */
export function as(token: string, orgId?: string) {
  const wrap = (r: request.Test) => {
    r.set('Authorization', `Bearer ${token}`);
    if (orgId) r.set('X-Organization-Id', orgId);
    return r;
  };
  return {
    get: (url: string) => wrap(api().get(url)),
    post: (url: string) => wrap(api().post(url)),
    put: (url: string) => wrap(api().put(url)),
    patch: (url: string) => wrap(api().patch(url)),
    delete: (url: string) => wrap(api().delete(url)),
  };
}

/** Adds an existing user to an org with a role, via the admin API. */
export async function addMember(adminToken: string, orgId: string, email: string, role: string) {
  const res = await as(adminToken).post(`/api/organizations/${orgId}/members`).send({ email, role });
  if (res.status !== 201) throw new Error(`add member failed: ${res.status} ${JSON.stringify(res.body)}`);
}
