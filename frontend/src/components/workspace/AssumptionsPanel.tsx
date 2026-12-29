import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Boxes, Briefcase, Check, CircleCheckBig, CircleSlash, Cpu, Lightbulb, MessageSquarePlus, MessageSquareText, Package, PartyPopper, RotateCcw, Settings2, Users, X, type LucideIcon } from 'lucide-react';
import { useReviewAssumption } from '@/api/hooks';
import type { Assumption, AssumptionCategory, AssumptionReview, AssumptionStatus, Prd } from '@/api/types';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { pulseBlueprint } from '@/stores/ambient';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { IdTag } from './atoms';

const STATUS_LABEL: Record<AssumptionStatus, string> = { pending: 'Pending', confirmed: 'Confirmed', rejected: 'Rejected' };
const STATUS_TONE: Record<AssumptionStatus, { dot: string; text: string; card: string; wire: string }> = {
  pending: { dot: 'bg-warning', text: 'text-amber-800', card: 'border-border', wire: 'border-dashed border-border-strong' },
  confirmed: { dot: 'bg-success', text: 'text-emerald-800', card: 'border-emerald-200', wire: 'border-solid border-success' },
  rejected: { dot: 'bg-destructive', text: 'text-red-700', card: 'border-red-200', wire: 'border-dotted border-destructive/50' },
};

const CATEGORY_META: Record<AssumptionCategory, { label: string; icon: LucideIcon }> = {
  scope: { label: 'Scope', icon: Boxes },
  product: { label: 'Product', icon: Package },
  business: { label: 'Business', icon: Briefcase },
  user: { label: 'Users', icon: Users },
  technical: { label: 'Technical', icon: Cpu },
  operational: { label: 'Operations', icon: Settings2 },
};

export function CategoryChip({ a }: { a: Assumption }) {
  if (a.category === 'scope' && a.scopeBoundary !== 'none') {
    const inScope = a.scopeBoundary === 'in';
    return (
      <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold', inScope ? 'bg-primary text-white' : 'bg-ink text-white')}>
        {inScope ? <CircleCheckBig className="size-3" /> : <CircleSlash className="size-3" />}
        {inScope ? 'In scope' : 'Out of scope'}
      </span>
    );
  }
  const m = CATEGORY_META[a.category] ?? CATEGORY_META.product;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-pink px-1.5 py-0.5 text-xs font-semibold text-primary-strong">
      <m.icon className="size-3" /> {m.label}
    </span>
  );
}

/**
 * Checkbox semantics: checked = confirmed, unchecked after a decision = rejected, and an
 * untouched assumption is pending (never treated as confirmed). Rejected shows a cross.
 */
export function AssumptionCheckbox({ status, onChange, label, disabled }: { status: AssumptionStatus; onChange: (s: AssumptionStatus) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={status === 'confirmed'}
      aria-label={`Confirm assumption: ${label}`}
      data-status={status}
      disabled={disabled}
      onClick={() => onChange(status === 'confirmed' ? 'rejected' : 'confirmed')}
      title={status === 'confirmed' ? 'Confirmed. Click to reject.' : 'Click to confirm'}
      className={cn(
        'group/cb relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition-all duration-150 outline-none focus-visible:ring-4 focus-visible:ring-primary/25 active:scale-90 disabled:cursor-not-allowed disabled:opacity-50',
        status === 'confirmed' && 'border-success bg-success text-white ring-4 ring-success/15',
        status === 'rejected' && 'border-destructive bg-red-50 text-destructive',
        status === 'pending' && 'border-dashed border-border-strong bg-card text-transparent hover:border-solid hover:border-success hover:bg-emerald-50 hover:text-success/60',
      )}
    >
      {status === 'rejected' ? <X className="size-4 animate-pop-in" strokeWidth={3} /> : <Check className={cn('size-4', status === 'confirmed' && 'animate-pop-in')} strokeWidth={3} />}
    </button>
  );
}

