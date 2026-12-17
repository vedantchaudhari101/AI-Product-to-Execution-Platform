import type { PrdContent } from '../src/modules/ai/prd.schema';
import type { PrdContentV1 } from '../src/modules/ai/prd.legacy';
import type { LLMProvider, StructuredGenerationRequest } from '../src/modules/ai/provider';
import { LLMError } from '../src/modules/ai/provider';
import type { RefinementOutput } from '../src/modules/ai/prdRefinement';

const brief = { source: 'user_brief' as const, sourceRef: '' };
const assumed = { source: 'ai_assumption' as const, sourceRef: '' };

/** A small but complete v2 PRD covering every section. */
export const validPrd: PrdContent = {
  productName: 'FoodDash',
  executiveSummary: 'FoodDash is a food delivery application connecting urban customers with local restaurants, with ordering, payment and live tracking.',
  productVision: 'The easiest way to order from the restaurants in your neighbourhood.',
  problemStatement: 'Customers cannot easily order from local restaurants with reliable tracking.',
  goals: [
    { id: 'G-01', goal: 'Launch an MVP in 10 weeks', successMetric: 'MVP live by the deadline', ...brief },
    { id: 'G-02', goal: 'Support end-to-end ordering and payment', successMetric: '', ...brief },
  ],
  targetAudience: ['Urban customers ordering food', 'Restaurant owners'],
  personas: [
    {
      id: 'PER-01',
      name: 'Priya',
      role: 'Customer',
      description: 'Busy professional who orders dinner on weekdays.',
      goals: ['Order quickly'],
      painPoints: ['No visibility into delivery time'],
      ...assumed,
    },
  ],
  scope: {
    summary: 'Customer ordering, restaurant listings, payments and tracking in a single city.',
    inScope: [{ id: 'SC-01', feature: 'Ordering', description: 'Cart and checkout.', priority: 'must', ...brief }],
    outOfScope: [{ feature: 'Native mobile apps', reason: 'Web first for v1', ...assumed }],
  },
  userJourneys: [
    {
      id: 'UJ-01',
      title: 'Place an order',
      personaId: 'PER-01',
      goal: 'Get dinner delivered quickly',
      trigger: 'Hungry after work',
      steps: [
        { action: 'Browse restaurants', systemResponse: 'Shows restaurants that deliver to the address', decision: '' },
        { action: 'Add items', systemResponse: 'Updates the cart total', decision: '' },
        { action: 'Pay', systemResponse: 'Confirms the order', decision: 'Card or UPI' },
      ],
      outcome: 'Order is placed',
      scenarios: [{ type: 'failure', atStep: 3, trigger: 'Payment declined', handling: 'Cart is kept and the reason is shown' }],
      relatedRequirementIds: ['FR-001'],
      ...assumed,
    },
  ],
  workflows: [
    {
      id: 'WF-01',
      name: 'Order acceptance',
      description: 'How a restaurant handles a new order.',
      trigger: 'Customer pays for an order',
      actors: ['Restaurant', 'System'],
      steps: [
        { id: 'S1', type: 'start', label: 'Order paid', actor: 'System', next: [{ to: 'S2', condition: '' }] },
        { id: 'S2', type: 'decision', label: 'Restaurant accepts?', actor: 'Restaurant', next: [{ to: 'S3', condition: 'Accepted' }, { to: 'S4', condition: 'Declined' }] },
        { id: 'S3', type: 'end', label: 'Preparation starts', actor: 'Restaurant', next: [] },
        { id: 'S4', type: 'end', label: 'Customer refunded', actor: 'System', next: [] },
      ],
      relatedJourneyIds: ['UJ-01'],
      ...assumed,
    },
  ],
  functionalRequirements: [
    {
      id: 'FR-001',
      title: 'Customer registration',
      description: 'Customers can register with email.',
      priority: 'must',
      module: 'Accounts',
      acceptanceCriteria: ['Valid details create an account', 'Duplicate emails are rejected'],
      relatedStoryIds: ['US-001'],
      ...brief,
    },
    {
      id: 'FR-002',
      title: 'Restaurant listing',
      description: 'Customers can browse restaurants.',
      priority: 'must',
      module: 'Catalog',
      acceptanceCriteria: ['Restaurants show name and cuisine'],
      relatedStoryIds: ['US-002'],
      ...brief,
    },
  ],
  nonFunctionalRequirements: [
    { id: 'NFR-001', category: 'security', title: 'Secure payments', description: 'Card data is handled by a PCI-compliant provider.', priority: 'must', isAssumption: false, acceptanceCriteria: [], ...brief },
    { id: 'NFR-002', category: 'performance', title: 'Responsive browsing', description: 'Listing pages load quickly; target to be confirmed.', priority: 'should', isAssumption: true, acceptanceCriteria: [], ...assumed },
  ],
  epics: [
    { id: 'EP-01', title: 'Accounts', description: 'Registration and login.', businessValue: 'Lets customers order.' },
    { id: 'EP-02', title: 'Ordering', description: 'Browse, cart and checkout.', businessValue: 'Core revenue flow.' },
  ],
  userStories: [
    {
      id: 'US-001',
      title: 'Register',
      description: 'As a customer, I want to register, so that I can place orders.',
      priority: 'must',
      epicId: 'EP-01',
      acceptanceCriteria: ['Given valid details, an account is created', 'Duplicate emails are rejected'],
      ...brief,
    },
    {
      id: 'US-002',
      title: 'Browse restaurants',
      description: 'As a customer, I want to browse restaurants, so that I can choose where to order.',
      priority: 'must',
      epicId: 'EP-02',
      acceptanceCriteria: ['Restaurants are listed with name and cuisine'],
      ...brief,
    },
  ],
  businessRules: [{ id: 'BR-01', rule: 'An order belongs to exactly one restaurant.', rationale: 'Simplifies fulfilment.', ...assumed }],
  technicalConstraints: [{ id: 'TC-01', constraint: 'Team of 6 developers for 10 weeks.', impact: 'Limits MVP scope.', ...brief }],
  externalDependencies: [{ id: 'DEP-01', name: 'Payment gateway', type: 'third_party_service', purpose: 'Card payments', ...assumed }],
  assumptions: [
    { id: 'A-01', statement: 'Customers must register before placing an order.', category: 'product', rationale: 'Needed for order history.', impactIfWrong: 'Guest checkout would be required.' },
    { id: 'A-02', statement: 'A third-party payment gateway will be used.', category: 'technical', rationale: 'Avoids PCI scope.', impactIfWrong: 'Major compliance work.' },
  ],
  clarificationQuestions: [
    { id: 'Q-01', question: 'Which payment provider is preferred?', context: 'Affects integration work.', type: 'single_choice', options: ['Stripe', 'Razorpay', 'No preference'], required: true, relatedSection: 'externalDependencies' },
    { id: 'Q-02', question: 'Which platforms must be supported at launch?', context: '', type: 'multiple_choice', options: ['Web', 'iOS', 'Android'], required: false, relatedSection: 'scope' },
    { id: 'Q-03', question: 'Is there an existing brand guide?', context: '', type: 'free_text', options: [], required: false, relatedSection: '' },
  ],
  risks: [{ id: 'R-01', risk: 'Restaurant onboarding is slow.', likelihood: 'medium', impact: 'high', mitigation: 'Self-serve onboarding form.' }],
  mvpRecommendations: {
    summary: 'Ship ordering and payments first; defer loyalty features.',
    recommendations: [{ id: 'MVP-01', recommendation: 'Launch in one city', rationale: 'Limits operations load.', relatedIds: ['SC-01'] }],
  },
};

