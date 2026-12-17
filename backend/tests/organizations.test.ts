import { addMember, api, as, createOrg, registerUser, resetDb, setupDb, teardownDb } from './helpers';

beforeAll(setupDb);
afterEach(resetDb);
afterAll(teardownDb);

describe('organizations', () => {
  it('creator becomes admin and sees the org in their list', async () => {
    const { token } = await registerUser();
    const org = await createOrg(token, 'Acme');
    expect(org.role).toBe('admin');
    const list = await as(token).get('/api/organizations');
    expect(list.body.data).toHaveLength(1);
    const detail = await as(token).get(`/api/organizations/${org.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({ name: 'Acme', memberCount: 1, role: 'admin' });
    expect(detail.body.data.joinCode).toBeTruthy();
  });

  it('hides an organization from non-members (404, not 403)', async () => {
    const owner = await registerUser();
    const outsider = await registerUser();
    const org = await createOrg(owner.token);
    const res = await as(outsider.token).get(`/api/organizations/${org.id}`);
    expect(res.status).toBe(404);
    expect((await as(outsider.token).get(`/api/organizations/${org.id}/members`)).status).toBe(404);
  });

  it('only admins can add members, and non-admins do not see the join code', async () => {
    const admin = await registerUser();
    const pm = await registerUser();
    const other = await registerUser();
    const org = await createOrg(admin.token);
    await addMember(admin.token, org.id, pm.email, 'project_manager');

    const denied = await as(pm.token).post(`/api/organizations/${org.id}/members`).send({ email: other.email, role: 'viewer' });
    expect(denied.status).toBe(403);
    const detail = await as(pm.token).get(`/api/organizations/${org.id}`);
    expect(detail.body.data.role).toBe('project_manager');
    expect(detail.body.data.joinCode).toBeUndefined();

    const dup = await as(admin.token).post(`/api/organizations/${org.id}/members`).send({ email: pm.email, role: 'viewer' });
    expect(dup.status).toBe(409);
    const unknown = await as(admin.token).post(`/api/organizations/${org.id}/members`).send({ email: 'ghost@example.com', role: 'viewer' });
    expect(unknown.status).toBe(404);
  });

  it('lets a user join with the join code as a developer', async () => {
    const admin = await registerUser();
    const dev = await registerUser();
    const org = await createOrg(admin.token);
    const { body } = await as(admin.token).get(`/api/organizations/${org.id}`);
    const join = await as(dev.token).post('/api/organizations/join').send({ code: body.data.joinCode });
    expect(join.status).toBe(201);
    expect(join.body.data.role).toBe('developer');
    expect((await as(dev.token).post('/api/organizations/join').send({ code: 'wrong-code-123' })).status).toBe(404);
  });

  it('keeps at least one admin', async () => {
    const admin = await registerUser();
    const org = await createOrg(admin.token);
    const res = await as(admin.token).patch(`/api/organizations/${org.id}/members/${admin.user.id}`).send({ role: 'viewer' });
    expect(res.status).toBe(400);
    expect((await as(admin.token).delete(`/api/organizations/${org.id}/members/${admin.user.id}`)).status).toBe(400);
  });

  it('requires authentication', async () => {
    expect((await api().get('/api/organizations')).status).toBe(401);
  });
});
