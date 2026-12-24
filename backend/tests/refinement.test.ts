import { drainJobs } from '../src/utils/jobs';
import { setLLMProviderOverride } from '../src/modules/ai/providerFactory';
import { SECTION_KEYS } from '../src/modules/ai/prd.schema';
import { PrdModel, PrdVersionModel } from '../src/modules/requirements/prd.model';
import { addMember, as, createOrg, registerUser, resetDb, setupDb, teardownDb } from './helpers';
import { addRefundsRefinement, legacyPrd, refinementResponse, routedProvider, validPrd } from './fixtures';
import type { StructuredGenerationRequest } from '../src/modules/ai/provider';

beforeAll(setupDb);
afterEach(async () => {
  setLLMProviderOverride(null);
  await resetDb();
});
afterAll(teardownDb);

async function generated(refine?: (req: StructuredGenerationRequest) => unknown) {
  const provider = routedProvider(() => structuredClone(validPrd), refine);
  setLLMProviderOverride(provider);
  const pm = await registerUser('PM');
  const org = await createOrg(pm.token);
  const client = as(pm.token, org.id);
  const p = await client.post('/api/projects').send({ name: 'Food Delivery' });
  const projectId = p.body.data.id as string;
  await client.put(`/api/projects/${projectId}/brief`).send({ productDescription: 'A food delivery application for local restaurants with tracking.' });
  await client.post(`/api/projects/${projectId}/brief/submit`);
  await drainJobs();
  return { pm, org, client, projectId, provider, base: `/api/projects/${projectId}/prd` };
}

async function refine(client: ReturnType<typeof as>, base: string, prompt: string) {
  const res = await client.post(`${base}/refinements`).send({ prompt });
  expect(res.status).toBe(202);
  expect(res.body.data.status).toBe('generating');
  await drainJobs();
  return (await client.get(`${base}/refinements/${res.body.data.id}`)).body.data;
}

