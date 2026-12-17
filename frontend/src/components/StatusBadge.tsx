import { CheckCircle2, CircleDashed, Loader2, XCircle, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { ApprovalStatus, GenerationStatus, Priority, ProjectStatus } from '@/api/types';

const projectStatus: Record<ProjectStatus, { label: string; variant: 'secondary' | 'info' | 'success' | 'violet' | 'outline' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  planning: { label: 'Planning', variant: 'info' },
  active: { label: 'Active', variant: 'success' },
  completed: { label: 'Completed', variant: 'violet' },
  archived: { label: 'Archived', variant: 'outline' },
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const s = projectStatus[status];
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

/** One badge that summarises PRD state: generation first, then approval. */
export function PrdStatusBadge({ generation, approval }: { generation: GenerationStatus; approval: ApprovalStatus }) {
  if (approval === 'approved') return <Badge variant="success"><CheckCircle2 />Approved</Badge>;
  switch (generation) {
    case 'generating':
      return <Badge variant="info"><Loader2 className="animate-spin" />Generating</Badge>;
    case 'failed':
      return <Badge variant="danger"><XCircle />Generation failed</Badge>;
    case 'completed':
      return <Badge variant="warning"><Clock />Awaiting approval</Badge>;
    default:
      return <Badge variant="secondary"><CircleDashed />No PRD yet</Badge>;
  }
}

const priority: Record<Priority, { label: string; variant: 'danger' | 'warning' | 'info' | 'secondary' }> = {
  must: { label: 'Must', variant: 'danger' },
  should: { label: 'Should', variant: 'warning' },
  could: { label: 'Could', variant: 'info' },
  wont: { label: "Won't", variant: 'secondary' },
};
export function PriorityBadge({ value }: { value: Priority }) {
  const p = priority[value];
  return <Badge variant={p.variant}>{p.label}</Badge>;
}

export const ROLE_LABELS = { admin: 'Admin', project_manager: 'Project Manager', developer: 'Developer', viewer: 'Viewer' } as const;
