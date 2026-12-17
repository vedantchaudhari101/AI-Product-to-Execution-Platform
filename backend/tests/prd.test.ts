import { addMember, as, createOrg, registerUser, resetDb, setupDb, teardownDb } from './helpers';
import { drainJobs } from '../src/utils/jobs';
import { setLLMProviderOverride } from '../src/modules/ai/providerFactory';
import { PrdContentSchema, prdJsonSchema } from '../src/modules/ai/prd.schema';
import { LLMError, parseJsonText } from '../src/modules/ai/provider';
import { ScriptedProvider, failingProvider, validPrd } from './fixtures';
import { PrdModel, PrdVersionModel } from '../src/modules/requirements/prd.model';

beforeAll(setupDb);
afterEach(async () => {
  setLLMProviderOverride(null);
  await resetDb();
});
afterAll(teardownDb);

const brief = {
  productDescription:
    'A food delivery application similar to Swiggy. V1 supports customer registration, restaurant listings, ordering, payments and order tracking.',
  problemStatement: 'Ordering from local restaurants is fragmented.',
  targetAudience: 'Urban customers',
  objectives: ['Launch MVP'],
  expectedFeatures: ['Registration', 'Restaurant listings', 'Ordering', 'Payments', 'Tracking'],
  constraints: '10 weeks',
  targetDeadline: '2027-03-01',
  teamSize: 6,
};

async function setupProject() {
  const pm = await registerUser('PM');
  const org = await createOrg(pm.token);
  const p = await as(pm.token, org.id).post('/api/projects').send({ name: 'Food Delivery' });
  return { pm, org, projectId: p.body.data.id as string, client: as(pm.token, org.id) };
}