function AssumptionItem({ a, review, projectId, canEdit }: { a: Assumption; review?: AssumptionReview; projectId: string; canEdit: boolean }) {
  const status = review?.status ?? 'pending';
  const tone = STATUS_TONE[status];
  const mutate = useReviewAssumption(projectId);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(review?.note ?? '');
  const reworded = review && review.statement !== a.statement;

  const ref = useRef<HTMLLIElement>(null);
  const set = (s: AssumptionStatus, n?: string) =>
    mutate.mutate({ id: a.id, status: s, note: n }, { onSuccess: () => { if (s === 'confirmed') pulseBlueprint(ref.current); }, onError: (e) => toast.error(errorMessage(e)) });

  return (
    <li ref={ref} className="group/item relative flex gap-3 pb-3 last:pb-0" data-testid={`assumption-${a.id}`}>
      {/* The wire to the next assumption: solid once confirmed, open while pending, broken when rejected. */}
      <span aria-hidden className={cn('absolute top-[52px] -bottom-3 left-[15px] border-l-2 transition-colors duration-500 group-last/item:hidden', tone.wire)} />
      <div className="relative z-10 pt-3.5"><AssumptionCheckbox status={status} onChange={(s) => set(s)} label={a.statement} disabled={!canEdit || mutate.isPending} /></div>
      <div className={cn('min-w-0 flex-1 rounded-2xl border bg-card px-4 py-3.5 transition-[border-color,box-shadow] duration-300 hover:shadow-soft', tone.card)}>
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryChip a={a} />
            <IdTag>{a.id}</IdTag>
            <span className={cn('ml-auto inline-flex items-center gap-1.5 text-xs font-semibold', tone.text)}>
              <span className={cn('size-2 rounded-full', tone.dot)} /> {STATUS_LABEL[status]}
            </span>
          </div>
          <p className={cn('mt-2 text-[15px] leading-snug font-semibold text-ink transition-colors', status === 'rejected' && 'text-muted-foreground line-through decoration-red-400 decoration-2')}>{a.statement}</p>
          {reworded && <p className="mt-1 text-[11px] font-semibold text-amber-700">Reworded since your review</p>}
          {(a.rationale || a.impactIfWrong) && (
            <dl className="mt-2 grid gap-1 text-[13px] leading-snug">
              {a.rationale && <div><dt className="inline font-semibold text-foreground/80">Why: </dt><dd className="inline text-muted-foreground">{a.rationale}</dd></div>}
              {a.impactIfWrong && <div><dt className="inline font-semibold text-amber-800">If wrong: </dt><dd className="inline text-muted-foreground">{a.impactIfWrong}</dd></div>}
            </dl>
          )}
          {review?.note && !noteOpen && (
            <p className="mt-2 flex gap-2 rounded-xl bg-primary-soft/60 px-3 py-2 text-[13px]">
              <MessageSquareText className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span><span className="font-bold text-primary-strong">Your note: </span>{review.note}</span>
            </p>
          )}
          {noteOpen && (
            <div className="mt-2.5 space-y-2">
              <Textarea rows={2} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason or correction, e.g. “Guest checkout must be allowed”" maxLength={2000} aria-label={`Note for ${a.id}`} />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => { setNoteOpen(false); setNote(review?.note ?? ''); }}>Cancel</Button>
                <Button size="sm" loading={mutate.isPending} onClick={() => mutate.mutate({ id: a.id, status, note }, { onSuccess: () => { setNoteOpen(false); toast.success('Note saved'); }, onError: (e) => toast.error(errorMessage(e)) })}>Save note</Button>
              </div>
            </div>
          )}
          {canEdit && !noteOpen && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-xl bg-muted p-0.5" role="group" aria-label={`Decision for ${a.id}`}>
                <button
                  type="button"
                  onClick={() => set('confirmed')}
                  disabled={mutate.isPending}
                  aria-pressed={status === 'confirmed'}
                  className={cn('inline-flex cursor-pointer items-center gap-1 rounded-[10px] px-2.5 py-1 text-xs font-bold transition-all', status === 'confirmed' ? 'bg-success text-white' : 'text-emerald-700 hover:bg-white')}
                >
                  <Check className="size-3.5" strokeWidth={3} /> Confirm
                </button>
                <button
                  type="button"
                  onClick={() => set('rejected')}
                  disabled={mutate.isPending}
                  aria-pressed={status === 'rejected'}
                  className={cn('inline-flex cursor-pointer items-center gap-1 rounded-[10px] px-2.5 py-1 text-xs font-bold transition-all', status === 'rejected' ? 'bg-destructive text-white' : 'text-red-700 hover:bg-white')}
                >
                  <X className="size-3.5" strokeWidth={3} /> Reject
                </button>
              </div>
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setNoteOpen(true)}><MessageSquarePlus /> {review?.note ? 'Edit note' : 'Add note'}</Button>
              {status !== 'pending' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => set('pending')}><RotateCcw /> Reset</Button>}
            </div>
          )}
      </div>
    </li>
  );
}

