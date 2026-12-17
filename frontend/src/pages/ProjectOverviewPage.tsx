import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import {
  ArrowLeft, ArrowRight, CalendarDays, FolderKanban, CheckCircle2, FileText, Layers, ListChecks, MoreHorizontal, Pencil, Sparkles, Trash2, UserRound, Users, Archive, XCircle,
} from 'lucide-react';
import { useBrief, useCan, useDeleteProject, usePrd, useProject, useUpdateProject } from '@/api/hooks';
import { ApiError, errorMessage } from '@/lib/api';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { EditProjectDialog } from '@/components/EditProjectDialog';
import { PrdStatusBadge, ProjectStatusBadge } from '@/components/StatusBadge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

function Step({ step, done, active, title, text, action }: { step: number; done: boolean; active: boolean; title: string; text: string; action?: React.ReactNode }) {
  return (
    <li className="relative flex gap-4 pb-7 last:pb-0">
      <span className={cn('absolute top-11 bottom-1 left-[19px] w-1 rounded-full', done ? 'bg-success/40' : 'bg-border')} aria-hidden />
      <span
        className={cn(
          'relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full font-display text-sm font-extrabold transition-all',
          done ? 'bg-success text-white shadow-[0_3px_0_0_var(--success-strong)]'
            : active ? 'bg-primary text-white shadow-[0_3px_0_0_var(--primary-strong)] animate-pulse-ring'
            : 'border-2 border-border-strong bg-card text-muted-foreground',
        )}
      >
        {done ? <CheckCircle2 className="size-5" strokeWidth={2.4} /> : step}
      </span>
      <div className="flex flex-1 flex-col gap-2 pt-1.5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className={cn('font-display text-[15px] font-extrabold', !done && !active && 'text-muted-foreground')}>{title}</div>
          <div className="text-[13px] text-muted-foreground">{text}</div>
        </div>
        {action}
      </div>
    </li>
  );
}

