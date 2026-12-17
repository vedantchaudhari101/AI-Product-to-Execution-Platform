import {
  AlertTriangle, BookOpen, Boxes, CheckSquare, Compass, Flag, HelpCircle, Layers, Lightbulb, ListChecks, Map, Plug, Rocket, Route,
  Scale, ScrollText, ShieldCheck, Target, Users, Workflow, Wrench, type LucideIcon,
} from 'lucide-react';
import type { PrdContent } from '@/api/types';

/** Document sections in reading order. `acceptanceCriteria` is a derived traceability view. */
export const DOC_SECTIONS = [
  { id: 'executiveSummary', title: 'Executive summary', icon: BookOpen },
  { id: 'productVision', title: 'Product vision', icon: Compass },
  { id: 'problemStatement', title: 'Problem statement', icon: Flag },
  { id: 'goals', title: 'Goals and objectives', icon: Target },
  { id: 'personas', title: 'Target audience and personas', icon: Users },
  { id: 'scope', title: 'Product scope', icon: Map },
  { id: 'scopeItems', title: 'In-scope and out-of-scope', icon: Boxes },
  { id: 'userJourneys', title: 'User journeys', icon: Route },
  { id: 'workflows', title: 'Workflows and decision points', icon: Workflow },
  { id: 'functionalRequirements', title: 'Functional requirements', icon: ListChecks },
  { id: 'nonFunctionalRequirements', title: 'Non-functional requirements', icon: ShieldCheck },
  { id: 'epics', title: 'Epics', icon: Layers },
  { id: 'userStories', title: 'User stories', icon: ScrollText },
  { id: 'acceptanceCriteria', title: 'Acceptance criteria', icon: CheckSquare },
  { id: 'businessRules', title: 'Business rules', icon: Scale },
  { id: 'technicalConstraints', title: 'Technical constraints', icon: Wrench },
  { id: 'externalDependencies', title: 'External dependencies', icon: Plug },
  { id: 'assumptions', title: 'Assumptions', icon: Lightbulb },
  { id: 'clarificationQuestions', title: 'Clarification questions', icon: HelpCircle },
  { id: 'risks', title: 'Risks and challenges', icon: AlertTriangle },
  { id: 'mvpRecommendations', title: 'MVP recommendations', icon: Rocket },
] as const satisfies readonly { id: string; title: string; icon: LucideIcon }[];

export type DocSectionId = (typeof DOC_SECTIONS)[number]['id'];

/** Item counts shown next to each section in the navigation. */
export function sectionCount(c: PrdContent, id: DocSectionId): number | null {
  switch (id) {
    case 'goals': return c.goals.length;
    case 'personas': return c.personas.length;
    case 'scopeItems': return c.scope.inScope.length + c.scope.outOfScope.length;
    case 'userJourneys': return c.userJourneys.length;
    case 'workflows': return c.workflows.length;
    case 'functionalRequirements': return c.functionalRequirements.length;
    case 'nonFunctionalRequirements': return c.nonFunctionalRequirements.length;
    case 'epics': return c.epics.length;
    case 'userStories': return c.userStories.length;
    case 'businessRules': return c.businessRules.length;
    case 'technicalConstraints': return c.technicalConstraints.length;
    case 'externalDependencies': return c.externalDependencies.length;
    case 'assumptions': return c.assumptions.length;
    case 'clarificationQuestions': return c.clarificationQuestions.length;
    case 'risks': return c.risks.length;
    case 'mvpRecommendations': return c.mvpRecommendations.recommendations.length;
    default: return null;
  }
}

/** Maps backend section keys (used in diffs) to document anchors. */
export function anchorFor(sectionKey: string): DocSectionId {
  if (sectionKey === 'targetAudience') return 'personas';
  if (sectionKey === 'productName') return 'executiveSummary';
  return (DOC_SECTIONS.find((s) => s.id === sectionKey)?.id ?? 'executiveSummary') as DocSectionId;
}

export const SECTION_LABELS: Record<string, string> = {
  productName: 'Product name',
  executiveSummary: 'Executive summary',
  productVision: 'Product vision',
  problemStatement: 'Problem statement',
  goals: 'Goals and objectives',
  targetAudience: 'Target audience',
  personas: 'User personas',
  scope: 'Product scope',
  userJourneys: 'User journeys',
  workflows: 'Workflows',
  functionalRequirements: 'Functional requirements',
  nonFunctionalRequirements: 'Non-functional requirements',
  epics: 'Epics',
  userStories: 'User stories',
  businessRules: 'Business rules',
  technicalConstraints: 'Technical constraints',
  externalDependencies: 'External dependencies',
  assumptions: 'Assumptions',
  clarificationQuestions: 'Clarification questions',
  risks: 'Risks',
  mvpRecommendations: 'MVP recommendations',
};

/** "acceptanceCriteria" -> "Acceptance criteria". */
export const humanize = (key: string) => {
  const s = key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').trim().toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const SUGGESTED_PROMPTS = [
  'Add a refund management module.',
  'Make the security requirements more detailed.',
  'Add an admin dashboard.',
  'Include subscription-based payments.',
  'Remove features that are outside the MVP scope.',
];