describe('AI refinement', () => {
  it('sends the current PRD, prompt and context to the AI and stores a proposal without changing the PRD', async () => {
    const { client, base, provider } = await generated();
    const proposal = await refine(client, base, 'Add a refund management module.');

    const call = provider.calls.at(-1)!;
    expect(call.schemaName).toBe('PrdRefinement');
    expect(call.prompt).toContain('Add a refund management module.');
    expect(call.prompt).toContain('"FR-002"');
    expect(call.prompt).toContain('food delivery application');

    expect(proposal).toMatchObject({ status: 'ready', baseVersion: 1, summary: 'Added a refund management module.' });
    expect(proposal.changedSections.sort()).toEqual(['epics', 'functionalRequirements', 'userStories']);
    expect(proposal.diff.sections.find((s: { key: string }) => s.key === 'userStories').items[0]).toMatchObject({ id: 'US-003', change: 'added' });

    // Not applied yet.
    const prd = await client.get(base);
    expect(prd.body.data.currentVersion).toBe(1);
    expect(prd.body.data.content.functionalRequirements).toHaveLength(2);
    expect(prd.body.data.activeRefinement).toMatchObject({ id: proposal.id, status: 'ready' });
  });

  it('accepting creates a new version that preserves unrelated sections', async () => {
    const { client, base } = await generated();
    const proposal = await refine(client, base, 'Add a refund management module.');
    const accept = await client.post(`${base}/refinements/${proposal.id}/accept`);
    expect(accept.status).toBe(200);
    const content = accept.body.data.content;
    expect(accept.body.data.currentVersion).toBe(2);
    expect(content.functionalRequirements.map((r: { id: string }) => r.id)).toEqual(['FR-001', 'FR-002', 'FR-003']);
    for (const key of SECTION_KEYS) {
      if (!['functionalRequirements', 'epics', 'userStories'].includes(key)) expect(content[key]).toEqual(validPrd[key as keyof typeof validPrd]);
    }
    expect(accept.body.data.activeRefinement).toBeNull();

    const versions = (await client.get(`${base}/versions`)).body.data;
    expect(versions[0]).toMatchObject({ version: 2, source: 'refined', refinement: { prompt: 'Add a refund management module.' } });
    expect(versions[0].changedSections.sort()).toEqual(['epics', 'functionalRequirements', 'userStories']);
    expect(versions[0].changeSummary).toMatch(/refund/i);

    const history = (await client.get(`${base}/refinements`)).body.data;
    expect(history[0]).toMatchObject({ status: 'accepted', resultVersion: 2 });
    expect((await client.post(`${base}/refinements/${proposal.id}/accept`)).status).toBe(409);
  });

  it('rejecting leaves the PRD unchanged and records the decision', async () => {
    const { client, base } = await generated();
    const proposal = await refine(client, base, 'Add a refund management module.');
    const reject = await client.post(`${base}/refinements/${proposal.id}/reject`).send({ reason: 'Not now' });
    expect(reject.body.data).toMatchObject({ status: 'rejected', rejectionReason: 'Not now' });
    const prd = (await client.get(base)).body.data;
    expect(prd.currentVersion).toBe(1);
    expect(prd.content).toEqual(validPrd);
    expect(await PrdVersionModel.countDocuments({})).toBe(1);
    expect((await client.post(`${base}/refinements/${proposal.id}/accept`)).status).toBe(409);
  });

  it('stores a failed proposal when the AI output is invalid, and never touches the PRD', async () => {
    const { client, base } = await generated(() => refinementResponse({}, { removals: [{ id: 'EP-02', reason: 'Not needed' }] }));
    const proposal = await refine(client, base, 'Remove the ordering epic');
    expect(proposal.status).toBe('failed');
    expect(proposal.error).toMatch(/failed validation/);
    expect((await client.get(base)).body.data.currentVersion).toBe(1);
  });

  it('removes only the items the AI lists, and keeps the ones it leaves out', async () => {
    const { client, base } = await generated(() => refinementResponse({}, { removals: [{ id: 'FR-002', reason: 'Outside the MVP' }] }));
    const proposal = await refine(client, base, 'Remove features outside the MVP scope');
    expect(proposal.status).toBe('ready');
    expect(proposal.warnings).toEqual([]);
    const detail = (await client.get(`${base}/refinements/${proposal.id}`)).body.data;
    expect(detail.proposedContent.functionalRequirements.map((r: { id: string }) => r.id)).toEqual(['FR-001']);
  });

  it('adds an external dependency with a malformed AI ID, corrects it, and persists it after accepting', async () => {
    const newDep = { id: 'dep1', name: 'Google Maps', type: 'api', purpose: 'Delivery tracking maps', source: 'user_brief', sourceRef: 'Refinement request' };
    const { client, base } = await generated(() => refinementResponse({ externalDependencies: [newDep as never] }));
    const proposal = await refine(client, base, 'Add Google Maps as a dependency');
    expect(proposal.status).toBe('ready');
    expect(proposal.warnings.join(' ')).toMatch(/dep1 → DEP-02/);
    expect((await client.post(`${base}/refinements/${proposal.id}/accept`)).status).toBe(200);
    const prd = (await client.get(base)).body.data;
    expect(prd.currentVersion).toBe(2);
    expect(prd.content.externalDependencies.map((d: { id: string; name: string }) => [d.id, d.name])).toEqual([
      ['DEP-01', 'Payment gateway'],
      ['DEP-02', 'Google Maps'],
    ]);
  });

  it('supersedes a proposal when the PRD changes first, and blocks concurrent refinements', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { client, base } = await generated(async () => (await gate, addRefundsRefinement()));
    const first = await client.post(`${base}/refinements`).send({ prompt: 'Add refunds' });
    expect((await client.post(`${base}/refinements`).send({ prompt: 'Add an admin dashboard' })).status).toBe(409);
    release();
    await drainJobs();

    // Someone saves a manual edit before the proposal is accepted.
    const content = structuredClone(validPrd);
    content.productVision = 'Edited vision';
    expect((await client.patch(base).send({ content, baseVersion: 1 })).status).toBe(200);
    expect((await client.get(`${base}/refinements/${first.body.data.id}`)).body.data.status).toBe('superseded');
    expect((await client.post(`${base}/refinements/${first.body.data.id}/accept`)).status).toBe(409);
  });

  it('blocks refinement of an approved PRD and validates the prompt', async () => {
    const { client, base } = await generated();
    expect((await client.post(`${base}/refinements`).send({ prompt: '' })).status).toBe(400);
    await client.post(`${base}/approve`);
    expect((await client.post(`${base}/refinements`).send({ prompt: 'Add refunds' })).status).toBe(409);
  });

  it('developers can view refinement history but not request or accept changes', async () => {
    const { client, base, pm, org } = await generated();
    const proposal = await refine(client, base, 'Add refunds');
    const dev = await registerUser('Dev');
    await addMember(pm.token, org.id, dev.email, 'developer');
    const d = as(dev.token, org.id);
    expect((await d.get(`${base}/refinements`)).status).toBe(200);
    expect((await d.post(`${base}/refinements`).send({ prompt: 'Add refunds' })).status).toBe(403);
    expect((await d.post(`${base}/refinements/${proposal.id}/accept`)).status).toBe(403);
    const outsider = await registerUser('Outsider');
    const other = await createOrg(outsider.token, 'Other');
    expect((await as(outsider.token, other.id).get(`${base}/refinements/${proposal.id}`)).status).toBe(404);
  });
});

