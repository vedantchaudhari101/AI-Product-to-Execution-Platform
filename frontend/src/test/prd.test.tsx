import { render, screen, fireEvent, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { PrdDocumentView } from '@/components/workspace/PrdDocumentView';
import { AssumptionCheckbox, AssumptionsPanel } from '@/components/workspace/AssumptionsPanel';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DiffView } from '@/components/workspace/DiffView';
import { DOC_SECTIONS } from '@/components/workspace/meta';
import { validateFile, formatBytes } from '@/components/documents/DocumentUploader';
import { registerSchema } from '@/pages/RegisterPage';
import type { Prd, PrdContent, PrdDiff } from '@/api/types';

const wrap = (ui: ReactNode) => render(<TooltipProvider>{ui}</TooltipProvider>);
const src = { source: 'user_brief' as const, sourceRef: '' };

const content: PrdContent = {
  productName: 'FoodDash',
  executiveSummary: 'Food delivery MVP for local restaurants.',
  productVision: 'The easiest way to order locally.',
  problemStatement: 'Ordering is fragmented.',
  goals: [{ id: 'G-01', goal: 'Launch in 10 weeks', successMetric: 'Live by March', ...src }],
  targetAudience: ['Urban customers'],
  personas: [{ id: 'PER-01', name: 'Priya', role: 'Customer', description: 'Orders dinner on weekdays.', goals: [], painPoints: [], source: 'ai_assumption', sourceRef: '' }],
  scope: { summary: 'One city.' },
  userJourneys: [
    {
      id: 'UJ-01', title: 'Place an order', personaId: 'PER-01', goal: 'Eat without cooking', trigger: 'Gets home late',
      steps: [
        { action: 'Browse restaurants', systemResponse: 'Shows nearby restaurants', decision: '' },
        { action: 'Pay at checkout', systemResponse: 'Confirms the order', decision: 'Card or UPI' },
      ],
      outcome: 'Order placed',
      scenarios: [
        { type: 'failure', atStep: 2, trigger: 'Payment declined', handling: 'Cart is kept and the reason is shown' },
        { type: 'alternative', atStep: 0, trigger: 'Uses a saved address', handling: 'Skips address entry' },
      ],
      relatedRequirementIds: ['FR-001'],
      ...src,
    },
  ],
  workflows: [
    {
      id: 'WF-01', name: 'Order acceptance', description: 'Restaurant handles a paid order.', trigger: 'Order paid', actors: ['Restaurant', 'System'],
      steps: [
        { id: 'S1', type: 'start', label: 'Order paid', actor: 'System', next: [{ to: 'S2', condition: '' }] },
        { id: 'S2', type: 'decision', label: 'Restaurant accepts?', actor: 'Restaurant', next: [{ to: 'S3', condition: 'Accepted' }, { to: 'S4', condition: 'Declined' }] },
        { id: 'S3', type: 'end', label: 'Preparation starts', actor: 'Restaurant', next: [] },
        { id: 'S4', type: 'end', label: 'Customer refunded', actor: 'System', next: [] },
      ],
      relatedJourneyIds: ['UJ-01'],
      ...src,
    },
  ],
  functionalRequirements: [
    { id: 'FR-001', title: 'Register', description: 'Users register', priority: 'must', module: 'Accounts', acceptanceCriteria: ['Account is created'], relatedStoryIds: ['US-001'], source: 'uploaded_document', sourceRef: 'spec.pdf' },
  ],
  nonFunctionalRequirements: [{ id: 'NFR-001', category: 'security', title: 'Secure', description: 'Secure payments', priority: 'must', isAssumption: true, acceptanceCriteria: [], ...src }],
  epics: [{ id: 'EP-01', title: 'Accounts', description: 'Auth', businessValue: 'Enables ordering' }],
  userStories: [{ id: 'US-001', title: 'Sign up', description: 'As a customer, I want to sign up, so that I can order.', priority: 'must', epicId: 'EP-01', acceptanceCriteria: ['Account is created'], ...src }],
  businessRules: [{ id: 'BR-01', rule: 'One restaurant per order', rationale: '', ...src }],
  technicalConstraints: [],
  externalDependencies: [{ id: 'DEP-01', name: 'Stripe', type: 'third_party_service', purpose: 'Payments', source: 'clarification_answer', sourceRef: 'Q-01' }],
  assumptions: [
    { id: 'A-01', statement: 'Customers must register before ordering.', category: 'product', scopeBoundary: 'none', rationale: '', impactIfWrong: '' },
    { id: 'A-02', statement: 'Payments use a third-party gateway.', category: 'technical', scopeBoundary: 'none', rationale: '', impactIfWrong: '' },
    { id: 'A-03', statement: 'Online ordering is in scope for this release.', category: 'scope', scopeBoundary: 'in', rationale: 'Stated in the brief.', impactIfWrong: '' },
    { id: 'A-04', statement: 'Native apps are out of scope for this release.', category: 'scope', scopeBoundary: 'out', rationale: 'Web first.', impactIfWrong: '' },
  ],
  clarificationQuestions: [{ id: 'Q-01', question: 'Which payment provider?', context: '', type: 'single_choice', options: ['Stripe', 'Razorpay'], required: true, relatedSection: '' }],
  risks: [{ id: 'R-01', risk: 'Slow onboarding', likelihood: 'medium', impact: 'high', mitigation: 'Self-serve form' }],
  mvpRecommendations: { summary: 'Ship ordering first.', recommendations: [] },
};

