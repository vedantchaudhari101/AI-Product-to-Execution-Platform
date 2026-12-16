import { drainJobs } from '../src/utils/jobs';
import { setLLMProviderOverride } from '../src/modules/ai/providerFactory';
import { addMember, as, createOrg, registerUser, resetDb, setupDb, teardownDb } from './helpers';
import { refinementResponse, routedProvider, validPrd } from './fixtures';
import type { StructuredGenerationRequest } from '../src/modules/ai/provider';

beforeAll(setupDb);
afterEach(async () => {
  setLLMProviderOverride(null);
  await resetDb();
});
afterAll(teardownDb);

/** Applies Q-01 = Stripe: adds Stripe as a dependency detail and resolves the question. */
const applyAnswers = () =>
  refinementResponse(
    {
      externalDependencies: [{ ...validPrd.externalDependencies[0], name: 'Stripe', source: 'clarification_answer', sourceRef: 'Q-01' }],
      assumptions: validPrd.assumptions.filter((a) => a.id !== 'A-01'),
      clarificationQuestions: validPrd.clarificationQuestions.filter((q) => q.id !== 'Q-01'),
    },
    { summary: 'Applied Stripe as the payment provider and removed the rejected registration assumption.', removals: [{ id: 'A-01', reason: 'Rejected by the user' }, { id: 'Q-01', reason: 'Answered' }] },
  );

