import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CalendarDays, FolderKanban, MoreHorizontal, Pencil, Plus, Search, Users, ArrowUpRight } from 'lucide-react';
import { useCan, useProjects, type ProjectFilters } from '@/api/hooks';
import type { Project } from '@/api/types';
import { formatDate, timeAgo } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { EmptyState } from './EmptyState';
import { EditProjectDialog } from './EditProjectDialog';
import { PrdStatusBadge, ProjectStatusBadge } from './StatusBadge';

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Compact PRD review indicator: assumptions decided and questions answered. */
export function ReviewProgress({ project }: { project: Project }) {
  const r = project.prd.review;
  if (!r || project.prd.approvalStatus === 'approved') return null;
  const decided = r.assumptionsConfirmed + r.assumptionsRejected;
  const total = r.assumptions + r.questions;
  const done = decided + r.questionsAnswered;
  const pct = total ? Math.round((done / total) * 100) : 100;
  return (
    <div className="max-w-44" title={`${decided}/${r.assumptions} assumptions reviewed · ${r.questionsAnswered}/${r.questions} questions answered`}>
      <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-r from-[#8b5cf6] to-primary transition-all duration-700" style={{ width: `${pct}%` }} /></div>
      <div className="mt-1 text-[11px] font-medium text-muted-foreground">{pct}% reviewed</div>
    </div>
  );
}

function ProjectRow({ project, onEdit }: { project: Project; onEdit: (p: Project) => void }) {
  const can = useCan();
  const navigate = useNavigate();
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={() => navigate(`/projects/${project.id}`)}
      onKeyDown={(e) => e.key === 'Enter' && navigate(`/projects/${project.id}`)}
      className="group grid cursor-pointer grid-cols-1 gap-3 px-5 py-4 transition-colors outline-none hover:bg-primary-soft/40 focus-visible:bg-primary-soft/50 md:grid-cols-[minmax(0,2.2fr)_1fr_1.2fr_1fr_auto] md:items-center"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pink font-display text-sm font-extrabold text-primary transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-6">{project.name.slice(0, 1).toUpperCase()}</div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-display text-[15px] font-extrabold group-hover:text-primary">{project.name}</span>
            <ArrowUpRight className="size-3.5 -translate-x-1 text-primary opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
          </div>
          <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{project.description || 'No description'}</p>
        </div>
      </div>
      <div><ProjectStatusBadge status={project.status} /></div>
      <div className="space-y-1.5">
        <PrdStatusBadge generation={project.prd.generationStatus} approval={project.prd.approvalStatus} />
        <ReviewProgress project={project} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground md:flex-col md:gap-1">
        <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5" />{formatDate(project.targetDeadline)}</span>
        <span className="inline-flex items-center gap-1.5"><Users className="size-3.5" />{project.teamSize ? `${project.teamSize} people` : '—'}</span>
      </div>
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <span className="mr-2 hidden text-xs text-muted-foreground xl:inline">{timeAgo(project.updatedAt)}</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${project.name}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => navigate(`/projects/${project.id}`)}><ArrowUpRight /> Open project</DropdownMenuItem>
            {can('project:update') && <DropdownMenuItem onSelect={() => onEdit(project)}><Pencil /> Edit details</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function ProjectList({ limit = 20, title }: { limit?: number; title?: string }) {
  const can = useCan();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [prdStatus, setPrdStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Project | null>(null);
  const debounced = useDebounced(search);
  useEffect(() => setPage(1), [debounced, status, prdStatus]);

  const filters: ProjectFilters = {
    search: debounced || undefined,
    status: status === 'all' ? undefined : status,
    prdStatus: prdStatus === 'all' ? undefined : prdStatus,
    page,
    limit,
  };
  const { data, isLoading, isError, refetch, isFetching } = useProjects(filters);
  const filtered = !!(debounced || status !== 'all' || prdStatus !== 'all');
  const pages = data ? Math.max(1, Math.ceil(data.total / limit)) : 1;

  return (
    <div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        {title && <h2 className="mr-auto text-lg font-extrabold">{title}</h2>}
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search projects" className="pl-9" aria-label="Search projects" />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="sm:w-36" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="planning">Planning</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
        <Select value={prdStatus} onValueChange={setPrdStatus}>
          <SelectTrigger className="sm:w-44" aria-label="Filter by PRD status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any PRD status</SelectItem>
            <SelectItem value="not_started">No PRD yet</SelectItem>
            <SelectItem value="generating">Generating</SelectItem>
            <SelectItem value="failed">Generation failed</SelectItem>
            <SelectItem value="awaiting_approval">Awaiting approval</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <Card className="divide-y">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-5 py-4">
              <div className="flex-1 space-y-2"><Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-72" /></div>
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-28 rounded-full" />
            </div>
          ))}
        </Card>
      ) : isError ? (
        <EmptyState icon={FolderKanban} title="Could not load projects" description="Check your connection and try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />
      ) : !data || data.items.length === 0 ? (
        filtered ? (
          <EmptyState icon={Search} title="No matching projects" description="Try a different search or clear the filters." action={<Button variant="outline" onClick={() => (setSearch(''), setStatus('all'), setPrdStatus('all'))}>Clear filters</Button>} />
        ) : (
          <EmptyState
            icon={FolderKanban}
            title="No projects yet"
            description="Create a project, describe your product idea, and let AI draft the PRD."
            action={can('project:create') && <Button asChild><Link to="/projects/new"><Plus /> Create your first project</Link></Button>}
          />
        )
      ) : (
        <Card className={`divide-y overflow-hidden transition-opacity ${isFetching ? 'opacity-70' : ''}`}>
          <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1.2fr_1fr_auto] gap-3 bg-muted/60 px-5 py-2.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase md:grid">
            <span>Project</span><span>Status</span><span>PRD</span><span>Deadline / team</span><span className="w-8" />
          </div>
          {data.items.map((p) => <ProjectRow key={p.id} project={p} onEdit={setEditing} />)}
        </Card>
      )}

      {data && data.total > limit && (
        <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
          <span>{data.total} projects</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span>Page {page} of {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      )}
      {editing && <EditProjectDialog project={editing} open={!!editing} onOpenChange={(o) => !o && setEditing(null)} />}
    </div>
  );
}
