import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Flag, GitBranch, MonitorSmartphone, Play, Shuffle, Square, Target, Zap } from 'lucide-react';
import type { JourneyScenario, Persona, UserJourney, Workflow, WorkflowStep } from '@/api/types';
import { cn } from '@/lib/utils';
import { Empty, IdTag, SourceBadge } from './atoms';

/** Pill tabs used to switch between journeys or workflows without making the document very long. */
function PillTabs<T extends { id: string }>({ items, value, onChange, label, render }: { items: T[]; value: string; onChange: (id: string) => void; label: string; render: (item: T) => React.ReactNode }) {
  if (items.length < 2) return null;
  return (
    <div role="tablist" aria-label={label} className="mb-4 flex flex-wrap gap-2">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          onClick={() => onChange(item.id)}
          className={cn(
            'inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-left text-[13px] font-semibold transition-all hover:-translate-y-px',
            value === item.id
              ? 'border-primary bg-primary text-white shadow-[0_3px_0_0_var(--primary-strong)]'
              : 'border-border bg-card text-foreground/80 shadow-[0_3px_0_0_var(--border)] hover:border-primary/40 hover:text-primary-strong',
          )}
        >
          {render(item)}
        </button>
      ))}
    </div>
  );
}

const PERSONA_TONES = ['bg-primary text-white', 'bg-pink text-primary', 'bg-amber-100 text-amber-800', 'bg-emerald-100 text-emerald-800', 'bg-sky-100 text-sky-800'];

function PersonaChip({ persona, fallbackId, index }: { persona?: Persona; fallbackId: string; index: number }) {
  if (!persona && !fallbackId) return null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full border bg-card py-0.5 pr-3 pl-0.5 text-[13px]">
      <span className={cn('flex size-6 items-center justify-center rounded-full font-display text-xs font-extrabold', PERSONA_TONES[index % PERSONA_TONES.length])}>
        {(persona?.name ?? fallbackId).charAt(0)}
      </span>
      <span className="font-semibold">{persona?.name ?? fallbackId}</span>
      {persona?.role && <span className="text-muted-foreground">· {persona.role}</span>}
    </span>
  );
}