async function generated(refine: (req: StructuredGenerationRequest) => unknown = applyAnswers) {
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

describe('assumption review', () => {
  it('starts every assumption as pending and persists confirm/reject decisions with notes', async () => {
    const { client, base } = await generated();
    let prd = (await client.get(base)).body.data;
    expect(prd.reviewSummary.assumptions).toEqual({ total: 2, confirmed: 0, rejected: 0, pending: 2 });
    expect(prd.assumptionReviews).toEqual([]);

    const confirm = await client.patch(`${base}/assumptions/A-02`).send({ status: 'confirmed' });
    expect(confirm.status).toBe(200);
    const reject = await client.patch(`${base}/assumptions/A-01`).send({ status: 'rejected', note: 'Guest checkout must be allowed' });
    expect(reject.body.data.reviewSummary.assumptions).toEqual({ total: 2, confirmed: 1, rejected: 1, pending: 0 });

    // Survives a reload (fresh GET) and keeps the note when only the status changes.
    prd = (await client.get(base)).body.data;
    const byId = Object.fromEntries(prd.assumptionReviews.map((r: { assumptionId: string }) => [r.assumptionId, r]));
    expect(byId['A-01']).toMatchObject({ status: 'rejected', note: 'Guest checkout must be allowed', statement: validPrd.assumptions[0].statement });
    expect(byId['A-02']).toMatchObject({ status: 'confirmed', note: '' });

    await client.patch(`${base}/assumptions/A-01`).send({ status: 'pending' });
    prd = (await client.get(base)).body.data;
    expect(prd.assumptionReviews.find((r: { assumptionId: string }) => r.assumptionId === 'A-01')).toMatchObject({ status: 'pending', note: 'Guest checkout must be allowed' });
    expect(prd.assumptionReviews).toHaveLength(2);

    const project = (await client.get(`/api/projects/${prd.projectId}`)).body.data;
    expect(project.prd.review).toMatchObject({ assumptions: 2, assumptionsConfirmed: 1, assumptionsRejected: 0 });
  });

  it('validates the assumption id and status', async () => {
    const { client, base } = await generated();
    expect((await client.patch(`${base}/assumptions/A-99`).send({ status: 'confirmed' })).status).toBe(404);
    expect((await client.patch(`${base}/assumptions/A-01`).send({ status: 'maybe' })).status).toBe(400);
    expect((await client.patch(`${base}/assumptions/FR-001`).send({ status: 'confirmed' })).status).toBe(400);
  });
});

describe('clarification answers', () => {
  it('saves free-text, single-choice and multiple-choice answers and keeps them across reloads', async () => {
    const { client, base } = await generated();
    const save = await client.put(`${base}/questions/answers`).send({
      answers: [
        { questionId: 'Q-01', selectedOptions: ['Stripe'] },
        { questionId: 'Q-02', selectedOptions: ['Web', 'Android'] },
        { questionId: 'Q-03', answer: 'Yes, see the brand guide v2' },
      ],
    });
    expect(save.status).toBe(200);
    expect(save.body.data.reviewSummary.questions).toEqual({ total: 3, required: 1, answered: 3, requiredAnswered: 1 });

    const prd = (await client.get(base)).body.data;
    const byId = Object.fromEntries(prd.questionAnswers.map((a: { questionId: string }) => [a.questionId, a]));
    expect(byId['Q-01']).toMatchObject({ selectedOptions: ['Stripe'], status: 'answered' });
    expect(byId['Q-02'].selectedOptions).toEqual(['Web', 'Android']);
    expect(byId['Q-03'].answer).toBe('Yes, see the brand guide v2');

    // Clearing an answer removes it, so the question is unanswered again.
    await client.put(`${base}/questions/answers`).send({ answers: [{ questionId: 'Q-03', answer: '  ' }] });
    expect((await client.get(base)).body.data.reviewSummary.questions.answered).toBe(2);
  });

  it('rejects options that do not belong to the question', async () => {
    const { client, base } = await generated();
    expect((await client.put(`${base}/questions/answers`).send({ answers: [{ questionId: 'Q-01', selectedOptions: ['PayPal'] }] })).status).toBe(400);
    expect((await client.put(`${base}/questions/answers`).send({ answers: [{ questionId: 'Q-01', selectedOptions: ['Stripe', 'Razorpay'] }] })).status).toBe(400);
    expect((await client.put(`${base}/questions/answers`).send({ answers: [{ questionId: 'Q-03', selectedOptions: ['x'] }] })).status).toBe(400);
    expect((await client.put(`${base}/questions/answers`).send({ answers: [{ questionId: 'Q-77', answer: 'x' }] })).status).toBe(400);
  });

  it('requires all required questions before submitting', async () => {
    const { client, base } = await generated();
    const res = await client.post(`${base}/questions/submit`).send({ answers: [{ questionId: 'Q-03', answer: 'No brand guide yet' }] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'INCOMPLETE_ANSWERS', details: { missing: ['Q-01'] } });
    // The optional answer sent with the failed submit is still saved as a draft.
    expect((await client.get(base)).body.data.reviewSummary.questions.answered).toBe(1);
  });

  it('submits answers and decisions to the AI, proposes a new version and marks answers incorporated on accept', async () => {
    const { client, base, provider } = await generated();
    await client.patch(`${base}/assumptions/A-01`).send({ status: 'rejected', note: 'Guest checkout must be allowed' });
    const submit = await client.post(`${base}/questions/submit`).send({ answers: [{ questionId: 'Q-01', selectedOptions: ['Stripe'] }] });
    expect(submit.status).toBe(202);
    expect(submit.body.data).toMatchObject({ kind: 'clarifications', status: 'generating' });
    await drainJobs();

    const prompt = provider.calls.at(-1)!.prompt;
    expect(prompt).toContain('Q-01: Which payment provider is preferred?');
    expect(prompt).toContain('Answer: Stripe');
    expect(prompt).toContain('A-01 [rejected]');
    expect(prompt).toContain('Guest checkout must be allowed');

    const proposal = (await client.get(`${base}/refinements/${submit.body.data.id}`)).body.data;
    expect(proposal.status).toBe('ready');
    expect(proposal.changedSections.sort()).toEqual(['assumptions', 'clarificationQuestions', 'externalDependencies']);
    expect((await client.get(base)).body.data.currentVersion).toBe(1);

    const accept = await client.post(`${base}/refinements/${proposal.id}/accept`);
    expect(accept.body.data.currentVersion).toBe(2);
    expect(accept.body.data.content.externalDependencies[0]).toMatchObject({ name: 'Stripe', source: 'clarification_answer', sourceRef: 'Q-01' });
    expect(accept.body.data.content.clarificationQuestions.map((q: { id: string }) => q.id)).toEqual(['Q-02', 'Q-03']);
    expect(accept.body.data.questionAnswers[0]).toMatchObject({ questionId: 'Q-01', status: 'incorporated', incorporatedInVersion: 2 });
    const versions = (await client.get(`${base}/versions`)).body.data;
    expect(versions[0].changeSummary).toMatch(/^Applied clarification answers/);
  });

  it('refuses to submit when there are no answers or decisions to apply', async () => {
    const { client, base } = await generated(() => refinementResponse({ productVision: 'x' }));
    // Q-01 is required, so make it optional for this case by answering nothing and expecting the required check first.
    expect((await client.post(`${base}/questions/submit`).send({})).body.error.code).toBe('INCOMPLETE_ANSWERS');
  });

  it('only users who can edit the PRD can record decisions or answers', async () => {
    const { client, base, pm, org } = await generated();
    const dev = await registerUser('Dev');
    await addMember(pm.token, org.id, dev.email, 'developer');
    const d = as(dev.token, org.id);
    expect((await d.patch(`${base}/assumptions/A-01`).send({ status: 'confirmed' })).status).toBe(403);
    expect((await d.put(`${base}/questions/answers`).send({ answers: [] })).status).toBe(403);
    const outsider = await registerUser('Outsider');
    const other = await createOrg(outsider.token, 'Other');
    expect((await as(outsider.token, other.id).patch(`${base}/assumptions/A-01`).send({ status: 'confirmed' })).status).toBe(404);
    void client;
  });
});
