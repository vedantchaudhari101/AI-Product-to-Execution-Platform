import { useEffect, useState } from 'react';
import { Check, FileSearch, FileText, ListChecks, Route, ShieldCheck, Sparkles, Users } from 'lucide-react';
import type { GenerationStage } from '@/api/types';
import { cn } from '@/lib/utils';

/**
 * Stage-based progress for PRD generation. There is no percentage: the backend reports real
 * checkpoints (preparing, drafting, validating, saving) and the AI writes personas, journeys and
 * requirements in a single pass, so those three stages are shown as running together while the AI
 * is drafting rather than pretending to tick them off one by one.
 */
type StageState = 'done' | 'active' | 'waiting';
interface StageDef {
  key: string;
  title: string;
  detail: string;
  icon: typeof Sparkles;
  /** Backend stages during which this step is running. */
  runsDuring: GenerationStage[];
}

const STAGES: StageDef[] = [
  { key: 'analyse', title: 'Analysing requirements', detail: 'Reading your brief and uploaded documents', icon: FileSearch, runsDuring: ['preparing'] },
  { key: 'needs', title: 'Identifying user needs', detail: 'Personas, goals and pain points', icon: Users, runsDuring: ['drafting'] },
  { key: 'journeys', title: 'Building user journeys', detail: 'Steps, decisions, alternative and failure paths, workflows', icon: Route, runsDuring: ['drafting'] },
  { key: 'structure', title: 'Structuring requirements', detail: 'Functional and non-functional requirements, epics, stories', icon: ListChecks, runsDuring: ['drafting'] },
  { key: 'generate', title: 'Generating the PRD', detail: 'Checking structure and links, then saving the version', icon: ShieldCheck, runsDuring: ['validating', 'saving'] },
];
const ORDER: GenerationStage[] = ['preparing', 'drafting', 'validating', 'saving'];

export function stageStates(stage: GenerationStage | null): StageState[] {
  const at = ORDER.indexOf(stage ?? 'preparing');
  return STAGES.map((s) => {
    const first = Math.min(...s.runsDuring.map((r) => ORDER.indexOf(r)));
    const last = Math.max(...s.runsDuring.map((r) => ORDER.indexOf(r)));
    return at > last ? 'done' : at >= first ? 'active' : 'waiting';
  });
}

const STAGE_HEADLINE: Record<GenerationStage, { title: string; text: string }> = {
  preparing: { title: 'Getting your inputs ready', text: 'Collecting the brief and the text extracted from your documents.' },
  drafting: { title: 'The AI is writing your PRD', text: 'Personas, user journeys, workflows and requirements are drafted together in one pass, so they stay consistent with each other.' },
  validating: { title: 'Checking the draft', text: 'Every ID, link and required section is validated before anything is saved.' },
  saving: { title: 'Saving the new version', text: 'Almost there. The PRD opens as soon as it is stored.' },
};