describe('PRD versions', () => {
  it('compares versions and restores an earlier version as a new version', async () => {
    const { client, base } = await generated();
    const proposal = await refine(client, base, 'Add refunds');
    await client.post(`${base}/refinements/${proposal.id}/accept`);

    const cmp = await client.get(`${base}/compare?from=1&to=2`);
    expect(cmp.status).toBe(200);
    expect(cmp.body.data.diff.changedSections.sort()).toEqual(['epics', 'functionalRequirements', 'userStories']);
    expect(cmp.body.data.diff.totals.added).toBe(3);

    const restore = await client.post(`${base}/versions/1/restore`);
    expect(restore.status).toBe(200);
    expect(restore.body.data.currentVersion).toBe(3);
    expect(restore.body.data.content).toEqual(validPrd);
    const versions = (await client.get(`${base}/versions`)).body.data;
    expect(versions[0]).toMatchObject({ version: 3, source: 'restored', restoredFrom: 1, changeSummary: 'Restored from version 1' });
    expect(versions.map((v: { version: number }) => v.version)).toEqual([3, 2, 1]);

    expect((await client.post(`${base}/versions/3/restore`)).status).toBe(400);
    expect((await client.post(`${base}/versions/9/restore`)).status).toBe(404);
    expect((await client.get(`${base}/compare?from=1&to=9`)).status).toBe(404);
  });

  it('serves and refines PRDs stored in the earlier v1 format', async () => {
    const { client, base, projectId } = await generated(() =>
      refinementResponse({ personas: [{ id: 'PER-01', name: 'Owner', role: 'Restaurant owner', description: 'Runs a restaurant.', goals: [], painPoints: [], source: 'user_brief', sourceRef: 'Refinement request' }] }),
    );
    await PrdModel.updateOne({ project: projectId }, { $set: { content: legacyPrd, contentIndex: null } });
    await PrdVersionModel.updateOne({ project: projectId, version: 1 }, { $set: { content: legacyPrd } });

    const prd = (await client.get(base)).body.data;
    expect(prd.content.productName).toBe('FoodDash');
    expect(prd.content.assumptions).toHaveLength(3); // two inferred + the v1 limitation as a scope assumption
    expect(prd.content.assumptions[2]).toMatchObject({ category: 'scope', scopeBoundary: 'out' });
    expect((await client.get(`${base}/versions/1`)).body.data.content.executiveSummary).toMatch(/food delivery/);

    const proposal = await refine(client, base, 'Add a restaurant owner persona');
    expect(proposal.status).toBe('ready');
    const accept = await client.post(`${base}/refinements/${proposal.id}/accept`);
    expect(accept.body.data.content.personas[0].name).toBe('Owner');
    expect(accept.body.data.content.assumptions).toHaveLength(3);
  });

});
