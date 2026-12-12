import { Link } from 'react-router';
import { CheckCircle2, Clock, FolderKanban, Plus, Rocket, Trophy, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAIStatus, useCan, useDashboardStats } from '@/api/hooks';
import { useActiveOrg, useAuthStore } from '@/stores/auth';
import { timeAgo } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { ProjectList } from '@/components/ProjectList';
import { PrdStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

function StatCard({ label, value, icon: Icon, tone, loading }: { label: string; value?: number; icon: LucideIcon; tone: string; loading: boolean }) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between">
        <div>
          <div className="text-[13px] font-medium text-muted-foreground">{label}</div>
          {loading ? <Skeleton className="mt-2 h-8 w-12" /> : <div className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value ?? 0}</div>}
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
        <span className="font-medium">AI generation is not configured.</span> You can create projects and write briefs, but PRD generation needs
        an administrator to set <code className="rounded bg-amber-100 px-1">LLM_PROVIDER</code> and <code className="rounded bg-amber-100 px-1">LLM_API_KEY</code> on the backend.
      </div>
    </div>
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

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow={org?.name}
        title={`${greeting}, ${user?.name.split(' ')[0] ?? ''}`}
        description="Here is where your product plans stand."
        actions={can('project:create') && <Button asChild><Link to="/projects/new"><Plus /> New project</Link></Button>}
      />
      <AiNotConfiguredBanner />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total projects" value={t?.total} icon={FolderKanban} tone="bg-primary/10 text-primary" loading={isLoading} />
        <StatCard label="Active" value={t?.active} icon={Rocket} tone="bg-emerald-50 text-emerald-600" loading={isLoading} />
        <StatCard label="Completed" value={t?.completed} icon={Trophy} tone="bg-violet-50 text-violet-600" loading={isLoading} />
        <StatCard label="Awaiting PRD approval" value={t?.awaitingApproval} icon={Clock} tone="bg-amber-50 text-amber-600" loading={isLoading} />
      </div>

      {data && data.recentProjects.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-base font-semibold">Recently updated</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.recentProjects.slice(0, 3).map((p) => (
              <Link key={p.id} to={`/projects/${p.id}`} className="group rounded-xl border bg-card p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate font-medium group-hover:text-primary">{p.name}</span>
                  {p.prd.approvalStatus === 'approved' && <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />}
                </div>
                <p className="mt-1 line-clamp-2 min-h-10 text-[13px] text-muted-foreground">{p.description || 'No description'}</p>
                <div className="mt-3 flex items-center justify-between">
                  <PrdStatusBadge generation={p.prd.generationStatus} approval={p.prd.approvalStatus} />
                  <span className="text-xs text-muted-foreground">{timeAgo(p.updatedAt)}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-8">
        <ProjectList title="All projects" limit={10} />
      </section>
    </div>
  );
}