function useElapsed(since: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!since) return null;
  const secs = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, '0')}s`;
}

/** Segmented bar: one segment per stage. Done = solid, running = animated stripes, waiting = empty. */
function StageBar({ states, className }: { states: StageState[]; className?: string }) {
  return (
    <div className={cn('flex gap-1.5', className)} role="progressbar" aria-label="PRD generation progress" aria-valuetext={`${states.filter((s) => s === 'done').length} of ${states.length} stages complete`}>
      {states.map((st, i) => (
        <div key={STAGES[i].key} className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-primary-soft">
          <div
            className={cn(
              'absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out',
              st === 'done' && 'w-full bg-primary',
              st === 'active' && 'progress-stripes w-full animate-stripes bg-primary',
              st === 'waiting' && 'w-0',
            )}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * What the backend is doing right now, as a small graph: inputs feed the draft, the draft feeds the
 * parts of the PRD. Connectors run only while their stage is really active.
 */
function AssemblyGraph({ stage }: { stage: GenerationStage }) {
  const at = ORDER.indexOf(stage);
  const outputs = [{ icon: Users, y: 34 }, { icon: Route, y: 100 }, { icon: ListChecks, y: 166 }];
  const wire = (state: StageState) => cn('fill-none', state === 'waiting' ? 'stroke-border-strong' : 'stroke-primary', state === 'active' && 'animate-flow');
  const inputState: StageState = at > 0 ? 'done' : 'active';
  const outState: StageState = at > 1 ? 'done' : at === 1 ? 'active' : 'waiting';
  const node = 'absolute flex -translate-1/2 items-center justify-center border-2 bg-card transition-colors duration-500';
  return (
    <div className="relative mx-auto h-[200px] w-[420px] max-w-full" aria-hidden>
      <svg viewBox="0 0 420 200" preserveAspectRatio="none" className="absolute inset-0 size-full" strokeWidth="2.5" strokeLinecap="round">
        {[62, 138].map((y) => <path key={y} d={`M56 ${y} H100 Q114 ${y} 114 ${y < 100 ? 76 : 124} V${y < 100 ? 86 : 114} Q114 100 128 100 H170`} className={wire(inputState)} strokeDasharray={inputState === 'active' ? '6 8' : undefined} />)}
        {outputs.map(({ y }) => (
          <path key={y} d={y === 100 ? 'M250 100 H366' : `M296 100 Q310 100 310 ${y < 100 ? 86 : 114} V${y < 100 ? y + 14 : y - 14} Q310 ${y} 324 ${y} H366`} className={wire(outState)} strokeDasharray={outState === 'active' ? '6 8' : undefined} />
        ))}
      </svg>
      {[{ icon: FileText, y: 62 }, { icon: FileSearch, y: 138 }].map(({ icon: Icon, y }) => (
        <span key={y} className={cn(node, 'left-[9%] size-12 rounded-2xl border-primary bg-pink text-primary')} style={{ top: y }}><Icon className="size-5" /></span>
      ))}
      <span className={cn(node, 'top-1/2 left-1/2 size-20 rounded-full border-transparent bg-primary text-white ring-8 ring-pink', at < 2 && 'animate-pulse-ring')}>
        {at >= 2 ? <ShieldCheck className="size-8" strokeWidth={1.8} /> : <Sparkles className="size-8" strokeWidth={1.8} />}
      </span>
      {outputs.map(({ icon: Icon, y }) => (
        <span key={y} className={cn(node, 'left-[91%] size-12 rounded-2xl', outState === 'done' ? 'border-success bg-emerald-50 text-success-strong' : outState === 'active' ? 'border-primary text-primary' : 'border-dashed border-border-strong text-muted-foreground')} style={{ top: y }}>
          {outState === 'done' ? <Check className="size-5" strokeWidth={2.5} /> : <Icon className="size-5" />}
        </span>
      ))}
    </div>
  );
}

export function GenerationProgress({ stage, startedAt, compact = false }: { stage: GenerationStage | null; startedAt: string | null; compact?: boolean }) {
  const states = stageStates(stage);
  const elapsed = useElapsed(startedAt);
  const headline = STAGE_HEADLINE[stage ?? 'preparing'];
  const current = STAGES[states.findIndex((s) => s === 'active')] ?? STAGES[0];

  if (compact) {
    return (
      <div className="rounded-2xl border border-primary/20 bg-primary-soft/50 px-4 py-3.5" role="status" aria-live="polite">
        <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Sparkles className="size-4 animate-pulse text-primary" />
          <span className="font-display font-extrabold text-primary-strong">{headline.title}</span>
          <span className="text-muted-foreground">{current.title}…</span>
          {elapsed && <span className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">{elapsed}</span>}
        </div>
        <StageBar states={states} className="[&>div]:h-2" />
      </div>
    );
  }

  return (
    <div className="mx-auto mt-6 max-w-2xl animate-pop-in overflow-hidden rounded-3xl border bg-card shadow-lift" role="status" aria-live="polite">
      <div className="plan-paper border-b px-6 pt-8 pb-7 text-center sm:px-10">
        <AssemblyGraph stage={stage ?? 'preparing'} />
        <h3 className="mt-6 text-[32px] leading-tight font-extrabold tracking-[-0.03em] text-ink">{headline.title}</h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">{headline.text}</p>
      </div>
      <div className="px-6 pt-6 pb-7 sm:px-10">
        <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <span>
            Stage {states.filter((s) => s === 'done').length + 1} of {STAGES.length}: <span className="text-primary">{current.title}</span>
          </span>
          {elapsed && <span className="font-mono tabular-nums">{elapsed} elapsed</span>}
        </div>
        <StageBar states={states} />
        <ol className="mt-6 grid gap-2">
          {STAGES.map((s, i) => {
            const st = states[i];
            return (
              <li
                key={s.key}
                className={cn(
                  'flex items-center gap-3.5 rounded-2xl border px-3.5 py-2.5 transition-all duration-300',
                  st === 'active' && 'border-primary/30 bg-primary-soft/60',
                  st === 'done' && 'border-transparent bg-emerald-50/60',
                  st === 'waiting' && 'border-transparent opacity-55',
                )}
              >
                <span
                  className={cn(
                    'relative flex size-9 shrink-0 items-center justify-center rounded-full transition-all',
                    st === 'done' && 'bg-success text-white',
                    st === 'active' && 'animate-pulse-ring bg-primary text-white',
                    st === 'waiting' && 'bg-muted text-muted-foreground',
                  )}
                >
                  {st === 'done' ? <Check className="size-5 animate-pop-in" strokeWidth={3} /> : <s.icon className="size-[18px]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block font-display text-[15px] font-extrabold', st === 'active' ? 'text-primary-strong' : 'text-foreground')}>{s.title}</span>
                  <span className="block text-xs text-muted-foreground">{s.detail}</span>
                </span>
                <span className={cn('shrink-0 text-[13px] font-semibold', st === 'done' ? 'text-success' : st === 'active' ? 'text-primary' : 'text-muted-foreground')}>
                  {st === 'done' ? 'Done' : st === 'active' ? (
                    <span className="inline-flex items-center gap-1">
                      <span className="size-1.5 animate-bounce rounded-full bg-primary" />
                      <span className="size-1.5 animate-bounce rounded-full bg-primary [animation-delay:120ms]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-primary [animation-delay:240ms]" />
                    </span>
                  ) : 'Up next'}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <FileText className="size-3.5" /> Detailed PRDs can take a few minutes. This page updates by itself, so you can leave it open.
        </p>
      </div>
    </div>
  );
}
