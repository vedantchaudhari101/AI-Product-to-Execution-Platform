import { useMemo } from 'react';
import { ArrowRight, Rocket, Sparkles } from 'lucide-react';
import type { PrdContent, Priority } from '@/api/types';
import { cn } from '@/lib/utils';
import { EmptyState } from '@/components/EmptyState';
import { PriorityBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { IdTag } from './atoms';

interface Target { title: string; anchor: string; priority?: Priority }

/** Everything a recommendation can point at, by ID, with where it lives in the document. */
export function indexTargets(c: PrdContent): Map<string, Target> {
  const m = new Map<string, Target>();
  c.functionalRequirements.forEach((r) => m.set(r.id, { title: r.title, anchor: `req-${r.id}`, priority: r.priority }));
  c.userStories.forEach((s) => m.set(s.id, { title: s.title, anchor: `story-${s.id}`, priority: s.priority }));
  c.nonFunctionalRequirements.forEach((r) => m.set(r.id, { title: r.title, anchor: 'nonFunctionalRequirements', priority: r.priority }));
  c.epics.forEach((e) => m.set(e.id, { title: e.title, anchor: 'epics' }));
  c.goals.forEach((g) => m.set(g.id, { title: g.goal, anchor: 'goals' }));
  c.risks.forEach((r) => m.set(r.id, { title: r.risk, anchor: 'risks' }));
  c.userJourneys.forEach((j) => m.set(j.id, { title: j.title, anchor: 'userJourneys' }));
  c.assumptions.forEach((a) => m.set(a.id, { title: a.statement, anchor: 'assumptions' }));
  c.workflows.forEach((w) => m.set(w.id, { title: w.name, anchor: 'workflows' }));
  c.personas.forEach((p) => m.set(p.id, { title: `${p.name}, ${p.role}`, anchor: 'personas' }));
  c.businessRules.forEach((r) => m.set(r.id, { title: r.rule, anchor: 'businessRules' }));
  c.technicalConstraints.forEach((t) => m.set(t.id, { title: t.constraint, anchor: 'technicalConstraints' }));
  c.externalDependencies.forEach((d) => m.set(d.id, { title: d.name, anchor: 'externalDependencies' }));
  c.clarificationQuestions.forEach((q) => m.set(q.id, { title: q.question, anchor: 'clarificationQuestions' }));
  return m;
}

const CUT: { key: Priority; label: string; hint: string; bar: string }[] = [
  { key: 'must', label: 'Must', hint: 'The release fails without these', bar: 'bg-primary' },
  { key: 'should', label: 'Should', hint: 'Important, but survivable', bar: 'bg-primary/55' },
  { key: 'could', label: 'Could', hint: 'Only if time allows', bar: 'bg-pink-strong' },
  { key: 'wont', label: 'Won’t', hint: 'Not in this release', bar: 'bg-border-strong' },
];

/** The release cut: every functional requirement as one block, stacked by priority. */
function ReleaseCut({ content, onOpen }: { content: PrdContent; onOpen: (anchor: string) => void }) {
  const reqs = content.functionalRequirements;
  if (!reqs.length) return null;
  return (
    <section aria-labelledby="cut-title" className="animate-rise rounded-[28px] border bg-card p-5 shadow-soft sm:p-7">
      <h3 id="cut-title" className="text-xl font-extrabold">Where the release line falls</h3>
      <p className="mt-1 text-sm text-muted-foreground">All {reqs.length} functional requirements by priority. Choose one to read it.</p>
      <div className="mt-6 grid gap-5">
        {CUT.map((c) => {
          const list = reqs.filter((r) => r.priority === c.key);
          if (!list.length) return null;
          return (
            <div key={c.key} className="grid gap-x-6 gap-y-2 md:grid-cols-[170px_1fr]">
              <div>
                <div className="font-display text-lg leading-tight font-extrabold">{c.label} <span className="text-muted-foreground tabular-nums">{list.length}</span></div>
                <div className="text-[13px] text-muted-foreground">{c.hint}</div>
              </div>
              <ul className="flex flex-wrap gap-2">
                {list.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => onOpen(`req-${r.id}`)} className="group relative cursor-pointer overflow-hidden rounded-xl border bg-card px-3.5 pt-3 pb-2.5 text-left text-sm font-medium outline-none transition-[translate,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lift focus-visible:ring-4 focus-visible:ring-primary/25">
                      <span aria-hidden className={cn('absolute inset-x-0 top-0 h-1', c.bar)} />
                      {r.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** MVP advice as a wiring diagram: each recommendation on the left, the work it affects on the right. */
export function RecommendationsView({ content, canAsk, onOpen, onAsk }: { content: PrdContent; canAsk: boolean; onOpen: (anchor: string) => void; onAsk: (prompt: string) => void }) {
  const targets = useMemo(() => indexTargets(content), [content]);
  const { summary, recommendations } = content.mvpRecommendations;
  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-8 pb-24 sm:px-6 lg:px-10">
      <div className="mb-10 w-fit max-w-[760px]" data-quiet>
        <h2 className="text-[40px] leading-[1.03] font-extrabold tracking-[-0.035em] text-ink sm:text-[52px]">What to ship first</h2>
        {summary && <p className="mt-3 text-[17px] leading-relaxed whitespace-pre-line text-foreground/70">{summary}</p>}
      </div>
      <div className="grid gap-6">
        {recommendations.length ? (
          <ul className="grid gap-5">
            {recommendations.map((m, i) => {
              const linked = m.relatedIds.map((id) => ({ id, ...targets.get(id) }));
              return (
                <li key={m.id} className="grid animate-rise lg:grid-cols-[minmax(0,1.15fr)_72px_minmax(0,1fr)]" style={{ animationDelay: `${i * 70}ms` }}>
                  <article className="ink-slab flex flex-col rounded-[28px] p-6 shadow-slab sm:p-7">
                    <span className="font-mono text-[13px] text-pink/70">{m.id}</span>
                    <h3 className="mt-2 text-2xl leading-[1.15] font-extrabold tracking-[-0.025em] text-pretty">{m.recommendation}</h3>
                    <p className="mt-2.5 text-[15px] leading-relaxed text-white/65">{m.rationale}</p>
                    {canAsk && (
                      <div className="mt-auto pt-5">
                        <Button size="sm" variant="secondary" onClick={() => onAsk(`Apply recommendation ${m.id} to the PRD: ${m.recommendation}`)}><Sparkles /> Apply with AI</Button>
                      </div>
                    )}
                  </article>
                  {linked.length > 0 && (
                    <>
                      <svg aria-hidden className="hidden h-full w-full lg:block" viewBox="0 0 72 100" preserveAspectRatio="none">
                        {linked.map((l, k) => {
                          const y = ((k + 0.5) / linked.length) * 100;
                          return <path key={l.id} d={`M0 50 C36 50 36 ${y} 72 ${y}`} fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray="6 8" strokeLinecap="round" className="ambient animate-flow stroke-primary/55" />;
                        })}
                      </svg>
                      <ul className="grid gap-2.5 max-lg:mt-2.5 max-lg:pl-6">
                        {linked.map((l) => (
                          <li key={l.id} className="flex items-center">
                            <button
                              type="button"
                              disabled={!l.anchor}
                              onClick={() => l.anchor && onOpen(l.anchor)}
                              className="group flex w-full cursor-pointer items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left shadow-soft outline-none transition-[translate,border-color,box-shadow] duration-200 enabled:hover:translate-x-1 enabled:hover:border-primary/40 enabled:hover:shadow-lift focus-visible:ring-4 focus-visible:ring-primary/25 disabled:cursor-default"
                            >
                              <IdTag>{l.id}</IdTag>
                              <span className={cn('line-clamp-2 min-w-0 flex-1 text-sm', l.title ? 'font-medium' : 'text-muted-foreground')}>{l.title ?? 'Not in this version'}</span>
                              {l.priority && <PriorityBadge value={l.priority} />}
                              {l.anchor && <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={Rocket} title="No recommendations in this version" description="Ask the AI assistant what to ship first and it will add them." action={canAsk && <Button onClick={() => onAsk('Add MVP recommendations: what should ship first, and why.')}><Sparkles /> Ask for recommendations</Button>} />
        )}
        <ReleaseCut content={content} onOpen={onOpen} />
      </div>
    </div>
  );
}
