import { useMemo } from 'react';
import { CheckCircle2, ChevronRight, CircleDashed, Lightbulb, MessageCircleQuestion, XCircle } from 'lucide-react';
import type { AssumptionReview, PrdContent, QuestionAnswer } from '@/api/types';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PriorityBadge } from '@/components/StatusBadge';
import { DocSection, Empty, IdTag, LevelBadge, SourceBadge } from './atoms';
import { DOC_SECTIONS, sectionCount, type DocSectionId } from './meta';

export interface DocViewProps {
  content: PrdContent;
  collapsed?: Set<string>;
  onToggle?: (id: string) => void;
  /** Sections changed by a pending AI proposal. */
  highlighted?: Set<string>;
  reviews?: AssumptionReview[];
  answers?: QuestionAnswer[];
  onOpenPanel?: (tab: 'assumptions' | 'questions') => void;
}

function Bullets({ items, className }: { items: string[]; className?: string }) {
  if (!items.length) return null;
  return (
    <ul className={cn('space-y-1.5', className)}>
      {items.map((t, i) => (
        <li key={i} className="flex gap-2.5"><span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-primary/50" /><span>{t}</span></li>
      ))}
    </ul>
  );
}

function Criteria({ items, label = 'acceptance criteria' }: { items: string[]; label?: string }) {
  if (!items.length) return null;
  return (
    <details className="group/ac mt-2">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-primary select-none">
        <ChevronRight className="size-3.5 transition-transform group-open/ac:rotate-90" /> {items.length} {label}
      </summary>
      <ul className="mt-2 space-y-1.5 border-l-2 border-primary/15 pl-3">
        {items.map((c, i) => (
          <li key={i} className="flex gap-2 text-[13px] text-foreground/80"><CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />{c}</li>
        ))}
      </ul>
    </details>
  );
}

const STATUS_ICON = {
  confirmed: <Badge variant="success"><CheckCircle2 />Confirmed</Badge>,
  rejected: <Badge variant="danger"><XCircle />Rejected</Badge>,
  pending: <Badge variant="warning"><CircleDashed />Pending review</Badge>,
};