describe('PRD schema validation', () => {
  it('accepts a valid PRD', () => {
    expect(PrdContentSchema.safeParse(validPrd).success).toBe(true);
  });

  it('rejects stories that reference unknown epics, duplicate ids and bad enums', () => {
    const bad = structuredClone(validPrd);
    bad.userStories[0].epicId = 'EP-99';
    bad.functionalRequirements[1].id = 'FR-001';
    const r = PrdContentSchema.safeParse(bad);
    expect(r.success).toBe(false);
    const msgs = r.error!.issues.map((i) => i.message).join(' | ');
    expect(msgs).toMatch(/unknown epic EP-99/);
    expect(msgs).toMatch(/Duplicate id FR-001/);

    const badEnum = structuredClone(validPrd);
    (badEnum.nonFunctionalRequirements[0] as { priority: string }).priority = 'critical';
    expect(PrdContentSchema.safeParse(badEnum).success).toBe(false);
  });

  it('produces a provider-compatible JSON schema', () => {
    const s = JSON.stringify(prdJsonSchema());
    expect(s).not.toMatch(/minLength|maxLength|minItems|pattern/);
    expect(s).toMatch(/"additionalProperties":false/);
  });

  it('parses fenced JSON and rejects malformed JSON', () => {
    expect(parseJsonText('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => parseJsonText('{not json')).toThrow(/not valid JSON/);
  });
});

describe('brief', () => {
  it('saves a draft, including project fields, and returns it later', async () => {
    const { client, projectId } = await setupProject();
    const save = await client.put(`/api/projects/${projectId}/brief`).send({ ...brief, projectName: 'FoodDash' });
    expect(save.status).toBe(200);
    expect(save.body.data).toMatchObject({ status: 'draft', projectName: 'FoodDash', teamSize: 6 });
    const get = await client.get(`/api/projects/${projectId}/brief`);
    expect(get.body.data.expectedFeatures).toHaveLength(5);
  });

  it('refuses to submit a brief that is too short', async () => {
    setLLMProviderOverride(new ScriptedProvider(() => structuredClone(validPrd)));
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send({ productDescription: 'too short' });
    const res = await client.post(`/api/projects/${projectId}/brief/submit`);
    expect(res.status).toBe(400);
  });
});

describe('PRD generation', () => {
  it('returns 503 with a clear message when no LLM is configured', async () => {
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send(brief);
    const res = await client.post(`/api/projects/${projectId}/brief/submit`);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
    expect((await client.get(`/api/projects/${projectId}/brief`)).body.data.status).toBe('draft');
    expect((await client.get('/api/ai/status')).body.data.configured).toBe(false);
  });

  it('sends the brief to the provider, validates the output and saves version 1', async () => {
    const provider = new ScriptedProvider(() => structuredClone(validPrd));
    setLLMProviderOverride(provider);
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send(brief);

    const submit = await client.post(`/api/projects/${projectId}/brief/submit`);
    expect(submit.status).toBe(202);
    expect(submit.body.data.prd.generationStatus).toBe('generating');
    expect(submit.body.data.prd.generationStage).toBe('preparing');
    expect(submit.body.data.prd.generationStartedAt).toBeTruthy();
    await drainJobs();

    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0].prompt).toContain('Swiggy');
    expect(provider.calls[0].prompt).toContain('Estimated team size: 6');

    const prd = await client.get(`/api/projects/${projectId}/prd`);
    expect(prd.body.data).toMatchObject({ generationStatus: 'completed', approvalStatus: 'draft', currentVersion: 1, aiProvider: 'scripted-test' });
    expect(prd.body.data.content.epics).toHaveLength(2);

    const reqs = await client.get(`/api/projects/${projectId}/requirements`);
    expect(reqs.body.data.functionalRequirements).toHaveLength(2);
    expect(reqs.body.data.userStories[0].acceptanceCriteria.length).toBeGreaterThan(0);

    const versions = await client.get(`/api/projects/${projectId}/prd/versions`);
    expect(versions.body.data).toEqual([expect.objectContaining({ version: 1, source: 'generated' })]);

    const project = await client.get(`/api/projects/${projectId}`);
    expect(project.body.data.status).toBe('planning');
    expect(project.body.data.prd.generationStatus).toBe('completed');
  });

  it('exposes the real generation stage while the AI is drafting, and clears it afterwards', async () => {
    let seenDuringCall: string | null | undefined;
    const { client, projectId } = await setupProject();
    setLLMProviderOverride(
      new ScriptedProvider(async () => {
        seenDuringCall = (await client.get(`/api/projects/${projectId}/prd`)).body.data.generationStage;
        return structuredClone(validPrd);
      }),
    );
    await client.put(`/api/projects/${projectId}/brief`).send(brief);
    await client.post(`/api/projects/${projectId}/brief/submit`);
    await drainJobs();
    expect(seenDuringCall).toBe('drafting');
    const prd = await client.get(`/api/projects/${projectId}/prd`);
    expect(prd.body.data).toMatchObject({ generationStatus: 'completed', generationStage: null });
    expect(prd.body.data.content.workflows[0].steps.length).toBeGreaterThan(1);
  });

  it('fails a generation that comes back without journeys or workflows', async () => {
    setLLMProviderOverride(new ScriptedProvider(() => ({ ...structuredClone(validPrd), workflows: [] })));
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send(brief);
    await client.post(`/api/projects/${projectId}/brief/submit`);
    await drainJobs();
    const prd = await client.get(`/api/projects/${projectId}/prd`);
    expect(prd.body.data).toMatchObject({ generationStatus: 'failed', content: null, generationStage: null });
    expect(prd.body.data.generationError).toMatch(/incomplete.*workflows/);
  });

  it('stores a failure and saves nothing when the model output fails validation', async () => {
    const broken = structuredClone(validPrd) as unknown as Record<string, unknown>;
    delete broken.epics;
    setLLMProviderOverride(new ScriptedProvider(() => broken));
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send(brief);
    await client.post(`/api/projects/${projectId}/brief/submit`);
    await drainJobs();

    const prd = await client.get(`/api/projects/${projectId}/prd`);
    expect(prd.body.data.generationStatus).toBe('failed');
    expect(prd.body.data.generationError).toMatch(/did not match the PRD structure/);
    expect(prd.body.data.content).toBeNull();
    expect((await client.get(`/api/projects/${projectId}/prd/versions`)).body.data).toHaveLength(0);
  });

  it('handles provider errors gracefully and keeps previous content on a failed regeneration', async () => {
    setLLMProviderOverride(new ScriptedProvider(() => structuredClone(validPrd)));
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send(brief);
    await client.post(`/api/projects/${projectId}/brief/submit`);
    await drainJobs();

    setLLMProviderOverride(failingProvider('MALFORMED_JSON', 'The AI response was not valid JSON'));
    expect((await client.post(`/api/projects/${projectId}/generate-prd`)).status).toBe(202);
    await drainJobs();
    const prd = await client.get(`/api/projects/${projectId}/prd`);
    expect(prd.body.data).toMatchObject({ generationStatus: 'failed', generationError: 'The AI response was not valid JSON', currentVersion: 1 });
    expect(prd.body.data.content.productName).toBe('FoodDash');

    // Regenerate successfully -> version 2.
    setLLMProviderOverride(new ScriptedProvider(() => structuredClone(validPrd)));
    await client.post(`/api/projects/${projectId}/generate-prd`);
    await drainJobs();
    expect((await client.get(`/api/projects/${projectId}/prd`)).body.data.currentVersion).toBe(2);
  });

  it('rejects a second generation while one is running', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    setLLMProviderOverride(new ScriptedProvider(async () => (await gate, structuredClone(validPrd))));
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send(brief);
    await client.post(`/api/projects/${projectId}/brief/submit`);
    expect((await client.post(`/api/projects/${projectId}/generate-prd`)).status).toBe(409);
    release();
    await drainJobs();
  });
});

