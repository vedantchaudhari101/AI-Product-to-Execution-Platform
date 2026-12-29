import { useEffect, useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import type { PrdContent, ReviewSummary } from '@/api/types';
import { cn } from '@/lib/utils';
import { DOC_SECTIONS, sectionCount } from './meta';

/** Tracks which section is in view, for the table of contents. */
export function useActiveSection(ids: readonly string[]) {
  const [active, setActive] = useState<string>(ids[0] ?? '');
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    if (!els.length || typeof IntersectionObserver === 'undefined') return;
    const visible = new Map<string, number>();
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : Infinity);
        const best = [...visible.entries()].filter(([, top]) => top !== Infinity).sort((a, b) => a[1] - b[1])[0];
        if (best) setActive(best[0]);
      },
      { rootMargin: '-80px 0px -60% 0px', threshold: 0 },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [ids]);
  return active;
}

const ids = DOC_SECTIONS.map((s) => s.id);

export function SectionNav({
  content, review, highlighted, onJump, allCollapsed, onToggleAll,
}: {
  content: PrdContent;
  review: ReviewSummary;
  highlighted?: Set<string>;
  onJump: (id: string) => void;
  allCollapsed: boolean;
  onToggleAll: () => void;
}) {
  const active = useActiveSection(ids);
  const at = DOC_SECTIONS.findIndex((s) => s.id === active);
  return (
    <nav aria-label="PRD sections" className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <span className="font-display text-[15px] font-bold text-ink">Contents</span>
        <button type="button" onClick={onToggleAll} className="cursor-pointer rounded-lg p-1.5 text-muted-foreground hover:bg-primary-soft hover:text-primary" aria-label={allCollapsed ? 'Expand all sections' : 'Collapse all sections'} title={allCollapsed ? 'Expand all' : 'Collapse all'}>
          {allCollapsed ? <ChevronsUpDown className="size-3.5" /> : <ChevronsDownUp className="size-3.5" />}
        </button>
      </div>
      <ol className="flex-1 overflow-y-auto px-2 pb-4 scrollbar-thin">
        {DOC_SECTIONS.map((s, i) => {
          const count = sectionCount(content, s.id);
          const badge =
            s.id === 'assumptions' && review.assumptions.pending > 0 ? review.assumptions.pending
              : s.id === 'clarificationQuestions' && review.questions.total - review.questions.answered > 0 ? review.questions.total - review.questions.answered
                : null;
          const changed = highlighted?.has(s.id) || (s.id === 'personas' && highlighted?.has('targetAudience'));
          return (
            <li key={s.id} className="relative">
              {/* Track behind the points: filled up to the section being read. */}
              {i > 0 && <span aria-hidden className={cn('absolute top-0 left-[19px] h-1/2 w-0.5 transition-colors duration-300', i <= at ? 'bg-primary' : 'bg-border')} />}
              {i < DOC_SECTIONS.length - 1 && <span aria-hidden className={cn('absolute bottom-0 left-[19px] h-1/2 w-0.5 transition-colors duration-300', i < at ? 'bg-primary' : 'bg-border')} />}
              <a
                href={`#${s.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onJump(s.id);
                }}
                aria-current={active === s.id ? 'location' : undefined}
                className={cn(
                  'group relative flex items-center gap-2.5 rounded-xl px-1.5 py-[5px] text-[13px] font-medium text-muted-foreground transition-colors hover:text-ink',
                  active === s.id && 'font-semibold text-ink',
                )}
              >
                <span
                  className={cn(
                    'relative z-10 flex size-[26px] shrink-0 items-center justify-center rounded-full border bg-card transition-all duration-300 group-hover:border-primary group-hover:text-primary',
                    i < at && 'border-primary text-primary',
                    active === s.id && 'border-primary bg-primary text-white ring-4 ring-pink group-hover:text-white',
                  )}
                >
                  <s.icon className="size-[13px]" strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
                {changed && <span className="size-2 shrink-0 rounded-full bg-warning" title="Changed in the pending proposal" />}
                {badge !== null ? (
                  <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800 tabular-nums" title="Needs your input">{badge}</span>
                ) : count !== null ? (
                  <span className="text-[11px] font-semibold tabular-nums opacity-50">{count}</span>
                ) : null}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