/** The original Phase 1 (v1) shape, as stored by PRDs generated before the upgrade. */
export const legacyPrd: PrdContentV1 = {
  overview: {
    productName: 'FoodDash',
    summary: 'A food delivery application connecting customers with local restaurants.',
    problemStatement: 'Customers cannot easily order from local restaurants with reliable tracking.',
    targetAudience: ['Urban customers ordering food'],
    goals: ['Launch an MVP in 10 weeks'],
    assumptions: [
      { statement: 'Team of 6 developers is available for 10 weeks', origin: 'user_provided' },
      { statement: 'A third-party payment gateway will be used', origin: 'ai_inferred' },
    ],
  },
  functionalRequirements: [{ id: 'FR-001', title: 'Customer registration', description: 'Customers can register with email.', priority: 'must', module: 'Accounts' }],
  nonFunctionalRequirements: [{ id: 'NFR-001', category: 'security', title: 'Secure payments', description: 'PCI provider.', priority: 'must', isAssumption: false }],
  epics: [{ id: 'EP-01', title: 'Accounts', description: 'Registration and login.', businessValue: 'Lets customers order.' }],
  userStories: [
    { id: 'US-001', title: 'Register', description: 'As a customer, I want to register, so that I can order.', priority: 'must', epicId: 'EP-01', acceptanceCriteria: ['Account is created'] },
  ],
  constraintsAndAssumptions: {
    technicalAssumptions: [{ statement: 'Cloud hosting is available', origin: 'ai_inferred' }],
    productAssumptions: [],
    limitations: ['No native mobile apps in v1'],
    openQuestions: ['Which payment provider is preferred?'],
  },
};

