import { addMember, as, createOrg, registerUser, resetDb, setupDb, teardownDb } from './helpers';

beforeAll(setupDb);
afterEach(resetDb);
afterAll(teardownDb);

async function setup() {
  const admin = await registerUser('Admin');
  const org = await createOrg(admin.token, 'Org A');
  return { admin, org };
}

describe('project creation and retrieval', () => {
  it('creates a project and returns it with PRD status', async () => {
    const { admin, org } = await setup();
    const res = await as(admin.token, org.id)
      .post('/api/projects')
      .send({ name: 'Food Delivery', description: 'Swiggy-like app', targetDeadline: '2027-03-01', teamSize: 6 });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: 'Food Delivery',
      status: 'draft',
      teamSize: 6,
      organizationId: org.id,
      briefStatus: 'draft',
      prd: { generationStatus: 'not_started', approvalStatus: 'draft' },
    });
    expect(res.body.data.owner.id).toBe(admin.user.id);

    const get = await as(admin.token, org.id).get(`/api/projects/${res.body.data.id}`);
    expect(get.status).toBe(200);
    expect(get.body.data.name).toBe('Food Delivery');
  });

  it('lists, searches and filters projects', async () => {
    const { admin, org } = await setup();
    const a = as(admin.token, org.id);
    await a.post('/api/projects').send({ name: 'Food Delivery' });
    const p2 = await a.post('/api/projects').send({ name: 'Ride Hailing', description: 'cabs' });
    await a.patch(`/api/projects/${p2.body.data.id}`).send({ status: 'completed' });

    const all = await a.get('/api/projects');
    expect(all.body.data.total).toBe(2);
    const search = await a.get('/api/projects?search=ride');
    expect(search.body.data.items.map((p: { name: string }) => p.name)).toEqual(['Ride Hailing']);
    const completed = await a.get('/api/projects?status=completed');
    expect(completed.body.data.total).toBe(1);
    const notStarted = await a.get('/api/projects?prdStatus=not_started');
    expect(notStarted.body.data.total).toBe(2);
    const regex = await a.get('/api/projects?search=' + encodeURIComponent('.*('));
    expect(regex.status).toBe(200);
    expect(regex.body.data.total).toBe(0);

    const stats = await a.get('/api/projects/stats');
    expect(stats.body.data.totals).toMatchObject({ total: 2, completed: 1, active: 0, awaitingApproval: 0 });
    expect(stats.body.data.recentProjects).toHaveLength(2);
  });

  it('validates project input', async () => {
    const { admin, org } = await setup();
    const res = await as(admin.token, org.id).post('/api/projects').send({ name: 'x', teamSize: 0 });
    expect(res.status).toBe(400);
  });
});

describe('role checks', () => {
  it('developers and viewers can read but not create or edit projects', async () => {
    const { admin, org } = await setup();
    const dev = await registerUser();
    const viewer = await registerUser();
    await addMember(admin.token, org.id, dev.email, 'developer');
    await addMember(admin.token, org.id, viewer.email, 'viewer');
    const p = await as(admin.token, org.id).post('/api/projects').send({ name: 'Proj' });

    for (const u of [dev, viewer]) {
      expect((await as(u.token, org.id).post('/api/projects').send({ name: 'Nope' })).status).toBe(403);
      expect((await as(u.token, org.id).patch(`/api/projects/${p.body.data.id}`).send({ name: 'Renamed' })).status).toBe(403);
      expect((await as(u.token, org.id).get(`/api/projects/${p.body.data.id}`)).status).toBe(200);
    }
  });

  it('only admins can delete; project managers can archive', async () => {
    const { admin, org } = await setup();
    const pm = await registerUser();
    await addMember(admin.token, org.id, pm.email, 'project_manager');
    const p = await as(pm.token, org.id).post('/api/projects').send({ name: 'Proj' });
    const id = p.body.data.id;
    expect((await as(pm.token, org.id).delete(`/api/projects/${id}`)).status).toBe(403);
    const archived = await as(pm.token, org.id).patch(`/api/projects/${id}`).send({ status: 'archived' });
    expect(archived.body.data.status).toBe('archived');
    expect((await as(pm.token, org.id).get('/api/projects')).body.data.total).toBe(0);
    expect((await as(pm.token, org.id).get('/api/projects?includeArchived=true')).body.data.total).toBe(1);
    expect((await as(admin.token, org.id).delete(`/api/projects/${id}`)).status).toBe(200);
    expect((await as(admin.token, org.id).get(`/api/projects/${id}`)).status).toBe(404);
  });
});

describe('tenant isolation', () => {
  it('a member of org B cannot read or modify org A projects', async () => {
    const { admin: aliceA, org: orgA } = await setup();
    const bob = await registerUser('Bob');
    const orgB = await createOrg(bob.token, 'Org B');
    const p = await as(aliceA.token, orgA.id).post('/api/projects').send({ name: 'Secret' });
    const id = p.body.data.id;

    // Bob uses his own org header: the project is not in his org.
    expect((await as(bob.token, orgB.id).get(`/api/projects/${id}`)).status).toBe(404);
    expect((await as(bob.token, orgB.id).patch(`/api/projects/${id}`).send({ name: 'Hacked' })).status).toBe(404);
    expect((await as(bob.token, orgB.id).delete(`/api/projects/${id}`)).status).toBe(404);
    expect((await as(bob.token, orgB.id).get(`/api/projects/${id}/brief`)).status).toBe(404);
    expect((await as(bob.token, orgB.id).get(`/api/projects/${id}/prd`)).status).toBe(404);
    expect((await as(bob.token, orgB.id).get('/api/projects')).body.data.total).toBe(0);

    // Bob spoofs org A's id in the header: membership is checked server-side.
    expect((await as(bob.token, orgA.id).get(`/api/projects/${id}`)).status).toBe(404);
    expect((await as(bob.token, orgA.id).get('/api/projects')).status).toBe(404);

    // Unchanged for Alice.
    expect((await as(aliceA.token, orgA.id).get(`/api/projects/${id}`)).body.data.name).toBe('Secret');
  });

  it('requires an organization header and rejects malformed ids', async () => {
    const { admin } = await setup();
    expect((await as(admin.token).get('/api/projects')).status).toBe(400);
    expect((await as(admin.token, 'not-an-id').get('/api/projects')).status).toBe(400);
  });
});