describe('PRD document view', () => {
  it('renders all 20 sections with anchors in order', () => {
    const { container } = wrap(<PrdDocumentView content={content} />);
    const sections = container.querySelectorAll('section[data-prd-section]');
    expect(sections).toHaveLength(20);
    expect(Array.from(sections, (s) => s.id)).toEqual(DOC_SECTIONS.map((s) => s.id));
    expect(screen.getByText('Food delivery MVP for local restaurants.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Clarification questions/ })).toBeInTheDocument();
  });

  it('labels where information came from', () => {
    wrap(<PrdDocumentView content={content} />);
    expect(screen.getAllByText('From brief').length).toBeGreaterThan(0);
    expect(screen.getByText('Target to confirm')).toBeInTheDocument();
  });

  it('shows pending, confirmed and rejected assumption states and answered questions', () => {
    wrap(
      <PrdDocumentView
        content={content}
        reviews={[{ assumptionId: 'A-02', statement: content.assumptions[1].statement, status: 'rejected', note: 'We process cards ourselves', updatedAt: '' }]}
        answers={[{ questionId: 'Q-01', question: 'Which payment provider?', answer: '', selectedOptions: ['Stripe'], status: 'answered', incorporatedInVersion: null, updatedAt: '' }]}
      />,
    );
    const section = document.getElementById('assumptions')!;
    expect(within(section).getAllByText('Pending review')).toHaveLength(3);
    expect(within(section).getByText('In scope for this release')).toBeInTheDocument();
    expect(within(section).getAllByText('Out of scope')).toHaveLength(2); // group heading + chip
    expect(within(document.getElementById('scope')!).getByText(/1 in scope · 1 out of scope/)).toBeInTheDocument();
    expect(within(section).getByText('Rejected')).toBeInTheDocument();
    expect(within(section).getByText(/We process cards ourselves/)).toBeInTheDocument();
    expect(within(document.getElementById('clarificationQuestions')!).getByText(/Stripe/)).toBeInTheDocument();
  });

  it('collapses a section from its heading', () => {
    const onToggle = vi.fn();
    wrap(<PrdDocumentView content={content} collapsed={new Set(['risks'])} onToggle={onToggle} />);
    expect(screen.queryByText('Self-serve form')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Risks and challenges/ }));
    expect(onToggle).toHaveBeenCalledWith('risks');
  });
});

describe('user journeys and workflows', () => {
  it('shows journey steps, decision points, failure and alternative branches, and the outcome', () => {
    wrap(<PrdDocumentView content={content} />);
    const section = within(document.getElementById('userJourneys')!);
    expect(section.getByText('Browse restaurants')).toBeInTheDocument();
    expect(section.getByText('Shows nearby restaurants')).toBeInTheDocument();
    expect(section.getByText('Decision: Card or UPI')).toBeInTheDocument();
    expect(section.getByText('Payment declined')).toBeInTheDocument();
    expect(section.getByText('Failure')).toBeInTheDocument();
    expect(section.getByText('Uses a saved address')).toBeInTheDocument();
    expect(section.getByText('Order placed')).toBeInTheDocument();
    expect(section.getByText('Priya')).toBeInTheDocument();
  });

  it('draws each workflow step with its type and describes branches for screen readers', () => {
    wrap(<PrdDocumentView content={content} />);
    const section = within(document.getElementById('workflows')!);
    expect(section.getByText('Restaurant accepts?')).toBeInTheDocument();
    expect(section.getByText(/Decision · S2/)).toBeInTheDocument();
    expect(section.getByText(/Next: Accepted: S3 Preparation starts; Declined: S4 Customer refunded/)).toBeInTheDocument();
  });
});