/** The PRD as a readable, anchored document. Read-only: changes go through AI refinement. */
export function PrdDocumentView({ content: c, collapsed = new Set(), onToggle = () => undefined, highlighted, reviews = [], answers = [], onOpenPanel }: DocViewProps) {
  const reviewOf = useMemo(() => new Map(reviews.map((r) => [r.assumptionId, r])), [reviews]);
  const answerOf = useMemo(() => new Map(answers.map((a) => [a.questionId, a])), [answers]);
  const personaName = (id: string) => c.personas.find((p) => p.id === id)?.name;

  const render = (id: DocSectionId) => {
    switch (id) {
      case 'executiveSummary':
        return <div className="doc-prose whitespace-pre-line">{c.executiveSummary}</div>;
      case 'productVision':
        return <blockquote className="rounded-r-lg border-l-4 border-primary/60 bg-primary/[0.04] px-5 py-4 text-[16px] leading-7 font-medium text-foreground/90">{c.productVision}</blockquote>;
      case 'problemStatement':
        return <div className="doc-prose whitespace-pre-line">{c.problemStatement}</div>;
      case 'goals':
        return c.goals.length ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="doc-table">
              <thead><tr><th className="w-20">ID</th><th>Goal</th><th>Success metric</th><th className="w-36">Source</th></tr></thead>
              <tbody>
                {c.goals.map((g) => (
                  <tr key={g.id}>
                    <td><IdTag>{g.id}</IdTag></td>
                    <td className="font-medium">{g.goal}</td>
                    <td className="text-muted-foreground">{g.successMetric || '—'}</td>
                    <td><SourceBadge source={g.source} sourceRef={g.sourceRef} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No goals listed.</Empty>;
      case 'personas':
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {c.targetAudience.map((a, i) => <span key={i} className="rounded-full border bg-card px-3 py-1 text-[13px]">{a}</span>)}
            </div>
            {c.personas.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {c.personas.map((p) => (
                  <div key={p.id} className="rounded-xl border bg-card p-4">
                    <div className="flex items-start gap-3">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/80 to-violet-500 text-sm font-semibold text-white">{p.name.charAt(0)}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{p.name}</span><IdTag>{p.id}</IdTag></div>
                        <div className="text-[13px] text-muted-foreground">{p.role}</div>
                      </div>
                      <SourceBadge source={p.source} sourceRef={p.sourceRef} compact />
                    </div>
                    <p className="mt-3 text-sm text-foreground/80">{p.description}</p>
                    {(p.goals.length > 0 || p.painPoints.length > 0) && (
                      <div className="mt-3 grid gap-3 text-[13px] sm:grid-cols-2">
                        {p.goals.length > 0 && <div><div className="mb-1 text-xs font-medium text-muted-foreground">Goals</div><Bullets items={p.goals} /></div>}
                        {p.painPoints.length > 0 && <div><div className="mb-1 text-xs font-medium text-muted-foreground">Pain points</div><Bullets items={p.painPoints} /></div>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : <Empty>No personas yet. Ask the AI assistant to add personas.</Empty>}
          </div>
        );
      case 'scope':
        return <div className="doc-prose whitespace-pre-line">{c.scope.summary}</div>;
      case 'scopeItems':
        return (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-2.5 text-sm font-semibold"><span className="text-emerald-700">In scope</span><span className="text-xs text-muted-foreground">{c.scope.inScope.length}</span></div>
              <ul className="divide-y">
                {c.scope.inScope.map((s) => (
                  <li key={s.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2"><IdTag>{s.id}</IdTag><span className="text-sm font-medium">{s.feature}</span><span className="ml-auto flex gap-1.5"><PriorityBadge value={s.priority} /><SourceBadge source={s.source} sourceRef={s.sourceRef} compact /></span></div>
                    <p className="mt-1 text-[13px] text-muted-foreground">{s.description}</p>
                  </li>
                ))}
                {!c.scope.inScope.length && <li className="px-4 py-3 text-sm text-muted-foreground">None listed.</li>}
              </ul>
            </div>
            <div className="rounded-xl border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-2.5 text-sm font-semibold"><span className="text-muted-foreground">Out of scope</span><span className="text-xs text-muted-foreground">{c.scope.outOfScope.length}</span></div>
              <ul className="divide-y">
                {c.scope.outOfScope.map((s, i) => (
                  <li key={i} className="px-4 py-3">
                    <div className="flex items-center gap-2"><span className="text-sm font-medium">{s.feature}</span><span className="ml-auto"><SourceBadge source={s.source} sourceRef={s.sourceRef} compact /></span></div>
                    <p className="mt-1 text-[13px] text-muted-foreground">{s.reason}</p>
                  </li>
                ))}
                {!c.scope.outOfScope.length && <li className="px-4 py-3 text-sm text-muted-foreground">None listed.</li>}
              </ul>
            </div>
          </div>
        );
      case 'userJourneys':
        return c.userJourneys.length ? (
          <div className="space-y-3">
            {c.userJourneys.map((j) => (
              <div key={j.id} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2"><IdTag>{j.id}</IdTag><span className="font-semibold">{j.title}</span>{j.personaId && <Badge variant="outline">{personaName(j.personaId) ?? j.personaId}</Badge>}</div>
                <ol className="mt-3 space-y-2">
                  {j.steps.map((s, i) => (
                    <li key={i} className="flex gap-3 text-sm"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold tabular-nums">{i + 1}</span>{s}</li>
                  ))}
                </ol>
                <div className="mt-3 rounded-md bg-emerald-50/70 px-3 py-2 text-[13px] text-emerald-900"><span className="font-medium">Outcome: </span>{j.outcome}</div>
              </div>
            ))}
          </div>
        ) : <Empty>No user journeys yet.</Empty>;
      case 'functionalRequirements':
        return (
          <div className="overflow-x-auto rounded-lg border">
            <table className="doc-table">
              <thead><tr><th className="w-24">ID</th><th>Requirement</th><th className="w-32">Module</th><th className="w-24">Priority</th><th className="w-12 text-center">Src</th></tr></thead>
              <tbody>
                {c.functionalRequirements.map((r) => (
                  <tr key={r.id} id={`req-${r.id}`}>
                    <td><IdTag>{r.id}</IdTag></td>
                    <td>
                      <div className="font-medium">{r.title}</div>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">{r.description}</p>
                      {r.relatedStoryIds.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{r.relatedStoryIds.map((s) => <IdTag key={s} className="text-[10px]">{s}</IdTag>)}</div>}
                      <Criteria items={r.acceptanceCriteria} />
                    </td>
                    <td><Badge variant="secondary">{r.module}</Badge></td>
                    <td><PriorityBadge value={r.priority} /></td>
                    <td className="text-center"><SourceBadge source={r.source} sourceRef={r.sourceRef} compact /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'nonFunctionalRequirements':
        return (
          <div className="overflow-x-auto rounded-lg border">
            <table className="doc-table">
              <thead><tr><th className="w-24">ID</th><th>Requirement</th><th className="w-32">Category</th><th className="w-24">Priority</th><th className="w-12 text-center">Src</th></tr></thead>
              <tbody>
                {c.nonFunctionalRequirements.map((r) => (
                  <tr key={r.id}>
                    <td><IdTag>{r.id}</IdTag></td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2 font-medium">{r.title}{r.isAssumption && <Badge variant="violet"><Lightbulb />Target to confirm</Badge>}</div>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">{r.description}</p>
                      <Criteria items={r.acceptanceCriteria} />
                    </td>
                    <td><Badge variant="secondary" className="capitalize">{r.category}</Badge></td>
                    <td><PriorityBadge value={r.priority} /></td>
                    <td className="text-center"><SourceBadge source={r.source} sourceRef={r.sourceRef} compact /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'epics':
        return (
          <div className="grid gap-3 md:grid-cols-2">
            {c.epics.map((e) => (
              <div key={e.id} className="rounded-xl border bg-card p-4">
                <div className="flex items-center gap-2"><IdTag>{e.id}</IdTag><span className="font-semibold">{e.title}</span><span className="ml-auto text-xs text-muted-foreground">{c.userStories.filter((s) => s.epicId === e.id).length} stories</span></div>
                <p className="mt-2 text-sm text-muted-foreground">{e.description}</p>
                <div className="mt-3 rounded-md bg-emerald-50/70 px-3 py-2 text-[13px] text-emerald-900"><span className="font-medium">Business value: </span>{e.businessValue}</div>
              </div>
            ))}
          </div>
        );
      case 'userStories':
        return (
          <div className="space-y-6">
            {c.epics.map((e) => {
              const stories = c.userStories.filter((s) => s.epicId === e.id);
              if (!stories.length) return null;
              return (
                <div key={e.id}>
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><IdTag>{e.id}</IdTag>{e.title}<span className="font-normal text-muted-foreground">· {stories.length}</span></h3>
                  <div className="space-y-2">
                    {stories.map((s) => (
                      <div key={s.id} id={`story-${s.id}`} className="rounded-lg border bg-card px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2"><IdTag>{s.id}</IdTag><span className="text-sm font-medium">{s.title}</span><span className="ml-auto flex items-center gap-1.5"><PriorityBadge value={s.priority} /><SourceBadge source={s.source} sourceRef={s.sourceRef} compact /></span></div>
                        <p className="mt-1.5 text-[13px] text-foreground/80 italic">{s.description}</p>
                        <Criteria items={s.acceptanceCriteria} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        );
      case 'acceptanceCriteria': {
        const totalFr = c.functionalRequirements.reduce((n, r) => n + r.acceptanceCriteria.length, 0);
        const totalUs = c.userStories.reduce((n, s) => n + s.acceptanceCriteria.length, 0);
        return (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {totalFr} criteria on functional requirements and {totalUs} on user stories. Each requirement and story lists its own criteria above; this matrix shows how requirements trace to stories.
            </p>
            <div className="overflow-x-auto rounded-lg border">
              <table className="doc-table">
                <thead><tr><th className="w-24">Requirement</th><th>Title</th><th>Covered by stories</th><th className="w-24 text-right">Criteria</th></tr></thead>
                <tbody>
                  {c.functionalRequirements.map((r) => (
                    <tr key={r.id}>
                      <td><IdTag>{r.id}</IdTag></td>
                      <td className="text-[13px]">{r.title}</td>
                      <td>{r.relatedStoryIds.length ? <div className="flex flex-wrap gap-1">{r.relatedStoryIds.map((s) => <IdTag key={s}>{s}</IdTag>)}</div> : <span className="text-xs text-amber-700">No linked story</span>}</td>
                      <td className="text-right tabular-nums">{r.acceptanceCriteria.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }
      case 'businessRules':
        return c.businessRules.length ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="doc-table">
              <thead><tr><th className="w-20">ID</th><th>Rule</th><th>Rationale</th><th className="w-12 text-center">Src</th></tr></thead>
              <tbody>{c.businessRules.map((r) => (
                <tr key={r.id}><td><IdTag>{r.id}</IdTag></td><td className="font-medium">{r.rule}</td><td className="text-[13px] text-muted-foreground">{r.rationale || '—'}</td><td className="text-center"><SourceBadge source={r.source} sourceRef={r.sourceRef} compact /></td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty>No business rules yet.</Empty>;
      case 'technicalConstraints':
        return c.technicalConstraints.length ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="doc-table">
              <thead><tr><th className="w-20">ID</th><th>Constraint</th><th>Impact</th><th className="w-12 text-center">Src</th></tr></thead>
              <tbody>{c.technicalConstraints.map((r) => (
                <tr key={r.id}><td><IdTag>{r.id}</IdTag></td><td className="font-medium">{r.constraint}</td><td className="text-[13px] text-muted-foreground">{r.impact || '—'}</td><td className="text-center"><SourceBadge source={r.source} sourceRef={r.sourceRef} compact /></td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty>No technical constraints listed.</Empty>;
      case 'externalDependencies':
        return c.externalDependencies.length ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="doc-table">
              <thead><tr><th className="w-24">ID</th><th>Dependency</th><th className="w-40">Type</th><th>Purpose</th><th className="w-12 text-center">Src</th></tr></thead>
              <tbody>{c.externalDependencies.map((d) => (
                <tr key={d.id}><td><IdTag>{d.id}</IdTag></td><td className="font-medium">{d.name}</td><td><Badge variant="secondary">{d.type.replace(/_/g, ' ')}</Badge></td><td className="text-[13px] text-muted-foreground">{d.purpose}</td><td className="text-center"><SourceBadge source={d.source} sourceRef={d.sourceRef} compact /></td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty>No external dependencies listed.</Empty>;
      case 'assumptions':
        return c.assumptions.length ? (
          <div className="space-y-2">
            {c.assumptions.map((a) => {
              const r = reviewOf.get(a.id);
              return (
                <div key={a.id} className={cn('rounded-lg border bg-card px-4 py-3', r?.status === 'rejected' && 'bg-red-50/40', r?.status === 'confirmed' && 'bg-emerald-50/40')}>
                  <div className="flex flex-wrap items-start gap-2">
                    <IdTag>{a.id}</IdTag>
                    <span className={cn('min-w-0 flex-1 text-sm font-medium', r?.status === 'rejected' && 'text-muted-foreground line-through')}>{a.statement}</span>
                    {STATUS_ICON[r?.status ?? 'pending']}
                  </div>
                  {(a.rationale || r?.note) && (
                    <div className="mt-1.5 space-y-1 pl-1 text-[13px] text-muted-foreground">
                      {a.rationale && <p>{a.rationale}</p>}
                      {r?.note && <p className="text-foreground/80"><span className="font-medium">Your note: </span>{r.note}</p>}
                    </div>
                  )}
                </div>
              );
            })}
            {onOpenPanel && <Button variant="outline" size="sm" onClick={() => onOpenPanel('assumptions')}><Lightbulb /> Review assumptions</Button>}
          </div>
        ) : <Empty>No open assumptions.</Empty>;
      case 'clarificationQuestions':
        return c.clarificationQuestions.length ? (
          <div className="space-y-2">
            {c.clarificationQuestions.map((q) => {
              const a = answerOf.get(q.id);
              const text = a ? [a.selectedOptions.join(', '), a.answer].filter(Boolean).join(' · ') : '';
              return (
                <div key={q.id} className="rounded-lg border bg-card px-4 py-3">
                  <div className="flex flex-wrap items-start gap-2">
                    <IdTag>{q.id}</IdTag>
                    <span className="min-w-0 flex-1 text-sm font-medium">{q.question}</span>
                    <Badge variant={q.required ? 'danger' : 'secondary'}>{q.required ? 'Required' : 'Optional'}</Badge>
                  </div>
                  {text ? <p className="mt-1.5 text-[13px] text-emerald-800"><span className="font-medium">Your answer: </span>{text}</p> : <p className="mt-1.5 text-[13px] text-amber-700">Not answered yet</p>}
                </div>
              );
            })}
            {onOpenPanel && <Button variant="outline" size="sm" onClick={() => onOpenPanel('questions')}><MessageCircleQuestion /> Answer questions</Button>}
          </div>
        ) : <Empty>No open questions.</Empty>;
      case 'risks':
        return c.risks.length ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="doc-table">
              <thead><tr><th className="w-20">ID</th><th>Risk</th><th className="w-40">Assessment</th><th>Mitigation</th></tr></thead>
              <tbody>{c.risks.map((r) => (
                <tr key={r.id}><td><IdTag>{r.id}</IdTag></td><td className="font-medium">{r.risk}</td><td><div className="flex flex-col items-start gap-1"><LevelBadge value={r.likelihood} label="Likelihood" /><LevelBadge value={r.impact} label="Impact" /></div></td><td className="text-[13px] text-muted-foreground">{r.mitigation}</td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty>No risks listed yet.</Empty>;
      case 'mvpRecommendations':
        return (
          <div className="space-y-3">
            <div className="doc-prose whitespace-pre-line">{c.mvpRecommendations.summary}</div>
            {c.mvpRecommendations.recommendations.map((m) => (
              <div key={m.id} className="rounded-lg border bg-card px-4 py-3">
                <div className="flex flex-wrap items-center gap-2"><IdTag>{m.id}</IdTag><span className="text-sm font-semibold">{m.recommendation}</span></div>
                <p className="mt-1 text-[13px] text-muted-foreground">{m.rationale}</p>
                {m.relatedIds.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{m.relatedIds.map((r) => <IdTag key={r} className="text-[10px]">{r}</IdTag>)}</div>}
              </div>
            ))}
          </div>
        );
    }
  };

  const isHighlighted = (id: DocSectionId) => {
    if (!highlighted) return false;
    if (id === 'scopeItems') return highlighted.has('scope');
    if (id === 'personas') return highlighted.has('personas') || highlighted.has('targetAudience');
    return highlighted.has(id);
  };

  return (
    <div>
      {DOC_SECTIONS.map((s, i) => (
        <DocSection
          key={s.id}
          id={s.id}
          index={i + 1}
          title={s.title}
          icon={s.icon}
          count={sectionCount(c, s.id)}
          collapsed={collapsed.has(s.id)}
          onToggle={() => onToggle(s.id)}
          highlighted={isHighlighted(s.id)}
        >
          {render(s.id)}
        </DocSection>
      ))}
    </div>
  );
}
