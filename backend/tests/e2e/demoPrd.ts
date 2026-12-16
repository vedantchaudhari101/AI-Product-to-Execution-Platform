import type { PrdContent } from '../../src/modules/ai/prd.schema';

/** A realistic demo PRD for browser walkthroughs and screenshots (test-only). */
const brief = { source: 'user_brief' as const, sourceRef: '' };
const doc = { source: 'uploaded_document' as const, sourceRef: 'fooddash-requirements.docx' };
const ai = { source: 'ai_assumption' as const, sourceRef: '' };

export const demoPrd: PrdContent = {
  productName: 'FoodDash',
  executiveSummary:
    'FoodDash is a web-first food delivery platform that connects urban customers with partner restaurants in a single launch city. Customers browse menus, order, pay online and track their delivery live; restaurants receive and manage orders from a lightweight dashboard.\n\nThe MVP targets a 10-week build with a team of six engineers, prioritising the ordering and payment flow end to end over loyalty and marketing features.',
  productVision: 'The fastest, most transparent way to get food from your favourite neighbourhood restaurants.',
  problemStatement:
    'Ordering from local restaurants is fragmented across phone calls and third-party apps that charge high commissions. Customers have no reliable view of when food will arrive, and restaurants lack a simple tool to manage incoming online orders.',
  goals: [
    { id: 'G-01', goal: 'Launch an MVP in one city within 10 weeks', successMetric: 'Production launch by 1 March 2027', ...brief },
    { id: 'G-02', goal: 'Support the full order flow from browsing to delivery tracking', successMetric: 'End-to-end order completion without support intervention', ...doc },
    { id: 'G-03', goal: 'Onboard partner restaurants quickly', successMetric: 'Target onboarding time to be confirmed', ...ai },
  ],
  targetAudience: ['Urban customers ordering food online', 'Partner restaurant owners and staff', 'Delivery riders'],
  personas: [
    { id: 'PER-01', name: 'Priya', role: 'Busy professional (customer)', description: 'Orders dinner three or four times a week from her phone and wants to know exactly when food will arrive.', goals: ['Order in under two minutes', 'Track delivery live'], painPoints: ['Unclear delivery times', 'Hidden fees at checkout'], ...doc },
    { id: 'PER-02', name: 'Arjun', role: 'Restaurant owner', description: 'Runs a 40-cover restaurant and wants online orders without paying high marketplace commissions.', goals: ['See and accept orders quickly', 'Keep the menu up to date'], painPoints: ['Missed phone orders during rush hour'], ...ai },
  ],
  scope: {
    summary: 'The MVP covers customer accounts, restaurant listings and menus, cart and checkout with online payment, order management for restaurants and live order tracking for customers, in one launch city on the web.',
    inScope: [
      { id: 'SC-01', feature: 'Customer accounts', description: 'Registration, login and saved addresses.', priority: 'must', ...brief },
      { id: 'SC-02', feature: 'Restaurant discovery', description: 'Listings with cuisine, rating and delivery estimate.', priority: 'must', ...brief },
      { id: 'SC-03', feature: 'Cart and checkout', description: 'Cart, delivery address and online payment.', priority: 'must', ...brief },
      { id: 'SC-04', feature: 'Order tracking', description: 'Live order status from accepted to delivered.', priority: 'must', ...doc },
      { id: 'SC-05', feature: 'Restaurant dashboard', description: 'Accept, prepare and hand over orders; edit menu.', priority: 'should', ...doc },
    ],
    outOfScope: [
      { feature: 'Native iOS and Android apps', reason: 'Web-first for the MVP; responsive web covers mobile users.', ...ai },
      { feature: 'Loyalty and promotions', reason: 'Not needed to validate the core ordering flow.', ...doc },
    ],
  },
  userJourneys: [
    { id: 'UJ-01', title: 'Order dinner and track it', personaId: 'PER-01', steps: ['Opens FoodDash and sees nearby restaurants', 'Picks a restaurant and adds dishes to the cart', 'Pays online at checkout', 'Follows live status until the rider arrives'], outcome: 'Food arrives and the order is marked delivered.' },
    { id: 'UJ-02', title: 'Accept and prepare an order', personaId: 'PER-02', steps: ['Receives a new-order alert on the dashboard', 'Accepts the order and sets a preparation time', 'Marks the order ready for pickup'], outcome: 'The rider collects the order on time.' },
  ],
  functionalRequirements: [
    { id: 'FR-001', title: 'Customer registration and login', description: 'Customers create an account with email or phone and log in securely.', priority: 'must', module: 'Accounts', acceptanceCriteria: ['A customer can register with a unique email', 'Duplicate emails are rejected with a clear message', 'A registered customer can log in and out'], relatedStoryIds: ['US-001'], ...brief },
    { id: 'FR-002', title: 'Restaurant listing', description: 'Customers browse restaurants that deliver to their address, with cuisine, rating and estimated delivery time.', priority: 'must', module: 'Discovery', acceptanceCriteria: ['Only restaurants delivering to the address are shown', 'Each listing shows cuisine, rating and delivery estimate'], relatedStoryIds: ['US-002'], ...brief },
    { id: 'FR-003', title: 'Menu and cart', description: 'Customers view a menu, add items with quantities and see a running total including fees.', priority: 'must', module: 'Ordering', acceptanceCriteria: ['Items can be added, removed and changed in quantity', 'The total includes delivery fee and taxes'], relatedStoryIds: ['US-003'], ...brief },
    { id: 'FR-004', title: 'Online payment', description: 'Customers pay at checkout through a third-party payment gateway.', priority: 'must', module: 'Payments', acceptanceCriteria: ['A successful payment confirms the order', 'A failed payment leaves the cart intact and shows the reason'], relatedStoryIds: ['US-004'], ...doc },
    { id: 'FR-005', title: 'Live order tracking', description: 'Customers see order status changes in near real time from acceptance to delivery.', priority: 'must', module: 'Tracking', acceptanceCriteria: ['Status updates appear without a page reload', 'The customer is notified when the order is out for delivery'], relatedStoryIds: ['US-005'], ...doc },
    { id: 'FR-006', title: 'Restaurant order management', description: 'Restaurants accept or decline new orders and update preparation status.', priority: 'should', module: 'Restaurant dashboard', acceptanceCriteria: ['New orders appear within seconds', 'Declining an order requires a reason and refunds the customer'], relatedStoryIds: ['US-006'], ...doc },
  ],
  nonFunctionalRequirements: [
    { id: 'NFR-001', category: 'security', title: 'Payment data handled by a PCI-compliant provider', description: 'Card data never touches FoodDash servers; payments are tokenised by the gateway.', priority: 'must', isAssumption: false, acceptanceCriteria: ['No card numbers are stored or logged'], ...doc },
    { id: 'NFR-002', category: 'performance', title: 'Responsive browsing', description: 'Restaurant listings load quickly on mobile networks. Target to be confirmed.', priority: 'should', isAssumption: true, acceptanceCriteria: [], ...ai },
    { id: 'NFR-003', category: 'availability', title: 'Ordering available during peak hours', description: 'The ordering flow stays available during lunch and dinner peaks.', priority: 'must', isAssumption: true, acceptanceCriteria: [], ...ai },
  ],
  epics: [
    { id: 'EP-01', title: 'Accounts', description: 'Customer registration, login and profile.', businessValue: 'Lets customers order and reorder quickly.' },
    { id: 'EP-02', title: 'Ordering and payment', description: 'Discovery, cart and checkout.', businessValue: 'The core revenue flow.' },
    { id: 'EP-03', title: 'Fulfilment', description: 'Tracking and restaurant order management.', businessValue: 'Builds trust through transparency.' },
  ],
  userStories: [
    { id: 'US-001', title: 'Register an account', description: 'As a customer, I want to register with my email, so that I can place and track orders.', priority: 'must', epicId: 'EP-01', acceptanceCriteria: ['Given a new email, when I submit the form, then my account is created', 'Given an existing email, then I see an error'], ...brief },
    { id: 'US-002', title: 'Browse nearby restaurants', description: 'As a customer, I want to see restaurants that deliver to me, so that I can choose where to order.', priority: 'must', epicId: 'EP-02', acceptanceCriteria: ['Given my address, I only see restaurants that deliver there'], ...brief },
    { id: 'US-003', title: 'Build a cart', description: 'As a customer, I want to add dishes to a cart, so that I can order several items at once.', priority: 'must', epicId: 'EP-02', acceptanceCriteria: ['I can change quantities', 'The total updates immediately'], ...brief },
    { id: 'US-004', title: 'Pay online', description: 'As a customer, I want to pay online at checkout, so that I do not need cash on delivery.', priority: 'must', epicId: 'EP-02', acceptanceCriteria: ['Given a successful payment, the order is confirmed', 'Given a failure, my cart is kept'], ...doc },
    { id: 'US-005', title: 'Track my order', description: 'As a customer, I want to see live order status, so that I know when my food will arrive.', priority: 'must', epicId: 'EP-03', acceptanceCriteria: ['Status changes appear without reloading'], ...doc },
    { id: 'US-006', title: 'Accept incoming orders', description: 'As a restaurant owner, I want to accept or decline new orders, so that I only take what I can prepare.', priority: 'should', epicId: 'EP-03', acceptanceCriteria: ['New orders raise an alert', 'Declining requires a reason'], ...doc },
  ],
  businessRules: [
    { id: 'BR-01', rule: 'An order contains items from exactly one restaurant.', rationale: 'Keeps fulfilment and delivery simple.', ...doc },
    { id: 'BR-02', rule: 'Orders declined by a restaurant are refunded in full automatically.', rationale: 'Protects customer trust.', ...ai },
  ],
  technicalConstraints: [
    { id: 'TC-01', constraint: 'Team of six engineers for ten weeks.', impact: 'Limits the MVP to web and one city.', ...brief },
    { id: 'TC-02', constraint: 'Payments must go through a third-party gateway.', impact: 'Integration effort; no card data stored.', ...doc },
  ],
  externalDependencies: [
    { id: 'DEP-01', name: 'Payment gateway', type: 'third_party_service', purpose: 'Card and UPI payments, refunds.', ...doc },
    { id: 'DEP-02', name: 'Maps and geocoding API', type: 'api', purpose: 'Address lookup and delivery radius checks.', ...ai },
  ],
  assumptions: [
    { id: 'A-01', statement: 'Customers must register before placing an order.', category: 'product', rationale: 'Order history and tracking need an account.', impactIfWrong: 'Guest checkout would need to be designed.' },
    { id: 'A-02', statement: 'Restaurants use their own delivery riders for the MVP.', category: 'operational', rationale: 'Avoids building rider logistics in 10 weeks.', impactIfWrong: 'A rider app and dispatch would be required.' },
    { id: 'A-03', statement: 'The launch city has fewer than 200 partner restaurants at launch.', category: 'business', rationale: 'Sizes onboarding and support.', impactIfWrong: 'Self-serve onboarding becomes a must-have.' },
    { id: 'A-04', statement: 'A hosted payment page is acceptable for checkout.', category: 'technical', rationale: 'Reduces PCI scope.', impactIfWrong: 'An embedded payment form would add compliance work.' },
  ],
  clarificationQuestions: [
    { id: 'Q-01', question: 'Which payment provider should we integrate first?', context: 'Determines integration effort and supported methods (cards, UPI, wallets).', type: 'single_choice', options: ['Razorpay', 'Stripe', 'No preference'], required: true, relatedSection: 'externalDependencies' },
    { id: 'Q-02', question: 'Which payment methods must be supported at launch?', context: '', type: 'multiple_choice', options: ['Cards', 'UPI', 'Wallets', 'Cash on delivery'], required: true, relatedSection: 'functionalRequirements' },
    { id: 'Q-03', question: 'Who handles deliveries in the launch city?', context: 'Affects whether a rider app is in scope.', type: 'free_text', options: [], required: false, relatedSection: 'scope' },
  ],
  risks: [
    { id: 'R-01', risk: 'Restaurant onboarding is slower than planned.', likelihood: 'medium', impact: 'high', mitigation: 'Prepare an onboarding checklist and a self-serve menu import.' },
    { id: 'R-02', risk: 'Payment gateway approval takes several weeks.', likelihood: 'medium', impact: 'medium', mitigation: 'Start merchant onboarding in week one.' },
  ],
  mvpRecommendations: {
    summary: 'Ship the complete customer ordering flow and basic restaurant order management first. Defer loyalty, promotions and native apps until the core flow is validated in the launch city.',
    recommendations: [
      { id: 'MVP-01', recommendation: 'Launch in one city with web only', rationale: 'Fits the 10-week, six-engineer constraint.', relatedIds: ['TC-01', 'SC-01'] },
      { id: 'MVP-02', recommendation: 'Use the gateway’s hosted checkout', rationale: 'Minimises PCI scope and build time.', relatedIds: ['NFR-001', 'DEP-01'] },
    ],
  },
};