export const ASSUMPTION_GROUPS = [
  { key: 'in', title: 'In scope for this release', icon: CircleCheckBig, match: (a: Assumption) => a.category === 'scope' && a.scopeBoundary === 'in' },
  { key: 'out', title: 'Out of scope', icon: CircleSlash, match: (a: Assumption) => a.category === 'scope' && a.scopeBoundary === 'out' },
  { key: 'other', title: 'Product and delivery assumptions', icon: Lightbulb, match: (a: Assumption) => !(a.category === 'scope' && a.scopeBoundary !== 'none') },
] as const;

type Filter = 'all' | AssumptionStatus;

function useAssumptions(prd: Prd) {
  const [filter, setFilter] = useState<Filter>('all');
  const reviews = useMemo(() => new Map(prd.assumptionReviews.map((r) => [r.assumptionId, r])), [prd.assumptionReviews]);
  const items = prd.content?.assumptions ?? [];
  const statusOf = (a: Assumption) => reviews.get(a.id)?.status ?? 'pending';
  const counts = prd.reviewSummary.assumptions;
  return { filter, setFilter, reviews, items, statusOf, counts, shown: items.filter((a) => filter === 'all' || statusOf(a) === filter), decided: counts.confirmed + counts.rejected };
}
type State = ReturnType<typeof useAssumptions>;

const remaining = ({ counts, decided }: State) =>
  counts.total === 0 ? 'No assumptions' : decided === counts.total ? 'All assumptions reviewed' : `${counts.total - decided} left to review`;

/** One segment per assumption, in document order, coloured by the decision made on it. */
function CircuitStrip({ state, className }: { state: State; className?: string }) {
  const { items, statusOf, counts } = state;
  if (!items.length) return null;
  return (
    <div role="img" aria-label={`${counts.confirmed} confirmed, ${counts.rejected} rejected, ${counts.pending} pending`} className={cn('flex h-3 gap-1', className)}>
      {items.map((a) => {
        const st = statusOf(a);
        return <span key={a.id} title={`${a.id}: ${STATUS_LABEL[st]}`} className={cn('min-w-1 flex-1 rounded-full transition-colors duration-500', st === 'pending' ? 'bg-border' : STATUS_TONE[st].dot)} />;
      })}
    </div>
  );
}

function StatusFilter({ state, className }: { state: State; className?: string }) {
  const { filter, setFilter, counts } = state;
  return (
    <div className={cn('grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1', className)} role="tablist" aria-label="Filter assumptions">
      {(['all', 'pending', 'confirmed', 'rejected'] as const).map((f) => {
        const n = f === 'all' ? counts.total : counts[f];
        return (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            aria-label={`${f[0].toUpperCase()}${f.slice(1)} (${n})`}
            onClick={() => setFilter(f)}
            className={cn('flex cursor-pointer flex-col items-center rounded-xl px-1 py-2 text-xs font-medium capitalize transition-all duration-200', filter === f ? 'bg-card text-ink shadow-soft' : 'text-muted-foreground hover:text-foreground')}
          >
            <span className="font-display text-lg leading-none font-extrabold tabular-nums">{n}</span>
            <span className="mt-1 inline-flex items-center gap-1">{f !== 'all' && <span className={cn('size-1.5 rounded-full', STATUS_TONE[f].dot)} />}{f}</span>
          </button>
        );
      })}
    </div>
  );
}

type Group = (typeof ASSUMPTION_GROUPS)[number];
function AssumptionGroup({ g, state, projectId, canEdit, listClassName, className, large }: { g: Group; state: State; projectId: string; canEdit: boolean; listClassName?: string; className?: string; large?: boolean }) {
  const { items, shown, reviews, statusOf } = state;
  const list = shown.filter(g.match);
  if (!list.length) return null;
  const all = items.filter(g.match);
  const done = all.filter((a) => statusOf(a) !== 'pending').length;
  return (
    <section aria-label={g.title} className={className}>
      <div className={cn('flex items-center gap-2', large ? 'mb-5' : 'mb-3')}>
        <g.icon className={cn(large ? 'size-5' : 'size-4', g.key === 'out' ? 'text-ink' : 'text-primary')} />
        <h3 className={cn('font-extrabold text-ink', large ? 'text-xl' : 'text-[15px]')}>{g.title}</h3>
        <span className="ml-auto text-[13px] text-muted-foreground tabular-nums">{done} of {all.length} reviewed</span>
      </div>
      <ul className={listClassName}>
        {list.map((a) => <AssumptionItem key={`${a.id}-${reviews.get(a.id)?.updatedAt ?? ''}`} a={a} review={reviews.get(a.id)} projectId={projectId} canEdit={canEdit} />)}
      </ul>
    </section>
  );
}