describe('PRD generation runs', () => {
  it('discards a superseded run so a slow or retried call cannot add a duplicate version', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    setLLMProviderOverride(new ScriptedProvider(async () => (await gate, structuredClone(validPrd))));
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send(brief);
    await client.post(`/api/projects/${projectId}/brief/submit`);

    // The first run is still waiting on the model. Age it past the stale window, as if it hung.
    await PrdModel.updateOne({ project: projectId }, { $set: { generationStartedAt: new Date(Date.now() - 24 * 3600_000) } });
    setLLMProviderOverride(new ScriptedProvider(() => structuredClone(validPrd)));
    expect((await client.post(`/api/projects/${projectId}/generate-prd`)).status).toBe(202);
    // Let the second run finish first, then let the first one come back late.
    await new Promise((r) => setTimeout(r, 200));
    release();
    await drainJobs();

    const prd = await client.get(`/api/projects/${projectId}/prd`);
    expect(prd.body.data).toMatchObject({ generationStatus: 'completed', currentVersion: 1 });
    expect(await PrdVersionModel.countDocuments({ project: projectId })).toBe(1);
  });

  it('a late failure from a superseded run does not overwrite the newer run', async () => {
    let fail!: () => void;
    const gate = new Promise<void>((r) => (fail = r));
    setLLMProviderOverride(
      new ScriptedProvider(async () => {
        await gate;
        throw new LLMError('NETWORK_ERROR', 'Could not connect to Gemini');
      }),
    );
    const { client, projectId } = await setupProject();
    await client.put(`/api/projects/${projectId}/brief`).send(brief);
    await client.post(`/api/projects/${projectId}/brief/submit`);
    await PrdModel.updateOne({ project: projectId }, { $set: { generationStartedAt: new Date(Date.now() - 24 * 3600_000) } });

    let release!: () => void;
    const second = new Promise<void>((r) => (release = r));
    setLLMProviderOverride(new ScriptedProvider(async () => (await second, structuredClone(validPrd))));
    expect((await client.post(`/api/projects/${projectId}/generate-prd`)).status).toBe(202);
    fail();
    await new Promise((r) => setTimeout(r, 200));
    expect((await client.get(`/api/projects/${projectId}/prd`)).body.data.generationStatus).toBe('generating');
    release();
    await drainJobs();
    expect((await client.get(`/api/projects/${projectId}/prd`)).body.data).toMatchObject({ generationStatus: 'completed', currentVersion: 1 });
  });
});

