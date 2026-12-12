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
export type Origin = 'user_provided' | 'ai_inferred';
export type NfrCategory = 'performance' | 'scalability' | 'security' | 'availability' | 'reliability' | 'maintainability' | 'usability' | 'compliance' | 'other';

export interface Statement { statement: string; origin: Origin }
export interface FunctionalRequirement { id: string; title: string; description: string; priority: Priority; module: string }
export interface NonFunctionalRequirement { id: string; category: NfrCategory; title: string; description: string; priority: Priority; isAssumption: boolean }
export interface Epic { id: string; title: string; description: string; businessValue: string }
export interface UserStory { id: string; title: string; description: string; priority: Priority; epicId: string; acceptanceCriteria: string[] }

export interface PrdContent {
  overview: {
    productName: string;
    summary: string;
    problemStatement: string;
    targetAudience: string[];
    goals: string[];
    assumptions: Statement[];
  };
  functionalRequirements: FunctionalRequirement[];
  nonFunctionalRequirements: NonFunctionalRequirement[];
  epics: Epic[];
  userStories: UserStory[];
  constraintsAndAssumptions: {
    technicalAssumptions: Statement[];
    productAssumptions: Statement[];
    limitations: string[];
    openQuestions: string[];
  };
}

export interface Prd {
  id: string | null;
  projectId: string;
  content: PrdContent | null;
  currentVersion: number;
  generationStatus: GenerationStatus;
  generationError: string | null;
  approvalStatus: ApprovalStatus;
  approvedAt: string | null;
  approvedBy: string | null;
  approvedVersion: number | null;
  lastGeneratedAt: string | null;
  aiProvider: string | null;
  aiModel: string | null;
  updatedAt: string | null;
}

export interface PrdVersionSummary {
  version: number;
  source: 'generated' | 'edited';
  changeSummary: string;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
  aiProvider: string | null;
  aiModel: string | null;
}

export interface AIStatus { configured: boolean; provider: string | null; model: string | null }