describe('assumptions panel', () => {
  it('groups scope assumptions and filters by status', () => {
    const prd = {
      content,
      approvalStatus: 'draft',
      assumptionReviews: [{ assumptionId: 'A-03', statement: content.assumptions[2].statement, status: 'confirmed', note: '', updatedAt: '1' }],
      reviewSummary: { assumptions: { total: 4, confirmed: 1, rejected: 0, pending: 3 }, questions: { total: 0, required: 0, answered: 0, requiredAnswered: 0 } },
    } as unknown as Prd;
    const qc = new QueryClient();
    render(<QueryClientProvider client={qc}><TooltipProvider><AssumptionsPanel projectId="p1" prd={prd} canEdit /></TooltipProvider></QueryClientProvider>);
    expect(screen.getByRole('region', { name: 'In scope for this release' })).toHaveTextContent('Online ordering is in scope');
    expect(screen.getByRole('region', { name: 'Out of scope' })).toHaveTextContent('Native apps');
    expect(screen.getByText('3 left to review')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /confirmed/i }));
    expect(screen.queryByText('Native apps are out of scope for this release.')).not.toBeInTheDocument();
    expect(screen.getByText('Online ordering is in scope for this release.')).toBeInTheDocument();
  });
});

describe('assumption checkbox', () => {
  it('checks to confirm, unchecks to reject, and never treats pending as confirmed', () => {
    const onChange = vi.fn();
    const { rerender } = render(<AssumptionCheckbox status="pending" onChange={onChange} label="x" />);
    const box = screen.getByRole('checkbox');
    expect(box).toHaveAttribute('aria-checked', 'false');
    expect(box).toHaveAttribute('data-status', 'pending');
    fireEvent.click(box);
    expect(onChange).toHaveBeenLastCalledWith('confirmed');
    rerender(<AssumptionCheckbox status="confirmed" onChange={onChange} label="x" />);
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenLastCalledWith('rejected');
  });
});

describe('diff view', () => {
  it('shows added, removed and changed items per section and lists preserved sections', () => {
    const diff: PrdDiff = {
      changedSections: ['functionalRequirements'],
      totals: { added: 1, removed: 1, modified: 1 },
      sections: [
        {
          key: 'functionalRequirements', title: 'Functional requirements', changed: true, kind: 'list', counts: { added: 1, removed: 1, modified: 1 },
          items: [
            { id: 'FR-003', label: 'Refund requests', change: 'added', after: { title: 'Refund requests' } },
            { id: 'FR-002', label: 'Old feature', change: 'removed', before: { title: 'Old feature' } },
            { id: 'FR-001', label: 'Register', change: 'modified', fields: ['title'], before: { title: 'Register' }, after: { title: 'Sign up' } },
          ],
        },
        { key: 'risks', title: 'Risks and challenges', changed: false, kind: 'list', counts: { added: 0, removed: 0, modified: 0 }, items: [] },
      ],
    };
    render(<DiffView diff={diff} descriptions={{ functionalRequirements: 'Added refunds' }} />);
    expect(screen.getAllByText('Refund requests').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Old feature').length).toBeGreaterThan(0);
    expect(screen.getByText('Sign up')).toBeInTheDocument();
    expect(screen.getAllByText('+1 added')).toHaveLength(2);
    expect(screen.getByText('Added refunds')).toBeInTheDocument();
    expect(screen.getByText(/Unchanged and preserved: Risks and challenges/)).toBeInTheDocument();
  });
});

describe('document upload validation', () => {
  const file = (name: string, size: number) => new File([new Uint8Array(size)], name);
  it('accepts PDF, DOCX and DOC within the size limit', () => {
    expect(validateFile(file('spec.pdf', 100))).toBeNull();
    expect(validateFile(file('Spec.DOCX', 100))).toBeNull();
    expect(validateFile(file('legacy.doc', 100))).toBeNull();
  });
  it('rejects other types, empty files and files over 10 MB', () => {
    expect(validateFile(file('notes.txt', 10))).toMatch(/not supported/);
    expect(validateFile(file('spec.pdf', 0))).toMatch(/empty/);
    expect(validateFile(file('big.pdf', 11 * 1024 * 1024))).toMatch(/limit is 10 MB/);
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('helpers', () => {
  it('validates registration input like the backend', () => {
    expect(registerSchema.safeParse({ name: 'Ada', email: 'ada@example.com', password: 'Password1' }).success).toBe(true);
    expect(registerSchema.safeParse({ name: 'Ada', email: 'ada@example.com', password: 'password' }).success).toBe(false);
  });
});
