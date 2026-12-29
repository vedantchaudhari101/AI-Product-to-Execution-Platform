import { fireEvent, render, screen } from '@testing-library/react';
import type { Project, PrdContent } from '@/api/types';
import { buildGraph } from '@/components/blueprint/engine';
import { glyphFor } from '@/components/blueprint/ProjectGlyph';
import { PlanTrack } from '@/components/blueprint/PlanTrack';
import { RecommendationsView } from '@/components/workspace/RecommendationsView';
import { TooltipProvider } from '@/components/ui/tooltip';
import { byUrgency, isStuck, openReviewItems, stageOf } from '@/lib/projectStage';

const project = (prd: Partial<Project['prd']>, id = 'p1') =>
  ({ id, name: id, prd: { generationStatus: 'not_started', approvalStatus: 'draft', currentVersion: 0, generationError: null, lastGeneratedAt: null, approvedAt: null, review: null, ...prd } }) as unknown as Project;

describe('background graph', () => {
  it('always flows forwards, so work can never loop', () => {
    for (const [w, h] of [[390, 844], [1600, 1000], [2560, 1440]]) {
      const { nodes, edges } = buildGraph(w, h);
      expect(edges.length).toBeGreaterThan(0);
      for (const e of edges) expect(nodes[e.b].x).toBeGreaterThan(nodes[e.a].x);
    }
  });
  it('is the same drawing every time for the same size', () => {
    expect(buildGraph(1200, 800)).toEqual(buildGraph(1200, 800));
  });
});

describe('plan stages', () => {
  const failed = project({ generationStatus: 'failed' }, 'failed');
  const review = project({ generationStatus: 'completed', review: { assumptions: 9, assumptionsConfirmed: 1, assumptionsRejected: 1, questions: 3, questionsAnswered: 1 } as Project['prd']['review'] }, 'review');
  const approved = project({ generationStatus: 'completed', approvalStatus: 'approved' }, 'approved');
  const brief = project({}, 'brief');

  it('places projects and counts what is left to review', () => {
    expect([brief, failed, review, approved].map(stageOf)).toEqual(['brief', 'drafting', 'review', 'approved']);
    expect(openReviewItems(review)).toEqual({ assumptions: 7, questions: 2 });
  });
  it('puts failures first and approved plans last', () => {
    expect([approved, brief, review, failed].sort(byUrgency).map((p) => p.id)).toEqual(['failed', 'review', 'brief', 'approved']);
  });
  it('does not call an approved plan stuck when a later regeneration failed', () => {
    expect(isStuck(project({ generationStatus: 'failed', approvalStatus: 'approved' }))).toBe(false);
  });
  it('describes the stage to screen readers', () => {
    render(<PlanTrack project={failed} />);
    expect(screen.getByRole('img', { name: 'Plan stage: Drafting, failed' })).toBeInTheDocument();
  });
});

it('gives a project the same glyph every time', () => {
  expect(glyphFor('abc123')).toEqual(glyphFor('abc123'));
});

it('links recommendations to the work they affect and hands them to the assistant', () => {
  const content = {
    functionalRequirements: [{ id: 'FR-001', title: 'Online payment', priority: 'must' }],
    userStories: [], nonFunctionalRequirements: [], epics: [], goals: [], risks: [], userJourneys: [], assumptions: [], workflows: [], personas: [],
    businessRules: [], technicalConstraints: [], externalDependencies: [], clarificationQuestions: [],
    mvpRecommendations: { summary: 'Ship ordering first.', recommendations: [{ id: 'MVP-01', recommendation: 'Use hosted checkout', rationale: 'Less scope', relatedIds: ['FR-001', 'FR-999'] }] },
  } as unknown as PrdContent;
  const onOpen = vi.fn();
  const onAsk = vi.fn();
  render(<TooltipProvider><RecommendationsView content={content} canAsk onOpen={onOpen} onAsk={onAsk} /></TooltipProvider>);
  fireEvent.click(screen.getByRole('button', { name: /FR-001/ }));
  expect(onOpen).toHaveBeenCalledWith('req-FR-001');
  expect(screen.getByRole('button', { name: /FR-999 Not in this version|FR-999/ })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Apply with AI' }));
  expect(onAsk).toHaveBeenCalledWith('Apply recommendation MVP-01 to the PRD: Use hosted checkout');
});
