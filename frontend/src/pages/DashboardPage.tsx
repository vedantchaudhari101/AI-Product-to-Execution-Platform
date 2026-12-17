import { Link } from 'react-router';
import { ArrowRight, CheckCircle2, Clock, FileCheck2, FolderKanban, Lightbulb, MessageCircleQuestion, Plus, Rocket, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAIStatus, useCan, useDashboardStats } from '@/api/hooks';
import type { Project } from '@/api/types';
import { useActiveOrg, useAuthStore } from '@/stores/auth';
import { cn, timeAgo } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { ProjectList, ReviewProgress } from '@/components/ProjectList';
import { PrdStatusBadge, ProjectStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

function StatCard({ label, value, icon: Icon, tone, loading, hint }: { label: string; value?: number; icon: LucideIcon; tone: string; loading: boolean; hint?: string }) {
  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="flex items-start justify-between">
        <div>
          <div className="text-[13px] font-medium text-muted-foreground">{label}</div>
          {loading ? <Skeleton className="mt-2 h-8 w-12" /> : <div className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value ?? 0}</div>}
          {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
        </div>
        <div className={`flex size-9 items-center justify-center rounded-lg ${tone}`}><Icon className="size-[18px]" /></div>
      </CardContent>
    </Card>
  );
}

export function AiNotConfiguredBanner() {
  const { data } = useAIStatus();
  if (!data || data.configured) return null;
  return (
    <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <Sparkles className="mt-0.5 size-4 shrink-0" />
      <div>
        <span className="font-medium">AI generation is not configured.</span> You can create projects, write briefs and upload documents, but PRD generation needs
        an administrator to set <code className="rounded bg-amber-100 px-1">GEMINI_API_KEY</code> on the backend.
      </div>
    </div>
  );
}

/** Where PRDs stand across the organization, as one stacked bar. */
function PipelineBar({ t }: { t: { total: number; generating: number; failed: number; awaitingApproval: number; approved: number } }) {
  const noPrd = Math.max(0, t.total - t.generating - t.failed - t.awaitingApproval - t.approved);
  const parts = [
    { label: 'No PRD yet', value: noPrd, color: 'bg-slate-300' },
    { label: 'Generating', value: t.generating, color: 'bg-sky-400' },
    { label: 'Failed', value: t.failed, color: 'bg-red-400' },
    { label: 'In review', value: t.awaitingApproval, color: 'bg-amber-400' },
    { label: 'Approved', value: t.approved, color: 'bg-emerald-500' },
  ];
  return (
    <Card>
      <CardContent>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">PRD pipeline</h2>
          <span className="text-xs text-muted-foreground">{t.total} active projects</span>
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
          {parts.map((p) => p.value > 0 && <div key={p.label} className={cn('h-full transition-all', p.color)} style={{ width: `${(p.value / Math.max(1, t.total)) * 100}%` }} title={`${p.label}: ${p.value}`} />)}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {parts.map((p) => (
            <span key={p.label} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', p.color)} />{p.label} <span className="font-medium text-foreground tabular-nums">{p.value}</span></span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ProjectCard({ p }: { p: Project }) {
  const r = p.prd.review;
  const pendingAssumptions = r ? r.assumptions - r.assumptionsConfirmed - r.assumptionsRejected : 0;
  const openQuestions = r ? r.questions - r.questionsAnswered : 0;
  const href = p.prd.generationStatus === 'not_started' ? `/projects/${p.id}` : `/projects/${p.id}/prd`;
  return (
    <Link to={href} className="group flex flex-col rounded-xl border bg-card p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-medium group-hover:text-primary">{p.name}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">Updated {timeAgo(p.updatedAt)}</div>
        </div>
        <ProjectStatusBadge status={p.status} />
      </div>
      <p className="mt-2 line-clamp-2 min-h-10 text-[13px] text-muted-foreground">{p.description || 'No description'}</p>
      <div className="mt-3 flex items-center gap-2">
        <PrdStatusBadge generation={p.prd.generationStatus} approval={p.prd.approvalStatus} />
        {p.prd.currentVersion > 0 && <span className="text-xs text-muted-foreground">v{p.prd.currentVersion}</span>}
      </div>
      {r && p.prd.approvalStatus !== 'approved' && (
        <div className="mt-3 border-t pt-3">
          <ReviewProgress project={p} />
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
            {pendingAssumptions > 0 && <span className="inline-flex items-center gap-1"><Lightbulb className="size-3 text-violet-500" />{pendingAssumptions} to confirm</span>}
            {openQuestions > 0 && <span className="inline-flex items-center gap-1"><MessageCircleQuestion className="size-3 text-sky-500" />{openQuestions} open questions</span>}
            <span>{r.functionalRequirements} reqs · {r.userStories} stories</span>
          </div>
        </div>
      )}
      {p.prd.approvalStatus === 'approved' && (
        <div className="mt-3 flex items-center gap-1.5 border-t pt-3 text-xs text-emerald-700"><CheckCircle2 className="size-3.5" /> PRD approved and ready for planning</div>
      )}
    </Link>
  );
}

export function DashboardPage() {
  const org = useActiveOrg();
  const user = useAuthStore((s) => s.user);
  const can = useCan();
  const { data, isLoading } = useDashboardStats();
  const t = data?.totals;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const attention = (data?.recentProjects ?? []).filter(
    (p) => p.prd.generationStatus === 'failed' || (p.prd.generationStatus === 'completed' && p.prd.approvalStatus === 'draft'),
  );

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow={org?.name}
        title={`${greeting}, ${user?.name.split(' ')[0] ?? ''}`}
        description="Here is where your product plans stand."
        actions={can('project:create') && <Button asChild size="lg"><Link to="/projects/new"><Plus /> New project</Link></Button>}
      />
      <AiNotConfiguredBanner />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Projects" value={t?.total} icon={FolderKanban} tone="bg-primary/10 text-primary" loading={isLoading} hint="Excluding archived" />
        <StatCard label="PRDs in review" value={t?.awaitingApproval} icon={Clock} tone="bg-amber-50 text-amber-600" loading={isLoading} hint="Generated, not yet approved" />
        <StatCard label="PRDs approved" value={t?.approved} icon={FileCheck2} tone="bg-emerald-50 text-emerald-600" loading={isLoading} />
        <StatCard label="Active" value={t?.active} icon={Rocket} tone="bg-violet-50 text-violet-600" loading={isLoading} hint="Ready for execution" />
      </div>

      {t && t.total > 0 && <div className="mt-4"><PipelineBar t={t} /></div>}

      {data && data.recentProjects.length > 0 && (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">{attention.length ? 'Needs your attention' : 'Recently updated'}</h2>
            <Link to="/projects" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">All projects <ArrowRight className="size-3.5" /></Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(attention.length ? attention : data.recentProjects).slice(0, 3).map((p) => <ProjectCard key={p.id} p={p} />)}
          </div>
        </section>
      )}

      <section className="mt-8">
        <ProjectList title="All projects" limit={10} />
      </section>
    </div>
  );
}
