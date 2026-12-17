import { render, screen, fireEvent } from '@testing-library/react';
import { PrdDocument } from '@/components/prd/PrdDocument';
import { nextId } from '@/components/prd/editors';
import { registerSchema } from '@/pages/RegisterPage';
import type { PrdContent } from '@/api/types';

const content: PrdContent = {
  overview: {
    productName: 'FoodDash',
    summary: 'Food delivery MVP',
    problemStatement: 'Ordering is fragmented',
    targetAudience: ['Urban customers'],
    goals: ['Launch in 10 weeks'],
    assumptions: [
      { statement: 'Team of 6', origin: 'user_provided' },
      { statement: 'Third-party payments', origin: 'ai_inferred' },
    ],
  },
  functionalRequirements: [{ id: 'FR-001', title: 'Register', description: 'Users register', priority: 'must', module: 'Accounts' }],
  nonFunctionalRequirements: [{ id: 'NFR-001', category: 'security', title: 'Secure', description: 'Secure payments', priority: 'must', isAssumption: false }],
  epics: [{ id: 'EP-01', title: 'Accounts', description: 'Auth', businessValue: 'Enables ordering' }],
  userStories: [
    { id: 'US-001', title: 'Sign up', description: 'As a customer, I want to sign up, so that I can order.', priority: 'must', epicId: 'EP-01', acceptanceCriteria: ['Account is created'] },
  ],
  constraintsAndAssumptions: { technicalAssumptions: [], productAssumptions: [], limitations: [], openQuestions: ['Which payment provider?'] },
};

describe('PrdDocument', () => {
  it('distinguishes user-provided information from AI assumptions', () => {
    render(<PrdDocument content={content} />);
    expect(screen.getByText('Food delivery MVP')).toBeInTheDocument();
    expect(screen.getByText('From brief')).toBeInTheDocument();
    expect(screen.getByText('AI assumption')).toBeInTheDocument();
  });

  it('edits fields through onChange in edit mode', () => {
    const onChange = vi.fn();
    render(<PrdDocument content={content} editing onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Summary'), { target: { value: 'New summary' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ overview: expect.objectContaining({ summary: 'New summary' }) }));
  });
});

describe('helpers', () => {
  it('generates the next sequential id', () => {
    expect(nextId(['FR-001', 'FR-009'], 'FR', 3)).toBe('FR-010');
    expect(nextId([], 'EP', 2)).toBe('EP-01');
  });

  it('validates registration input like the backend', () => {
    expect(registerSchema.safeParse({ name: 'Ada', email: 'ada@example.com', password: 'Password1' }).success).toBe(true);
    expect(registerSchema.safeParse({ name: 'Ada', email: 'ada@example.com', password: 'password' }).success).toBe(false);
  });
});
