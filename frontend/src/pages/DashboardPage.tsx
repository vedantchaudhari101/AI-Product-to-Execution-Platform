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

function StatCard({ label, value, icon: Icon, tone, loading, hint, delay = 0 }: { label: string; value?: number; icon: LucideIcon; tone: string; loading: boolean; hint?: string; delay?: number }) {
  return (
    <Card className="group animate-pop-in transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift" style={{ animationDelay: `${delay}ms` }}>
      <CardContent className="flex items-start justify-between p-5">
        <div>
          <div className="text-[13px] font-semibold text-muted-foreground">{label}</div>
          {loading ? <Skeleton className="mt-2 h-9 w-12" /> : <div className="mt-1 font-display text-4xl font-extrabold tracking-tight text-ink tabular-nums">{value ?? 0}</div>}
          {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
        </div>
        <div className={cn('flex size-11 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6', tone)}><Icon className="size-5" strokeWidth={2.2} /></div>
      </CardContent>
    </Card>
  );
}

export function AiNotConfiguredBanner() {
  const { data } = useAIStatus();
  if (!data || data.configured) return null;
  return (
    <div className="mb-6 flex items-start gap-3 rounded-2xl border-2 border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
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
    { label: 'No PRD yet', value: noPrd, color: 'bg-border-strong' },
    { label: 'Generating', value: t.generating, color: 'bg-[#a78bfa]' },
    { label: 'Failed', value: t.failed, color: 'bg-destructive' },
    { label: 'In review', value: t.awaitingApproval, color: 'bg-warning' },
    { label: 'Approved', value: t.approved, color: 'bg-success' },
  ];
  return (
    <Card>
      <CardContent>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-extrabold">PRD pipeline</h2>
          <span className="text-xs font-medium text-muted-foreground">{t.total} active project{t.total === 1 ? '' : 's'}</span>
        </div>
        <div className="flex h-4 gap-1 overflow-hidden rounded-full bg-muted p-0.5">
          {parts.map((p) => p.value > 0 && <div key={p.label} className={cn('relative h-full overflow-hidden rounded-full transition-all duration-700', p.color)} style={{ width: `${(p.value / Math.max(1, t.total)) * 100}%` }} title={`${p.label}: ${p.value}`}><div className="absolute inset-x-1.5 top-0.5 h-1 rounded-full bg-white/30" /></div>)}
        </div>
        <div className="mt-3.5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
          {parts.map((p) => (
            <span key={p.label} className="inline-flex items-center gap-1.5"><span className={cn('size-2.5 rounded-full', p.color)} />{p.label} <span className="font-display font-extrabold text-foreground tabular-nums">{p.value}</span></span>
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
    <Link to={href} className="group flex animate-pop-in flex-col rounded-2xl border bg-card p-5 shadow-soft transition-all duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-lift">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pink font-display text-sm font-extrabold text-primary transition-transform duration-300 group-hover:-rotate-6">{p.name.slice(0, 1).toUpperCase()}</div>
          <div className="min-w-0">
          <div className="truncate font-display text-base font-extrabold group-hover:text-primary">{p.name}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">Updated {timeAgo(p.updatedAt)}</div>
          </div>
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
            {pendingAssumptions > 0 && <span className="inline-flex items-center gap-1"><Lightbulb className="size-3 text-primary" />{pendingAssumptions} to confirm</span>}
            {openQuestions > 0 && <span className="inline-flex items-center gap-1"><MessageCircleQuestion className="size-3 text-amber-600" />{openQuestions} open questions</span>}
            <span>{r.functionalRequirements} reqs · {r.userStories} stories</span>
          </div>
        </div>
      )}
      {p.prd.approvalStatus === 'approved' && (
        <div className="mt-3 flex items-center gap-1.5 border-t pt-3 text-xs font-semibold text-success-strong"><CheckCircle2 className="size-3.5" /> PRD approved and ready for planning</div>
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
        hero
        eyebrow={org?.name}
        title={`${greeting}, ${user?.name.split(' ')[0] ?? ''}`}
        description="Here is where your product plans stand."
        actions={can('project:create') && <Button asChild size="lg"><Link to="/projects/new"><Plus /> New project</Link></Button>}
      />
      <AiNotConfiguredBanner />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Projects" value={t?.total} icon={FolderKanban} tone="bg-primary text-white shadow-[0_3px_0_0_var(--primary-strong)]" loading={isLoading} hint="Excluding archived" />
        <StatCard label="PRDs in review" value={t?.awaitingApproval} icon={Clock} tone="bg-amber-100 text-amber-700 shadow-[0_3px_0_0_#f5d48a]" loading={isLoading} hint="Generated, not yet approved" delay={60} />
        <StatCard label="PRDs approved" value={t?.approved} icon={FileCheck2} tone="bg-emerald-100 text-emerald-700 shadow-[0_3px_0_0_#9fe0c3]" loading={isLoading} hint="Signed off" delay={120} />
        <StatCard label="Active" value={t?.active} icon={Rocket} tone="bg-pink text-primary shadow-[0_3px_0_0_var(--pink-strong)]" loading={isLoading} hint="Ready for execution" delay={180} />
      </div>

      {t && t.total > 0 && <div className="mt-4"><PipelineBar t={t} /></div>}

      {data && data.recentProjects.length > 0 && (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-extrabold">{attention.length ? 'Needs your attention' : 'Recently updated'}</h2>
            <Link to="/projects" className="group inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:text-primary-strong">All projects <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
