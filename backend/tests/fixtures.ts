import type { PrdContent } from '../src/modules/ai/prd.schema';
import type { LLMProvider, StructuredGenerationRequest } from '../src/modules/ai/provider';
import { LLMError } from '../src/modules/ai/provider';

export const validPrd: PrdContent = {
  overview: {
    productName: 'FoodDash',
    summary: 'A food delivery application connecting customers with local restaurants.',
    problemStatement: 'Customers cannot easily order from local restaurants with reliable tracking.',
    targetAudience: ['Urban customers ordering food', 'Restaurant owners'],
    goals: ['Launch an MVP in 10 weeks', 'Support end-to-end ordering and payment'],
    assumptions: [
      { statement: 'Team of 6 developers is available for 10 weeks', origin: 'user_provided' },
      { statement: 'A third-party payment gateway will be used', origin: 'ai_inferred' },
    ],
  },
  functionalRequirements: [
    { id: 'FR-001', title: 'Customer registration', description: 'Customers can register with email.', priority: 'must', module: 'Accounts' },
    { id: 'FR-002', title: 'Restaurant listing', description: 'Customers can browse restaurants.', priority: 'must', module: 'Catalog' },
  ],
  nonFunctionalRequirements: [
    { id: 'NFR-001', category: 'security', title: 'Secure payments', description: 'Card data is handled by a PCI-compliant provider.', priority: 'must', isAssumption: false },
    { id: 'NFR-002', category: 'performance', title: 'Responsive browsing', description: 'Listing pages load quickly; target to be confirmed.', priority: 'should', isAssumption: true },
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
    },
    {
      id: 'US-002',
      title: 'Browse restaurants',
      description: 'As a customer, I want to browse restaurants, so that I can choose where to order.',
      priority: 'must',
      epicId: 'EP-02',
      acceptanceCriteria: ['Restaurants are listed with name and cuisine'],
    },
  ],
  constraintsAndAssumptions: {
    technicalAssumptions: [{ statement: 'Cloud hosting is available', origin: 'ai_inferred' }],
    productAssumptions: [{ statement: 'Launch in a single city first', origin: 'ai_inferred' }],
    limitations: ['No native mobile apps in v1'],
    openQuestions: ['Which payment provider is preferred?'],
  },
};

/** Test double for the LLM provider. Lets tests drive valid, invalid and failing responses. */
export class ScriptedProvider implements LLMProvider {
  readonly name = 'scripted-test';
  readonly model = 'test-model';
  calls: StructuredGenerationRequest[] = [];
  constructor(private respond: () => unknown | Promise<unknown>) {}
  async generateStructured(req: StructuredGenerationRequest) {
    this.calls.push(req);
    const data = await this.respond();
    return { data, provider: this.name, model: this.model };
  }
}

export const failingProvider = (code: ConstructorParameters<typeof LLMError>[0], msg: string) =>
  new ScriptedProvider(() => {
    throw new LLMError(code, msg);
  });