const nullSections = (): RefinementOutput['updatedSections'] =>
  Object.fromEntries(Object.keys(validPrd).map((k) => [k, null])) as RefinementOutput['updatedSections'];

/** Builds a refinement response that changes only the given sections. */
export function refinementResponse(
  updated: Partial<PrdContent>,
  opts: { summary?: string; removals?: RefinementOutput['removals']; changes?: RefinementOutput['changes'] } = {},
): RefinementOutput {
  return {
    summary: opts.summary ?? 'Applied the requested change.',
    changes: opts.changes ?? Object.keys(updated).map((k) => ({ section: k as keyof PrdContent, description: `Updated ${k}` })),
    removals: opts.removals ?? [],
    updatedSections: { ...nullSections(), ...updated } as RefinementOutput['updatedSections'],
  };
}

const nextId = (ids: string[], prefix: string, width: number) =>
  `${prefix}-${String(Math.max(0, ...ids.map((i) => Number(i.split('-')[1]) || 0)) + 1).padStart(width, '0')}`;

/** A refinement that adds a refund module: one new FR, one new epic and one new story (next free IDs). */
export function addRefundsRefinement(base: PrdContent = validPrd): RefinementOutput {
  const fr = nextId(base.functionalRequirements.map((r) => r.id), 'FR', 3);
  const ep = nextId(base.epics.map((e) => e.id), 'EP', 2);
  const us = nextId(base.userStories.map((x) => x.id), 'US', 3);
  return refinementResponse(
    {
      functionalRequirements: [
        ...base.functionalRequirements,
        {
          id: fr,
          title: 'Refund requests',
          description: 'Customers can request a refund for a cancelled or incorrect order.',
          priority: 'should',
          module: 'Refunds',
          acceptanceCriteria: ['A refund request is linked to an order', 'The customer sees the refund status'],
          relatedStoryIds: [us],
          source: 'user_brief',
          sourceRef: 'Refinement request',
        },
      ],
      epics: [...base.epics, { id: ep, title: 'Refunds', description: 'Refund management.', businessValue: 'Builds customer trust.' }],
      userStories: [
        ...base.userStories,
        {
          id: us,
          title: 'Request a refund',
          description: 'As a customer, I want to request a refund, so that I get my money back for a wrong order.',
          priority: 'should',
          epicId: ep,
          acceptanceCriteria: ['Given a delivered order, I can request a refund within 24 hours'],
          source: 'user_brief',
          sourceRef: 'Refinement request',
        },
      ],
    },
    { summary: 'Added a refund management module.' },
  );
}

/** Test double for the LLM provider. Lets tests drive valid, invalid and failing responses. */
export class ScriptedProvider implements LLMProvider {
  readonly name = 'scripted-test';
  readonly model = 'test-model';
  calls: StructuredGenerationRequest[] = [];
  constructor(private respond: (req: StructuredGenerationRequest) => unknown | Promise<unknown>) {}
  async generateStructured(req: StructuredGenerationRequest) {
    this.calls.push(req);
    const data = await this.respond(req);
    return { data, provider: this.name, model: this.model };
  }
}

/** Answers generation requests with `prd` and refinement requests with `refine`. */
export const routedProvider = (prd: () => unknown, refine: (req: StructuredGenerationRequest) => unknown = () => addRefundsRefinement()) =>
  new ScriptedProvider((req) => (req.schemaName === 'PrdRefinement' ? refine(req) : prd()));

export const failingProvider = (code: ConstructorParameters<typeof LLMError>[0], msg: string) =>
  new ScriptedProvider(() => {
    throw new LLMError(code, msg);
  });
