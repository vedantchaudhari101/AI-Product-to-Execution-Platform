// Mirrors backend DTOs. Kept in one place so API changes surface as type errors.
export type Role = 'admin' | 'project_manager' | 'developer' | 'viewer';
export type Permission =
  | 'org:read' | 'org:update' | 'member:read' | 'member:manage'
  | 'project:read' | 'project:create' | 'project:update' | 'project:delete'
  | 'brief:write' | 'prd:read' | 'prd:generate' | 'prd:edit' | 'prd:approve';

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  authProviders: ('password' | 'google')[];
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  description: string;
  role: Role;
  permissions: Permission[];
  createdAt: string;
  memberCount?: number;
  projectCount?: number;
  joinCode?: string;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: Role;
  joinedAt?: string;
}

export type ProjectStatus = 'draft' | 'planning' | 'active' | 'completed' | 'archived';
export type GenerationStatus = 'not_started' | 'generating' | 'completed' | 'failed';
export type ApprovalStatus = 'draft' | 'approved';

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  targetDeadline: string | null;
  teamSize: number | null;
  owner: { id: string; name: string; email: string } | null;
  briefStatus: 'draft' | 'submitted' | 'missing';
  prd: {
    generationStatus: GenerationStatus;
    approvalStatus: ApprovalStatus;
    currentVersion: number;
    generationError: string | null;
    lastGeneratedAt: string | null;
    approvedAt: string | null;
    review: {
      functionalRequirements: number;
      userStories: number;
      assumptions: number;
      assumptionsConfirmed: number;
      assumptionsRejected: number;
      questions: number;
      questionsAnswered: number;
      requiredQuestions: number;
      requiredQuestionsAnswered: number;
    } | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface DashboardStats {
  totals: { total: number; active: number; completed: number; archived: number; awaitingApproval: number; approved: number; generating: number; failed: number };
  recentProjects: Project[];
}

export interface Brief {
  projectName: string;
  projectDescription: string;
  targetDeadline: string | null;
  teamSize: number | null;
  productDescription: string;
  problemStatement: string;
  targetAudience: string;
  objectives: string[];
  expectedFeatures: string[];
  constraints: string;
  status: 'draft' | 'submitted';
  submittedAt: string | null;
  updatedAt: string;
}

export type Priority = 'must' | 'should' | 'could' | 'wont';
export type Level = 'low' | 'medium' | 'high';
export type Source = 'user_brief' | 'uploaded_document' | 'clarification_answer' | 'ai_assumption';
export type NfrCategory =
  | 'performance' | 'scalability' | 'security' | 'privacy' | 'availability' | 'reliability'
  | 'maintainability' | 'usability' | 'accessibility' | 'compliance' | 'other';
export type QuestionType = 'free_text' | 'single_choice' | 'multiple_choice';

interface Sourced { source: Source; sourceRef: string }
export interface Goal extends Sourced { id: string; goal: string; successMetric: string }
export interface Persona extends Sourced { id: string; name: string; role: string; description: string; goals: string[]; painPoints: string[] }
export interface JourneyStep { action: string; systemResponse: string; decision: string }
export interface JourneyScenario { type: 'alternative' | 'failure'; atStep: number; trigger: string; handling: string }
export interface UserJourney extends Sourced {
  id: string; title: string; personaId: string; goal: string; trigger: string; steps: JourneyStep[]; outcome: string;
  scenarios: JourneyScenario[]; relatedRequirementIds: string[];
}
export type WorkflowStepType = 'start' | 'action' | 'decision' | 'end';
export interface WorkflowStep { id: string; type: WorkflowStepType; label: string; actor: string; next: { to: string; condition: string }[] }
export interface Workflow extends Sourced {
  id: string; name: string; description: string; trigger: string; actors: string[]; steps: WorkflowStep[]; relatedJourneyIds: string[];
}
export interface FunctionalRequirement extends Sourced {
  id: string; title: string; description: string; priority: Priority; module: string; acceptanceCriteria: string[]; relatedStoryIds: string[];
}
export interface NonFunctionalRequirement extends Sourced {
  id: string; category: NfrCategory; title: string; description: string; priority: Priority; isAssumption: boolean; acceptanceCriteria: string[];
}
export interface Epic { id: string; title: string; description: string; businessValue: string }
export interface UserStory extends Sourced { id: string; title: string; description: string; epicId: string; priority: Priority; acceptanceCriteria: string[] }
export interface BusinessRule extends Sourced { id: string; rule: string; rationale: string }
export interface TechnicalConstraint extends Sourced { id: string; constraint: string; impact: string }
export interface ExternalDependency extends Sourced { id: string; name: string; type: string; purpose: string }
export type AssumptionCategory = 'scope' | 'product' | 'business' | 'user' | 'technical' | 'operational';
/** Scope assumptions say whether something is in or out of this release; other categories use "none". */
export type ScopeBoundary = 'in' | 'out' | 'none';
export interface Assumption { id: string; statement: string; category: AssumptionCategory; scopeBoundary: ScopeBoundary; rationale: string; impactIfWrong: string }
export interface ClarificationQuestion {
  id: string; question: string; context: string; type: QuestionType; options: string[]; required: boolean; relatedSection: string;
}
export interface Risk { id: string; risk: string; likelihood: Level; impact: Level; mitigation: string }
export interface MvpRecommendation { id: string; recommendation: string; rationale: string; relatedIds: string[] }

export interface PrdContent {
  productName: string;
  executiveSummary: string;
  productVision: string;
  problemStatement: string;
  goals: Goal[];
  targetAudience: string[];
  personas: Persona[];
  scope: { summary: string };
  userJourneys: UserJourney[];
  workflows: Workflow[];
  functionalRequirements: FunctionalRequirement[];
  nonFunctionalRequirements: NonFunctionalRequirement[];
  epics: Epic[];
  userStories: UserStory[];
  businessRules: BusinessRule[];
  technicalConstraints: TechnicalConstraint[];
  externalDependencies: ExternalDependency[];
  assumptions: Assumption[];
  clarificationQuestions: ClarificationQuestion[];
  risks: Risk[];
  mvpRecommendations: { summary: string; recommendations: MvpRecommendation[] };
}
export type PrdSectionKey = keyof PrdContent;

export type AssumptionStatus = 'pending' | 'confirmed' | 'rejected';
export interface AssumptionReview { assumptionId: string; statement: string; status: AssumptionStatus; note: string; updatedAt: string }
export interface QuestionAnswer {
  questionId: string; question: string; answer: string; selectedOptions: string[];
  status: 'answered' | 'incorporated'; incorporatedInVersion: number | null; updatedAt: string;
}
export interface ReviewSummary {
  assumptions: { total: number; confirmed: number; rejected: number; pending: number };
  questions: { total: number; required: number; answered: number; requiredAnswered: number };
}

export type RefinementStatus = 'generating' | 'ready' | 'failed' | 'accepted' | 'rejected' | 'superseded';
export interface Refinement {
  id: string;
  kind: 'prompt' | 'clarifications';
  prompt: string;
  baseVersion: number;
  status: RefinementStatus;
  summary: string;
  changes: { section: PrdSectionKey; description: string }[];
  changedSections: PrdSectionKey[];
  warnings: string[];
  error: string | null;
  resultVersion: number | null;
  rejectionReason: string;
  createdBy: string;
  createdAt: string;
  decidedAt: string | null;
  aiModel: string | null;
}

export type ChangeKind = 'added' | 'removed' | 'modified';
export interface ItemChange { id: string; label: string; change: ChangeKind; fields?: string[]; before?: unknown; after?: unknown }
export interface SectionDiff {
  key: PrdSectionKey; title: string; changed: boolean; kind: 'text' | 'list';
  before?: string; after?: string; items: ItemChange[]; counts: Record<ChangeKind, number>;
}
export interface PrdDiff { sections: SectionDiff[]; changedSections: PrdSectionKey[]; totals: Record<ChangeKind, number> }
export interface RefinementDetail extends Refinement { proposedContent: PrdContent | null; diff: PrdDiff | null }

export interface PrdSourceRef { documentId: string; name: string; format: string; charsUsed: number; truncated: boolean }

export type GenerationStage = 'preparing' | 'drafting' | 'validating' | 'saving';

export interface Prd {
  id: string | null;
  projectId: string;
  content: PrdContent | null;
  currentVersion: number;
  generationStatus: GenerationStatus;
  generationError: string | null;
  /** Real checkpoint of a running generation; null when not generating. */
  generationStage: GenerationStage | null;
  generationStartedAt: string | null;
  approvalStatus: ApprovalStatus;
  approvedAt: string | null;
  approvedBy: string | null;
  approvedVersion: number | null;
  lastGeneratedAt: string | null;
  aiProvider: string | null;
  aiModel: string | null;
  updatedAt: string | null;
  sources: PrdSourceRef[];
  assumptionReviews: AssumptionReview[];
  questionAnswers: QuestionAnswer[];
  reviewSummary: ReviewSummary;
  activeRefinement: Refinement | null;
}

export interface PrdVersionSummary {
  version: number;
  source: 'generated' | 'edited' | 'refined' | 'restored';
  changeSummary: string;
  changedSections: PrdSectionKey[];
  restoredFrom: number | null;
  refinement: { id: string; prompt: string; kind: string; summary: string } | null;
  sources: { name: string; format: string }[];
  createdAt: string;
  createdBy: { id: string; name: string } | null;
  aiProvider: string | null;
  aiModel: string | null;
}

export type ExtractionStatus = 'ready' | 'empty' | 'needs_ocr' | 'failed';
export interface ProjectDocument {
  id: string;
  projectId: string;
  name: string;
  format: 'pdf' | 'docx' | 'doc';
  formatLabel: string;
  size: number;
  extractionStatus: ExtractionStatus;
  extractionMessage: string | null;
  textLength: number;
  pageCount: number | null;
  usableForGeneration: boolean;
  uploadedBy: string;
  createdAt: string;
}

export interface AIStatus { configured: boolean; provider: string | null; model: string | null }