describe('PRD editing, versioning and approval', () => {
  async function generated() {
    setLLMProviderOverride(new ScriptedProvider(() => structuredClone(validPrd)));
    const ctx = await setupProject();
    await ctx.client.put(`/api/projects/${ctx.projectId}/brief`).send(brief);
    await ctx.client.post(`/api/projects/${ctx.projectId}/brief/submit`);
    await drainJobs();
    return ctx;
  }

  it('saves edits as a new version and enforces optimistic concurrency', async () => {
    const { client, projectId } = await generated();
    const content = structuredClone(validPrd);
    content.executiveSummary = 'Edited summary';
    const edit = await client.patch(`/api/projects/${projectId}/prd`).send({ content, baseVersion: 1, changeSummary: 'Tweak summary' });
    expect(edit.status).toBe(200);
    expect(edit.body.data).toMatchObject({ currentVersion: 2 });
    expect(edit.body.data.content.executiveSummary).toBe('Edited summary');

    const stale = await client.patch(`/api/projects/${projectId}/prd`).send({ content, baseVersion: 1 });
    expect(stale.status).toBe(409);

    const invalid = structuredClone(content);
    invalid.userStories[0].epicId = 'EP-42';
    expect((await client.patch(`/api/projects/${projectId}/prd`).send({ content: invalid, baseVersion: 2 })).status).toBe(400);

    const versions = await client.get(`/api/projects/${projectId}/prd/versions`);
    expect(versions.body.data.map((v: { source: string }) => v.source)).toEqual(['edited', 'generated']);
    const v1 = await client.get(`/api/projects/${projectId}/prd/versions/1`);
    expect(v1.body.data.content.executiveSummary).toBe(validPrd.executiveSummary);
  });

  it('approves the PRD, locks it, updates project and dashboard status', async () => {
    const { client, projectId } = await generated();
    const before = await client.get('/api/projects/stats');
    expect(before.body.data.totals.awaitingApproval).toBe(1);

    const approve = await client.post(`/api/projects/${projectId}/prd/approve`);
    expect(approve.status).toBe(200);
    expect(approve.body.data).toMatchObject({ approvalStatus: 'approved', approvedVersion: 1 });

    expect((await client.post(`/api/projects/${projectId}/prd/approve`)).status).toBe(409);
    expect((await client.patch(`/api/projects/${projectId}/prd`).send({ content: validPrd, baseVersion: 1 })).status).toBe(409);
    expect((await client.post(`/api/projects/${projectId}/generate-prd`)).status).toBe(409);

    const project = await client.get(`/api/projects/${projectId}`);
    expect(project.body.data.status).toBe('active');
    expect(project.body.data.prd.approvalStatus).toBe('approved');
    const after = await client.get('/api/projects/stats');
    expect(after.body.data.totals).toMatchObject({ awaitingApproval: 0, approved: 1, active: 1 });
    expect((await client.get('/api/projects?prdStatus=approved')).body.data.total).toBe(1);

    const reopen = await client.post(`/api/projects/${projectId}/prd/reopen`);
    expect(reopen.body.data.approvalStatus).toBe('draft');
  });

  it('cannot approve before a PRD exists', async () => {
    const { client, projectId } = await setupProject();
    expect((await client.post(`/api/projects/${projectId}/prd/approve`)).status).toBe(400);
  });

  it('developers can view but not edit, generate or approve the PRD', async () => {
    const { client, projectId, org, pm } = await generated();
    const dev = await registerUser();
    await addMember(pm.token, org.id, dev.email, 'project_manager');
    const viewer = await registerUser();
    await addMember(pm.token, org.id, viewer.email, 'developer');
    const d = as(viewer.token, org.id);
    expect((await d.get(`/api/projects/${projectId}/prd`)).status).toBe(200);
    expect((await d.post(`/api/projects/${projectId}/prd/approve`)).status).toBe(403);
    expect((await d.patch(`/api/projects/${projectId}/prd`).send({ content: validPrd, baseVersion: 1 })).status).toBe(403);
    expect((await d.post(`/api/projects/${projectId}/generate-prd`)).status).toBe(403);
    expect((await d.put(`/api/projects/${projectId}/brief`).send({ constraints: 'x' })).status).toBe(403);
    void client;
  });
});