function ScenarioCard({ s }: { s: JourneyScenario }) {
  const failure = s.type === 'failure';
  return (
    <div className={cn('rounded-xl border-2 px-3.5 py-2.5 text-[13px]', failure ? 'border-red-200 bg-red-50/70' : 'border-amber-200 bg-amber-50/70')}>
      <div className={cn('mb-0.5 flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase', failure ? 'text-red-700' : 'text-amber-700')}>
        {failure ? <AlertTriangle className="size-3.5" /> : <Shuffle className="size-3.5" />}
        {failure ? 'Failure' : 'Alternative path'}
      </div>
      <div className="font-semibold text-foreground">{s.trigger}</div>
      <div className="mt-0.5 text-foreground/75">{s.handling}</div>
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function JourneyDetail({ j, personas }: { j: UserJourney; personas: Persona[] }) {
  const personaIndex = personas.findIndex((p) => p.id === j.personaId);
  const anywhere = j.scenarios.filter((s) => s.atStep < 1 || s.atStep > j.steps.length);
  const failures = j.scenarios.filter((s) => s.type === 'failure').length;
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
      <div className="hero-wash border-b px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <IdTag className="bg-white/70">{j.id}</IdTag>
          <h3 className="text-lg font-extrabold">{j.title}</h3>
          <span className="ml-auto"><SourceBadge source={j.source} sourceRef={j.sourceRef} compact /></span>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <PersonaChip persona={personas[personaIndex]} fallbackId={j.personaId} index={Math.max(0, personaIndex)} />
          <span className="text-xs font-medium text-muted-foreground">
            {plural(j.steps.length, 'step')} · {plural(j.steps.filter((s) => s.decision).length, 'decision point')} · {plural(j.scenarios.length - failures, 'alternative')} · {plural(failures, 'failure case')}
          </span>
        </div>
        {(j.goal || j.trigger) && (
          <div className="mt-3 grid gap-2 text-[13px] sm:grid-cols-2">
            {j.goal && <div className="flex gap-2"><Target className="mt-0.5 size-4 shrink-0 text-primary" /><span><span className="font-semibold">Goal: </span>{j.goal}</span></div>}
            {j.trigger && <div className="flex gap-2"><Zap className="mt-0.5 size-4 shrink-0 text-primary" /><span><span className="font-semibold">Trigger: </span>{j.trigger}</span></div>}
          </div>
        )}
      </div>

      <ol className="px-5 pt-5">
        {j.steps.map((step, i) => {
          const branches = j.scenarios.filter((s) => s.atStep === i + 1);
          return (
            <li key={i} className="relative flex gap-4 pb-5">
              <span className="absolute top-10 bottom-0 left-[17px] w-1 rounded-full bg-primary/15" aria-hidden />
              <span className="relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-extrabold text-white shadow-[0_3px_0_0_var(--primary-strong)]">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 pt-1">
                <div className="text-[15px] font-semibold text-ink">{step.action}</div>
                {step.systemResponse && (
                  <div className="mt-1 flex gap-1.5 text-[13px] text-muted-foreground">
                    <MonitorSmartphone className="mt-0.5 size-3.5 shrink-0 text-primary/70" />
                    <span><span className="sr-only">Product response: </span>{step.systemResponse}</span>
                  </div>
                )}
                {step.decision && (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-pink px-2.5 py-1 text-[13px] font-semibold text-primary-strong">
                    <span className="size-2.5 rotate-45 rounded-[2px] bg-primary" aria-hidden />
                    Decision: {step.decision}
                  </div>
                )}
                {branches.length > 0 && (
                  <div className="mt-3 grid gap-2 border-l-2 border-dashed border-border-strong pl-3">
                    {branches.map((s, k) => <ScenarioCard key={k} s={s} />)}
                  </div>
                )}
              </div>
            </li>
          );
        })}
        <li className="relative flex gap-4 pb-5">
          <span className="relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full bg-success text-white shadow-[0_3px_0_0_var(--success-strong)]">
            <Flag className="size-4" strokeWidth={2.4} />
          </span>
          <div className="min-w-0 flex-1 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-[14px] text-emerald-900">
            <span className="font-bold">Outcome: </span>{j.outcome}
          </div>
        </li>
      </ol>

      {(anywhere.length > 0 || j.relatedRequirementIds.length > 0) && (
        <div className="space-y-3 border-t bg-canvas px-5 py-4">
          {anywhere.length > 0 && (
            <div>
              <div className="mb-2 text-[11px] font-bold tracking-wider text-muted-foreground uppercase">Can happen at any point</div>
              <div className="grid gap-2 sm:grid-cols-2">{anywhere.map((s, k) => <ScenarioCard key={k} s={s} />)}</div>
            </div>
          )}
          {j.relatedRequirementIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span className="mr-1 font-semibold">Requirements exercised:</span>
              {j.relatedRequirementIds.map((r) => (
                <a key={r} href={`#req-${r}`} className="rounded-md transition-transform hover:-translate-y-px"><IdTag className="hover:border-primary/40 hover:text-primary">{r}</IdTag></a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Personas' step-by-step journeys with decision points and alternative/failure branches. */
export function JourneyMap({ journeys, personas }: { journeys: UserJourney[]; personas: Persona[] }) {
  const [selected, setSelected] = useState(journeys[0]?.id ?? '');
  if (!journeys.length) return <Empty>No user journeys yet. Ask the AI assistant to add journeys for each persona.</Empty>;
  const current = journeys.find((j) => j.id === selected) ?? journeys[0];
  return (
    <div>
      <PillTabs
        items={journeys}
        value={current.id}
        onChange={setSelected}
        label="User journeys"
        render={(j) => (
          <>
            <span className="font-mono text-[11px] opacity-70">{j.id}</span>
            <span className="max-w-56 truncate">{j.title}</span>
          </>
        )}
      />
      <div key={current.id} className="animate-fade-in">
        <JourneyDetail j={current} personas={personas} />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Workflow diagram: a layered top-to-bottom flowchart. Steps are placed in rows by their distance
 * from the start step; edges are drawn as SVG curves between measured node positions.
 * --------------------------------------------------------------------------------------------- */

const NODE_STYLE: Record<WorkflowStep['type'], { box: string; icon: typeof Play; label: string }> = {
  start: { box: 'rounded-full border-2 border-success bg-emerald-50 text-emerald-900', icon: Play, label: 'Start' },
  action: { box: 'rounded-2xl border-2 border-border-strong bg-card text-foreground shadow-[0_3px_0_0_var(--border-strong)]', icon: ArrowRight, label: 'Step' },
  decision: { box: 'rounded-2xl border-2 border-primary bg-primary-soft text-primary-strong shadow-[0_3px_0_0_rgb(96_42_197/0.35)]', icon: GitBranch, label: 'Decision' },
  end: { box: 'rounded-full border-2 border-ink bg-ink text-white', icon: Square, label: 'End' },
};

export function layoutWorkflow(steps: WorkflowStep[]): WorkflowStep[][] {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const depth = new Map<string, number>();
  const start = steps.find((s) => s.type === 'start') ?? steps[0];
  if (!start) return [];
  // Breadth-first depth from the start: loops (e.g. "retry") point back up instead of growing forever.
  const queue = [start.id];
  depth.set(start.id, 0);
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of byId.get(id)?.next ?? []) {
      if (byId.has(n.to) && !depth.has(n.to)) {
        depth.set(n.to, depth.get(id)! + 1);
        queue.push(n.to);
      }
    }
  }
  // Steps the start can't reach still get shown, below everything else.
  let extra = Math.max(0, ...depth.values()) + 1;
  for (const s of steps) if (!depth.has(s.id)) depth.set(s.id, extra++);
  const rows: WorkflowStep[][] = [];
  for (const s of steps) (rows[depth.get(s.id)!] ??= []).push(s);
  return rows.filter(Boolean);
}

type Edge = { key: string; d: string; label: string; lx: number; ly: number; back: boolean };

function WorkflowDiagram({ wf }: { wf: Workflow }) {
  const rows = useMemo(() => layoutWorkflow(wf.steps), [wf.steps]);
  const rowOf = useMemo(() => new Map(rows.flatMap((r, i) => r.map((s) => [s.id, i] as const))), [rows]);
  const boxRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLDivElement>());
  const [edges, setEdges] = useState<Edge[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [focus, setFocus] = useState<string | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      const base = box.getBoundingClientRect();
      const rect = (id: string) => {
        const el = nodeRefs.current.get(id);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
      };
      const out: Edge[] = [];
      for (const s of wf.steps) {
        const a = rect(s.id);
        if (!a) continue;
        s.next.forEach((n, i) => {
          const b = rect(n.to);
          if (!b) return;
          const down = (rowOf.get(n.to) ?? 0) > (rowOf.get(s.id) ?? 0);
          if (down) {
            const sx = a.x + a.w / 2 + (s.next.length > 1 ? (i - (s.next.length - 1) / 2) * 18 : 0);
            const sy = a.y + a.h;
            const tx = b.x + b.w / 2;
            const ty = b.y - 4;
            const dy = Math.max(24, (ty - sy) / 2);
            out.push({ key: `${s.id}-${i}`, d: `M ${sx} ${sy} C ${sx} ${sy + dy}, ${tx} ${ty - dy}, ${tx} ${ty}`, label: n.condition, lx: (sx + tx) / 2, ly: (sy + ty) / 2, back: false });
          } else {
            // Loop back (or sideways): route around the right-hand side of both nodes.
            const sx = a.x + a.w;
            const sy = a.y + a.h / 2;
            const tx = b.x + b.w + 4;
            const ty = b.y + b.h / 2;
            const bulge = Math.max(sx, tx) + 48;
            out.push({ key: `${s.id}-${i}`, d: `M ${sx} ${sy} C ${bulge} ${sy}, ${bulge} ${ty}, ${tx} ${ty}`, label: n.condition, lx: bulge - 10, ly: (sy + ty) / 2, back: true });
          }
        });
      }
      setEdges(out);
      setSize({ w: box.scrollWidth, h: box.scrollHeight });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    nodeRefs.current.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [wf.steps, rowOf]);

  const labelOf = (id: string) => wf.steps.find((s) => s.id === id)?.label ?? id;
  const related = (id: string) => focus !== null && (focus === id || wf.steps.find((s) => s.id === focus)?.next.some((n) => n.to === id));

  return (
    <div className="dot-grid relative overflow-x-auto rounded-2xl border bg-canvas p-6 scrollbar-thin">
      <div ref={boxRef} className="relative mx-auto flex w-fit min-w-full flex-col items-center gap-16 pr-16">
        <svg className="pointer-events-none absolute inset-0 overflow-visible" width={size.w} height={size.h} aria-hidden>
          <defs>
            <marker id={`arrow-${wf.id}`} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#602ac5" />
            </marker>
          </defs>
          {edges.map((e) => (
            <path
              key={e.key}
              d={e.d}
              fill="none"
              stroke="#602ac5"
              strokeOpacity={focus && !e.key.startsWith(`${focus}-`) ? 0.15 : 0.55}
              strokeWidth={2.25}
              strokeDasharray={e.back ? '6 5' : undefined}
              markerEnd={`url(#arrow-${wf.id})`}
              className="transition-[stroke-opacity] duration-200"
            />
          ))}
        </svg>
        {edges.filter((e) => e.label).map((e) => (
          <span
            key={`l-${e.key}`}
            style={{ left: e.lx, top: e.ly }}
            className={cn(
              'pointer-events-none absolute z-10 w-max max-w-44 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-primary/30 bg-white px-2 py-0.5 text-center text-[11px] leading-tight font-bold text-primary-strong shadow-sm transition-opacity',
              focus && !e.key.startsWith(`${focus}-`) && 'opacity-30',
            )}
          >
            {e.label}
          </span>
        ))}
        {rows.map((row, r) => (
          <div key={r} className="relative flex items-start justify-center gap-10">
            {row.map((s) => {
              const style = NODE_STYLE[s.type];
              return (
                <div
                  key={s.id}
                  ref={(el) => {
                    if (el) nodeRefs.current.set(s.id, el);
                    else nodeRefs.current.delete(s.id);
                  }}
                  tabIndex={0}
                  onMouseEnter={() => setFocus(s.id)}
                  onMouseLeave={() => setFocus(null)}
                  onFocus={() => setFocus(s.id)}
                  onBlur={() => setFocus(null)}
                  className={cn(
                    'relative z-10 w-52 px-4 py-2.5 text-center outline-none transition-all duration-200 hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-primary/25',
                    style.box,
                    focus && !related(s.id) && 'opacity-45',
                  )}
                >
                  <div className="mb-0.5 flex items-center justify-center gap-1 text-[10px] font-bold tracking-wider uppercase opacity-70">
                    <style.icon className="size-3" /> {style.label} · {s.id}
                  </div>
                  <div className="text-[13px] leading-snug font-semibold">{s.label}</div>
                  {s.actor && <div className={cn('mt-1 text-[11px] font-medium', s.type === 'end' ? 'text-white/70' : 'text-muted-foreground')}>{s.actor}</div>}
                  {s.next.length > 0 && (
                    <span className="sr-only">
                      Next: {s.next.map((n) => `${n.condition ? `${n.condition}: ` : ''}${n.to} ${labelOf(n.to)}`).join('; ')}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Operational workflows as flowcharts with labelled decision branches. */
export function WorkflowList({ workflows, journeys }: { workflows: Workflow[]; journeys: UserJourney[] }) {
  const [selected, setSelected] = useState(workflows[0]?.id ?? '');
  if (!workflows.length) return <Empty>No workflows yet. Ask the AI assistant to map the key workflows and their decision points.</Empty>;
  const wf = workflows.find((w) => w.id === selected) ?? workflows[0];
  const decisions = wf.steps.filter((s) => s.type === 'decision').length;
  return (
    <div>
      <PillTabs
        items={workflows}
        value={wf.id}
        onChange={setSelected}
        label="Workflows"
        render={(w) => (
          <>
            <span className="font-mono text-[11px] opacity-70">{w.id}</span>
            <span className="max-w-56 truncate">{w.name}</span>
          </>
        )}
      />
      <div key={wf.id} className="animate-fade-in space-y-4">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <IdTag>{wf.id}</IdTag>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-extrabold">{wf.name}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">{wf.description}</p>
          </div>
          <SourceBadge source={wf.source} sourceRef={wf.sourceRef} compact />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {wf.trigger && <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1"><Zap className="size-3.5 text-primary" /><span className="font-semibold">Trigger:</span> {wf.trigger}</span>}
          {wf.actors.map((a) => <span key={a} className="rounded-full border bg-card px-2.5 py-0.5 font-medium">{a}</span>)}
          <span className="text-xs text-muted-foreground">{plural(wf.steps.length, 'step')} · {plural(decisions, 'decision')}</span>
        </div>
        <WorkflowDiagram wf={wf} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-full border-2 border-success bg-emerald-50" />Start</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-md border-2 border-border-strong bg-card" />Step</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-md border-2 border-primary bg-primary-soft" />Decision</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-full bg-ink" />End</span>
          <span className="inline-flex items-center gap-1.5"><svg width="22" height="6" aria-hidden><path d="M0 3 H22" stroke="#602ac5" strokeOpacity="0.6" strokeWidth="2" strokeDasharray="5 4" /></svg>Loops back</span>
          <span className="ml-auto">Hover a step to trace its branches.</span>
        </div>
        {wf.relatedJourneyIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="mr-1 font-semibold">Supports journeys:</span>
            {wf.relatedJourneyIds.map((id) => (
              <span key={id} className="inline-flex items-center gap-1"><IdTag>{id}</IdTag>{journeys.find((j) => j.id === id)?.title}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