export function ProjectOverviewPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const navigate = useNavigate();
  const project = useProject(id);
  const brief = useBrief(id);
  const prd = usePrd(id);
  const update = useUpdateProject(id);
  const del = useDeleteProject();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (project.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-72" />
        <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (project.isError || !project.data) {
    const notFound = project.error instanceof ApiError && project.error.status === 404;
    return (
      <EmptyState
        icon={XCircle}
        title={notFound ? 'Project not found' : 'Could not load project'}
        description={notFound ? 'It may have been deleted, or it belongs to another organization.' : errorMessage(project.error)}
        action={<Button asChild variant="outline"><Link to="/">Back to dashboard</Link></Button>}
      />
    );
  }

  const p = project.data;
  const content = prd.data?.content;
  const briefSubmitted = brief.data?.status === 'submitted';
  const hasPrd = !!content;
  const approved = p.prd.approvalStatus === 'approved';

  const stats = [
    { label: 'Functional requirements', value: content?.functionalRequirements.length, icon: ListChecks },
    { label: 'Epics', value: content?.epics.length, icon: Layers },
    { label: 'User stories', value: content?.userStories.length, icon: FileText },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow={<Link to="/projects" className="inline-flex items-center gap-1 hover:text-primary-strong"><ArrowLeft className="size-3.5" /> Projects</Link>}
        icon={FolderKanban}
        title={p.name}
        description={p.description || undefined}
        actions={
          <>
            <Button asChild variant="outline"><Link to={`/projects/${id}/brief`}><Pencil /> {can('brief:write') ? 'Edit brief' : 'View brief'}</Link></Button>
            {hasPrd && <Button asChild><Link to={`/projects/${id}/prd`}><FileText /> Open PRD</Link></Button>}
            {(can('project:update') || can('project:delete')) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="More actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {can('project:update') && <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil /> Edit details</DropdownMenuItem>}
                  {can('project:update') && p.status !== 'archived' && (
                    <DropdownMenuItem onSelect={() => update.mutate({ status: 'archived' }, { onSuccess: () => toast.success('Project archived'), onError: (e) => toast.error(errorMessage(e)) })}>
                      <Archive /> Archive
                    </DropdownMenuItem>
                  )}
                  {can('project:delete') && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}><Trash2 /> Delete project</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
        <ProjectStatusBadge status={p.status} />
        <PrdStatusBadge generation={p.prd.generationStatus} approval={p.prd.approvalStatus} />
        <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" /> {formatDate(p.targetDeadline)}</span>
        <span className="inline-flex items-center gap-1.5"><Users className="size-4" /> {p.teamSize ? `${p.teamSize} people` : 'Team size not set'}</span>
        <span className="inline-flex items-center gap-1.5"><UserRound className="size-4" /> {p.owner?.name ?? '—'}</span>
        <span>Updated {timeAgo(p.updatedAt)}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Planning progress</CardTitle></CardHeader>
            <CardContent>
              <ol className="group">
                <Step
                  step={1}
                  done={briefSubmitted}
                  active={!briefSubmitted}
                  title="Write the product brief"
                  text={briefSubmitted ? `Submitted ${timeAgo(brief.data?.submittedAt)}` : brief.data?.productDescription ? 'Draft saved. Submit it when ready.' : 'Describe the idea, audience and features.'}
                  action={!briefSubmitted && can('brief:write') && <Button size="sm" asChild><Link to={`/projects/${id}/brief`}>Continue <ArrowRight /></Link></Button>}
                />
                <Step
                  step={2}
                  done={hasPrd}
                  active={briefSubmitted && !hasPrd}
                  title="Generate the PRD with AI"
                  text={
                    p.prd.generationStatus === 'generating' ? 'Generating now. This usually takes a few minutes.'
                    : p.prd.generationStatus === 'failed' ? `Last attempt failed: ${p.prd.generationError ?? 'unknown error'}`
                    : hasPrd ? `Version ${prd.data?.currentVersion} · generated ${timeAgo(prd.data?.lastGeneratedAt)}`
                    : 'Requirements, epics, user stories and acceptance criteria.'
                  }
                  action={briefSubmitted && (p.prd.generationStatus === 'failed' || hasPrd) && <Button size="sm" variant="outline" asChild><Link to={`/projects/${id}/prd`}>View <ArrowRight /></Link></Button>}
                />
                <Step
                  step={3}
                  done={approved}
                  active={hasPrd && !approved}
                  title="Review and approve"
                  text={approved ? `Approved ${timeAgo(p.prd.approvedAt)}` : 'Confirm assumptions, answer questions and refine with AI, then approve.'}
                  action={hasPrd && !approved && <Button size="sm" asChild><Link to={`/projects/${id}/prd`}>Review <ArrowRight /></Link></Button>}
                />
              </ol>
            </CardContent>
          </Card>

          {hasPrd ? (
            <Card>
              <CardHeader><CardTitle>Product summary</CardTitle></CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-muted-foreground">{content.executiveSummary}</p>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  {stats.map((s) => (
                    <div key={s.label} className="group rounded-2xl border-2 border-border bg-canvas p-4 transition-all hover:-translate-y-0.5 hover:border-primary/25">
                      <div className="flex size-9 items-center justify-center rounded-xl bg-pink text-primary transition-transform group-hover:-rotate-6"><s.icon className="size-[18px]" /></div>
                      <div className="mt-3 font-display text-3xl font-extrabold text-ink tabular-nums">{s.value}</div>
                      <div className="text-xs font-medium text-muted-foreground">{s.label}</div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : (
            <EmptyState
              icon={Sparkles}
              title="No PRD yet"
              description={briefSubmitted ? 'The PRD will appear here once generation completes.' : 'Submit the product brief and AI will draft a structured PRD.'}
            />
          )}
        </div>

        <Card className="h-fit">
          <CardHeader><CardTitle>Brief at a glance</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            {brief.isLoading ? (
              <Skeleton className="h-32" />
            ) : (
              <>
                <div>
                  <div className="text-[11px] font-bold tracking-wider text-primary uppercase">Problem</div>
                  <p className="mt-1 line-clamp-4">{brief.data?.problemStatement || <span className="text-muted-foreground">Not provided</span>}</p>
                </div>
                <div>
                  <div className="text-[11px] font-bold tracking-wider text-primary uppercase">Audience</div>
                  <p className="mt-1 line-clamp-3">{brief.data?.targetAudience || <span className="text-muted-foreground">Not provided</span>}</p>
                </div>
                <div>
                  <div className="text-[11px] font-bold tracking-wider text-primary uppercase">Expected features</div>
                  {brief.data?.expectedFeatures.length ? (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">{brief.data.expectedFeatures.slice(0, 6).map((f) => <li key={f}>{f}</li>)}</ul>
                  ) : (
                    <p className="mt-1 text-muted-foreground">Not provided</p>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <EditProjectDialog project={p} open={editing} onOpenChange={setEditing} />
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{p.name}”?</AlertDialogTitle>
            <AlertDialogDescription>This permanently deletes the project, its brief, the PRD and all versions. Archive it instead if you may need it later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: 'destructive' })}
              onClick={() => del.mutate(id, { onSuccess: () => (toast.success('Project deleted'), navigate('/')), onError: (e) => toast.error(errorMessage(e)) })}
            >
              Delete project
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
