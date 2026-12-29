import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CheckCircle2, ClipboardCheck, FileCheck2, Lightbulb, Loader2, MessageCircleQuestion, PenLine, Plus, Sparkles, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAIStatus, useCan, useDashboardStats } from '@/api/hooks';
import type { DashboardStats, Project } from '@/api/types';
import { useActiveOrg, useAuthStore } from '@/stores/auth';
import { byUrgency, isStuck, openReviewItems, PLAN_STAGES, stageOf, type PlanStage } from '@/lib/projectStage';
import { cn, timeAgo } from '@/lib/utils';
import { ProjectList } from '@/components/ProjectList';
import { ProjectStatusBadge } from '@/components/StatusBadge';
import { PlanTrack } from '@/components/blueprint/PlanTrack';
import { ProjectGlyph } from '@/components/blueprint/ProjectGlyph';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function AiNotConfiguredBanner() {
  const { data } = useAIStatus();
  if (!data || data.configured) return null;
  return (
    <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <Sparkles className="mt-0.5 size-4 shrink-0" />
      <div>
        <span className="font-medium">AI generation is not configured.</span> You can create projects, write briefs and upload documents, but PRD generation needs
        an administrator to set <code className="rounded bg-amber-100 px-1">GEMINI_API_KEY</code> on the backend.
      </div>
    </div>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One sentence that says what the numbers mean today. */
function headline(t: DashboardStats['totals'] | undefined) {
  if (!t) return 'Checking where your plans stand.';
  if (t.total === 0) return 'Start with a rough idea. It leaves here as an approved, buildable plan.';
  const bits: string[] = [];
  if (t.failed) bits.push(`${plural(t.failed, 'draft')} failed`);
  if (t.awaitingApproval) bits.push(`${plural(t.awaitingApproval, 'PRD')} ${t.awaitingApproval === 1 ? 'is' : 'are'} waiting for review`);
  if (t.generating) bits.push(`${plural(t.generating, 'PRD')} ${t.generating === 1 ? 'is' : 'are'} being drafted`);
  if (!bits.length) return t.approved === t.total ? 'Every plan is approved. Nothing is waiting on you.' : 'Nothing is waiting for review. Some projects still need a PRD.';
  const s = bits.join(', ').replace(/, ([^,]*)$/, ' and $1');
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}

const STATION: Record<PlanStage, { icon: LucideIcon; hint: string }> = {
  brief: { icon: PenLine, hint: 'No PRD yet' },
  drafting: { icon: Sparkles, hint: 'AI is writing' },
  review: { icon: ClipboardCheck, hint: 'Needs approval' },
  approved: { icon: FileCheck2, hint: 'Ready to build' },
};

/**
 * Every plan in the organization on one line from brief to approval. Projects are parked at the
 * station they have reached, and choosing a station filters the list below.
 */
function DeliveryLine({ stats, selected, onSelect }: { stats: DashboardStats; selected: string; onSelect: (filter: string) => void }) {
  const t = stats.totals;
  const counts: Record<PlanStage, number> = {
    brief: Math.max(0, t.total - t.generating - t.failed - t.awaitingApproval - t.approved),
    drafting: t.generating,
    review: t.awaitingApproval,
    approved: t.approved,
  };
  return (
    <section aria-labelledby="line-title" className="animate-rise rounded-[28px] border bg-card shadow-soft">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-6 pt-6 sm:px-8">
        <h2 id="line-title" className="text-xl font-extrabold">From brief to build</h2>
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">{t.total}</span> {t.total === 1 ? 'project' : 'projects'}, <span className="font-semibold text-foreground tabular-nums">{t.active}</span> active
        </p>
      </div>
      <ol className="grid px-4 pt-4 pb-5 sm:px-6 md:grid-cols-4">
        {PLAN_STAGES.map((s, i) => {
          const { icon: Icon, hint } = STATION[s.key];
          const n = counts[s.key];
          const parked = stats.recentProjects.filter((p) => stageOf(p) === s.key && !isStuck(p));
          const on = selected === s.filter;
          const flowing = i > 0 && counts[PLAN_STAGES[i - 1].key] > 0;
          return (
            <li key={s.key} className="relative">
              {i > 0 && (
                <span aria-hidden className="absolute top-[43px] right-[calc(100%-1.1rem)] left-[calc(-100%+5.4rem)] hidden h-[3px] rounded-full bg-border md:block">
                  {flowing && <span className="ambient absolute inset-0 animate-travel" style={{ animationDelay: `${i * 0.7}s` }}><span className="absolute top-1/2 left-0 size-2.5 -translate-1/2 rounded-full bg-primary ring-4 ring-pink" /></span>}
                </span>
              )}
              {i > 0 && <span aria-hidden className="absolute -top-3 left-[38px] h-7 w-[3px] rounded-full bg-border md:hidden" />}
              <button
                type="button"
                aria-pressed={on}
                aria-label={`${s.label}: ${plural(n, 'project')}. ${on ? 'Show all projects' : 'Filter the list'}`}
                onClick={() => onSelect(on ? 'all' : s.filter)}
                className="group flex w-full cursor-pointer items-center gap-4 rounded-2xl p-3 text-left outline-none focus-visible:ring-4 focus-visible:ring-primary/25 md:block"
              >
                <span
                  className={cn(
                    'relative z-10 flex size-14 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300 group-hover:-translate-y-0.5',
                    on ? 'border-primary bg-primary text-white ring-[6px] ring-pink'
                      : n > 0 ? (s.key === 'approved' ? 'border-success bg-emerald-50 text-success-strong' : 'border-primary bg-pink text-primary group-hover:ring-[6px] group-hover:ring-pink/70')
                      : 'border-border-strong bg-card text-muted-foreground/70 group-hover:border-primary/50',
                  )}
                >
                  <Icon className="size-[22px]" strokeWidth={1.9} />
                </span>
                <span className="flex flex-1 items-center gap-3 md:mt-4 md:items-end">
                  <span className={cn('font-display text-[44px] leading-none font-extrabold tracking-[-0.05em] tabular-nums', n > 0 ? 'text-ink' : 'text-border-strong')}>{n}</span>
                  <span className="pb-0.5">
                    <span className="block text-[15px] leading-tight font-semibold text-ink">{s.label}</span>
                    <span className="block text-[13px] leading-tight text-muted-foreground">{hint}</span>
                  </span>
                </span>
              </button>
              <div className="ml-3 hidden min-h-8 -space-x-1.5 md:flex">
                {parked.slice(0, 5).map((p) => (
                  <Tooltip key={p.id}>
                    <TooltipTrigger asChild>
                      <Link to={`/projects/${p.id}`} aria-label={p.name} className="rounded-[10px] ring-2 ring-white outline-none transition-transform duration-200 hover:z-10 hover:-translate-y-1 focus-visible:ring-primary"><ProjectGlyph id={p.id} className="size-8" /></Link>
                    </TooltipTrigger>
                    <TooltipContent>{p.name}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
              {s.key === 'drafting' && t.failed > 0 && (
                <button type="button" onClick={() => onSelect(selected === 'failed' ? 'all' : 'failed')} aria-pressed={selected === 'failed'} className={cn('ml-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-semibold text-red-700 transition-colors hover:bg-red-100', selected === 'failed' ? 'bg-red-100' : 'bg-red-50')}>
                  <TriangleAlert className="size-3.5" /> {t.failed} failed
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** What to do next on a project, in plain words, with the page that does it. */
function nextStep(p: Project) {
  const { assumptions, questions } = openReviewItems(p);
  const prd = `/projects/${p.id}/prd`;
  if (isStuck(p)) return { title: 'The last draft failed', text: p.prd.generationError || 'Open the PRD to see what went wrong and try again.', cta: 'Open and retry', href: prd };
  switch (stageOf(p)) {
    case 'approved':
      return { title: 'Approved and ready to build', text: 'The PRD is locked as the baseline for engineering planning.', cta: 'Open PRD', href: prd };
    case 'review':
      return assumptions + questions > 0
        ? { title: 'Finish the review', text: 'Settle what the AI assumed and answer what it asked, then approve.', cta: 'Continue review', href: prd }
        : { title: 'Ready for your approval', text: 'Every assumption is settled and every question is answered.', cta: 'Review and approve', href: prd };
    case 'drafting':
      return { title: 'The AI is writing the PRD', text: 'It opens by itself as soon as the draft has been checked and saved.', cta: 'Watch progress', href: prd };
    default:
      return { title: 'Write the brief', text: 'Describe the product or upload a requirements document. The AI drafts the PRD from it.', cta: 'Open brief', href: `/projects/${p.id}/brief` };
  }
}

/** The single most pressing plan, given the most weight on the page. */
function FocusPlan({ p }: { p: Project }) {
  const step = nextStep(p);
  const open = openReviewItems(p);
  const r = p.prd.review;
  const facts: { icon: LucideIcon; value: number; label: string }[] =
    stageOf(p) === 'review' && open.assumptions + open.questions > 0
      ? [{ icon: Lightbulb, value: open.assumptions, label: 'assumptions to confirm' }, { icon: MessageCircleQuestion, value: open.questions, label: 'questions to answer' }]
      : r ? [{ icon: CheckCircle2, value: r.functionalRequirements, label: 'requirements' }, { icon: PenLine, value: r.userStories, label: 'user stories' }] : [];
  return (
    <article className="ink-slab grid animate-rise overflow-hidden rounded-[28px] shadow-slab lg:grid-cols-[1.35fr_1fr]" style={{ animationDelay: '80ms' }}>
      <div className="flex flex-col p-6 sm:p-8">
        <div className="flex items-center gap-3.5">
          <ProjectGlyph id={p.id} className="size-11" />
          <div className="min-w-0">
            <Link to={`/projects/${p.id}`} className="block truncate rounded font-display text-lg leading-tight font-extrabold hover:text-pink">{p.name}</Link>
            <div className="text-[13px] text-white/50">Updated {timeAgo(p.updatedAt)}</div>
          </div>
        </div>
        <h2 className="mt-7 text-[30px] leading-[1.08] font-extrabold tracking-[-0.03em] sm:text-[36px]">{step.title}</h2>
        <p className="mt-2.5 line-clamp-3 max-w-[46ch] text-[15px] leading-relaxed text-white/65">{step.text}</p>
        <Button asChild size="lg" variant="secondary" className="mt-7 w-fit"><Link to={step.href}>{step.cta} <ArrowRight /></Link></Button>
      </div>
      <div className="flex flex-col justify-between gap-8 border-white/10 p-6 max-lg:border-t sm:p-8 lg:border-l">
        {facts.length > 0 ? (
          <dl className="grid gap-5">
            {facts.map((f) => (
              <div key={f.label} className="flex items-baseline gap-3">
                <dd className="min-w-14 font-display text-5xl leading-none font-extrabold tracking-[-0.05em] text-pink tabular-nums">{f.value}</dd>
                <dt className="text-[15px] text-white/70">{f.value === 1 ? f.label.replace(/^(\w+)s\b/, '$1').replace('user stories', 'user story') : f.label}</dt>
              </div>
            ))}
          </dl>
        ) : (
          <p className="line-clamp-4 text-[15px] leading-relaxed text-white/60">{p.description || 'No description yet.'}</p>
        )}
        <PlanTrack project={p} inverted labels />
      </div>
    </article>
  );
}

function PlanCard({ p, delay }: { p: Project; delay: number }) {
  const step = nextStep(p);
  return (
    <Link to={step.href} className="group flex animate-rise flex-col rounded-[20px] border bg-card p-5 shadow-soft outline-none transition-[translate,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-primary/35 hover:shadow-lift focus-visible:ring-4 focus-visible:ring-primary/25" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-start justify-between gap-3">
        <ProjectGlyph id={p.id} className="transition-transform duration-300 group-hover:-rotate-6" />
        <ProjectStatusBadge status={p.status} />
      </div>
      <div className="mt-4 truncate font-display text-lg font-extrabold">{p.name}</div>
      <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{p.description || 'No description'}</p>
      <div className="mt-auto pt-5">
        <PlanTrack project={p} />
        <div className="mt-3.5 flex items-center justify-between text-[13px] font-semibold text-primary">
          <span className="inline-flex items-center gap-1.5">{stageOf(p) === 'drafting' && !isStuck(p) && <Loader2 className="size-3.5 animate-spin" />}{step.cta}</span>
          <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
        </div>
      </div>
    </Link>
  );
}

export function DashboardPage() {
  const org = useActiveOrg();
  const user = useAuthStore((s) => s.user);
  const can = useCan();
  const { data, isLoading } = useDashboardStats();
  const [prdStatus, setPrdStatus] = useState('all');
  const listRef = useRef<HTMLElement>(null);
  const t = data?.totals;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const [focus, ...others] = [...(data?.recentProjects ?? [])].sort(byUrgency);

  const selectStation = (filter: string) => {
    setPrdStatus(filter);
    if (filter !== 'all') listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div>
      {/* Deliberately open: the live graph is the hero image, so nothing sits on its right-hand side. */}
      <div className="pt-4 pb-6 sm:pt-10 sm:pb-14">
        <div className="w-fit max-w-[600px]" data-quiet>
          <div className="text-[15px] font-medium text-primary">{org?.name}</div>
          <h1 className="mt-2 text-[42px] leading-[1.02] font-extrabold tracking-[-0.04em] text-ink sm:text-[60px]">{greeting}, {user?.name.split(' ')[0] ?? ''}</h1>
          <p className="mt-4 max-w-[44ch] text-[17px] leading-relaxed text-foreground/70">{headline(t)}</p>
          {can('project:create') && <Button asChild size="lg" className={cn('mt-6', t?.total !== 0 && 'lg:hidden')}><Link to="/projects/new"><Plus /> New project</Link></Button>}
        </div>
      </div>
      <AiNotConfiguredBanner />

      <div className="grid gap-6">
        {isLoading && <Skeleton className="h-60 rounded-[28px]" />}
        {data && data.totals.total > 0 && <DeliveryLine stats={data} selected={prdStatus} onSelect={selectStation} />}
        {focus && <FocusPlan p={focus} />}
        {others.length > 0 && (
          <div className={cn('grid gap-4 sm:grid-cols-2', others.length > 2 && 'lg:grid-cols-3')}>
            {others.slice(0, 3).map((p, i) => <PlanCard key={p.id} p={p} delay={120 + i * 60} />)}
          </div>
        )}
      </div>

      <section ref={listRef} className="mt-12 scroll-mt-24">
        <ProjectList title="All projects" limit={10} prdStatus={prdStatus} onPrdStatusChange={setPrdStatus} />
      </section>
    </div>
  );
}