function NothingHere({ state }: { state: State }) {
  if (state.shown.length) return null;
  return (
    <div className="flex flex-col items-center py-12 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-pink text-primary"><PartyPopper className="size-6" /></div>
      <p className="font-display text-lg font-extrabold">{state.items.length ? (state.filter === 'pending' ? 'Nothing pending. Nice work!' : 'Nothing in this filter.') : 'This PRD has no open assumptions.'}</p>
    </div>
  );
}

interface AssumptionsProps { projectId: string; prd: Prd; canEdit: boolean; footer?: React.ReactNode }

/** Compact version for the workspace side panel. */
export function AssumptionsPanel({ projectId, prd, canEdit, footer }: AssumptionsProps) {
  const state = useAssumptions(prd);
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3.5 border-b p-4">
        <div>
          <div className="font-display text-xl font-extrabold text-ink">{remaining(state)}</div>
          <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">Tick to confirm, or reject and say what is right instead.</p>
        </div>
        <CircuitStrip state={state} />
        <StatusFilter state={state} />
      </div>
      <div className="flex-1 space-y-7 overflow-y-auto p-4 scrollbar-thin">
        {ASSUMPTION_GROUPS.map((g) => <AssumptionGroup key={g.key} g={g} state={state} projectId={projectId} canEdit={canEdit} />)}
        <NothingHere state={state} />
      </div>
      {footer}
    </div>
  );
}

/**
 * Full-page review. The release boundary is drawn as one: what is in sits inside a solid frame, what
 * is out sits beyond a dashed one, and everything else the AI assumed is wired up below.
 */
export function AssumptionsBoard({ projectId, prd, canEdit, footer }: AssumptionsProps) {
  const state = useAssumptions(prd);
  const [inside, outside, other] = ASSUMPTION_GROUPS;
  const has = (g: Group) => state.shown.some(g.match);
  const both = has(inside) && has(outside);
  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-8 pb-28 sm:px-6 lg:px-10">
      <div className="mb-8 grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1fr_400px]">
        <div className="w-fit max-w-[620px]" data-quiet>
          <h2 className="text-[40px] leading-[1.03] font-extrabold tracking-[-0.035em] text-ink sm:text-[52px]">{remaining(state)}</h2>
          <p className="mt-3 text-[17px] leading-relaxed text-foreground/70">Where the brief was silent, the AI filled the gap. Confirm what holds, reject what doesn’t, and the next version follows your decisions.</p>
        </div>
        <div className="rounded-[20px] border bg-card p-4 shadow-soft">
          <CircuitStrip state={state} className="mb-3" />
          <StatusFilter state={state} />
        </div>
      </div>
      <div className="grid gap-6">
        {(has(inside) || has(outside)) && (
          <div className={cn('grid items-start gap-6', both && 'lg:grid-cols-2')}>
            <AssumptionGroup large g={inside} state={state} projectId={projectId} canEdit={canEdit} className="animate-rise rounded-[28px] border-2 border-primary bg-card p-5 shadow-soft sm:p-7" />
            <AssumptionGroup large g={outside} state={state} projectId={projectId} canEdit={canEdit} className="animate-rise rounded-[28px] border-2 border-dashed border-ink/25 bg-canvas p-5 sm:p-7" />
          </div>
        )}
        <AssumptionGroup large g={other} state={state} projectId={projectId} canEdit={canEdit} className="animate-rise rounded-[28px] border bg-card p-5 shadow-soft sm:p-7" listClassName="gap-x-8 lg:columns-2 [&>li]:break-inside-avoid" />
        {!state.shown.length && <div className="rounded-[28px] border bg-card shadow-soft"><NothingHere state={state} /></div>}
      </div>
      {footer && <div className="z-10 mt-8 sm:sticky sm:bottom-4 overflow-hidden rounded-[20px] border shadow-lift">{footer}</div>}
    </div>
  );
}
