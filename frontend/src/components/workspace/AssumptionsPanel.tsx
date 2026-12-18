import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Boxes, Briefcase, Check, CircleCheckBig, CircleSlash, Cpu, Lightbulb, MessageSquarePlus, MessageSquareText, Package, PartyPopper, RotateCcw, Settings2, Users, X, type LucideIcon } from 'lucide-react';
import { useReviewAssumption } from '@/api/hooks';
import type { Assumption, AssumptionCategory, AssumptionReview, AssumptionStatus, Prd } from '@/api/types';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { IdTag } from './atoms';

const STATUS_LABEL: Record<AssumptionStatus, string> = { pending: 'Pending', confirmed: 'Confirmed', rejected: 'Rejected' };
const STATUS_TONE: Record<AssumptionStatus, { dot: string; pill: string; card: string; stripe: string }> = {
  pending: { dot: 'bg-warning', pill: 'bg-amber-100 text-amber-800', card: 'border-border shadow-[0_3px_0_0_var(--border)]', stripe: 'bg-warning' },
  confirmed: { dot: 'bg-success', pill: 'bg-emerald-100 text-emerald-800', card: 'border-emerald-200 bg-emerald-50/50 shadow-[0_3px_0_0_#a7e3c8]', stripe: 'bg-success' },
  rejected: { dot: 'bg-destructive', pill: 'bg-red-100 text-red-700', card: 'border-red-200 bg-red-50/40 shadow-[0_3px_0_0_#f6c4c6]', stripe: 'bg-destructive' },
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
      <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold', inScope ? 'bg-primary text-white' : 'bg-ink text-white')}>
        {inScope ? <CircleCheckBig className="size-3" /> : <CircleSlash className="size-3" />}
        {inScope ? 'In scope' : 'Out of scope'}
      </span>
    );
  }
  const m = CATEGORY_META[a.category] ?? CATEGORY_META.product;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-pink px-2 py-0.5 text-[11px] font-bold text-primary-strong">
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
        'group/cb relative flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-2 transition-all duration-150 outline-none focus-visible:ring-4 focus-visible:ring-primary/25 active:scale-90 disabled:cursor-not-allowed disabled:opacity-50',
        status === 'confirmed' && 'border-success bg-success text-white shadow-[0_3px_0_0_var(--success-strong)]',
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

  const set = (s: AssumptionStatus, n?: string) =>
    mutate.mutate({ id: a.id, status: s, note: n }, { onError: (e) => toast.error(errorMessage(e)) });

  return (
    <li className={cn('relative animate-fade-in overflow-hidden rounded-2xl border-2 bg-card transition-all duration-200', tone.card)} data-testid={`assumption-${a.id}`}>
      <span className={cn('absolute inset-y-0 left-0 w-1.5 transition-colors', tone.stripe)} aria-hidden />
      <div className="flex items-start gap-3 py-3.5 pr-3.5 pl-5">
        <AssumptionCheckbox status={status} onChange={(s) => set(s)} label={a.statement} disabled={!canEdit || mutate.isPending} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryChip a={a} />
            <IdTag className="text-[10px]">{a.id}</IdTag>
            <span className={cn('ml-auto inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold', tone.pill)}>
              <span className={cn('size-1.5 rounded-full', tone.dot)} /> {STATUS_LABEL[status]}
            </span>
          </div>
          <p className={cn('mt-2 text-[14px] leading-snug font-semibold text-ink transition-colors', status === 'rejected' && 'text-muted-foreground line-through decoration-red-400 decoration-2')}>{a.statement}</p>
          {reworded && <p className="mt-1 text-[11px] font-semibold text-amber-700">Reworded since your review</p>}
          {(a.rationale || a.impactIfWrong) && (
            <dl className="mt-2.5 grid gap-1.5 text-[12px]">
              {a.rationale && (
                <div className="flex gap-2 rounded-xl bg-muted/70 px-2.5 py-1.5">
                  <dt className="shrink-0 font-bold text-foreground/70">Why</dt>
                  <dd className="text-muted-foreground">{a.rationale}</dd>
                </div>
              )}
              {a.impactIfWrong && (
                <div className="flex gap-2 rounded-xl bg-amber-50 px-2.5 py-1.5">
                  <dt className="shrink-0 font-bold text-amber-800">If wrong</dt>
                  <dd className="text-amber-900/80">{a.impactIfWrong}</dd>
                </div>
              )}
            </dl>
          )}
          {review?.note && !noteOpen && (
            <p className="mt-2 flex gap-2 rounded-xl border-2 border-primary/15 bg-primary-soft/50 px-2.5 py-1.5 text-[12px]">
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
                  className={cn('inline-flex cursor-pointer items-center gap-1 rounded-[10px] px-2.5 py-1 text-xs font-bold transition-all', status === 'confirmed' ? 'bg-success text-white shadow-[0_2px_0_0_var(--success-strong)]' : 'text-emerald-700 hover:bg-white')}
                >
                  <Check className="size-3.5" strokeWidth={3} /> Confirm
                </button>
                <button
                  type="button"
                  onClick={() => set('rejected')}
                  disabled={mutate.isPending}
                  aria-pressed={status === 'rejected'}
                  className={cn('inline-flex cursor-pointer items-center gap-1 rounded-[10px] px-2.5 py-1 text-xs font-bold transition-all', status === 'rejected' ? 'bg-destructive text-white shadow-[0_2px_0_0_var(--destructive-strong)]' : 'text-red-700 hover:bg-white')}
                >
                  <X className="size-3.5" strokeWidth={3} /> Reject
                </button>
              </div>
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setNoteOpen(true)}><MessageSquarePlus /> {review?.note ? 'Edit note' : 'Add note'}</Button>
              {status !== 'pending' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => set('pending')}><RotateCcw /> Reset</Button>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export const ASSUMPTION_GROUPS = [
  { key: 'in', title: 'In scope for this release', icon: CircleCheckBig, match: (a: Assumption) => a.category === 'scope' && a.scopeBoundary === 'in' },
  { key: 'out', title: 'Out of scope', icon: CircleSlash, match: (a: Assumption) => a.category === 'scope' && a.scopeBoundary === 'out' },
  { key: 'other', title: 'Product and delivery assumptions', icon: Lightbulb, match: (a: Assumption) => !(a.category === 'scope' && a.scopeBoundary !== 'none') },
] as const;

/** Reviewed share as a ring. Counts, not an estimate: confirmed + rejected out of all assumptions. */
function ReviewRing({ confirmed, rejected, total }: { confirmed: number; rejected: number; total: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const seg = (n: number) => (total ? (n / total) * c : 0);
  return (
    <div className="relative size-14 shrink-0" aria-hidden>
      <svg viewBox="0 0 56 56" className="size-14 -rotate-90">
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--muted)" strokeWidth="7" />
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--success)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${seg(confirmed)} ${c}`} className="transition-all duration-700" />
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--destructive)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${seg(rejected)} ${c}`} strokeDashoffset={-seg(confirmed)} className="transition-all duration-700" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-sm font-extrabold text-ink">{confirmed + rejected}/{total}</span>
    </div>
  );
}

export function AssumptionsPanel({ projectId, prd, canEdit, footer }: { projectId: string; prd: Prd; canEdit: boolean; footer?: React.ReactNode }) {
  const [filter, setFilter] = useState<'all' | AssumptionStatus>('all');
  const reviews = useMemo(() => new Map(prd.assumptionReviews.map((r) => [r.assumptionId, r])), [prd.assumptionReviews]);
  const items = prd.content?.assumptions ?? [];
  const s = prd.reviewSummary.assumptions;
  const statusOf = (a: Assumption) => reviews.get(a.id)?.status ?? 'pending';
  const shown = items.filter((a) => filter === 'all' || statusOf(a) === filter);
  const decided = s.confirmed + s.rejected;

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3.5 border-b bg-canvas p-4">
        <div className="flex items-center gap-3.5">
          <ReviewRing confirmed={s.confirmed} rejected={s.rejected} total={s.total} />
          <div className="min-w-0">
            <div className="font-display text-base font-extrabold text-ink">{s.total === 0 ? 'No assumptions' : decided === s.total ? 'All assumptions reviewed' : `${s.total - decided} left to review`}</div>
            <p className="text-[12px] leading-snug text-muted-foreground">
              {decided} of {s.total} reviewed · {s.confirmed} confirmed · {s.rejected} rejected. Tick to confirm, use Reject or a note to correct. Untouched ones stay pending.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1" role="tablist" aria-label="Filter assumptions">
          {(['all', 'pending', 'confirmed', 'rejected'] as const).map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              aria-label={`${f[0].toUpperCase()}${f.slice(1)} (${f === 'all' ? s.total : s[f]})`}
              onClick={() => setFilter(f)}
              className={cn(
                'flex cursor-pointer flex-col items-center rounded-xl px-1 py-1.5 text-[11px] font-bold capitalize transition-all',
                filter === f ? 'bg-card text-ink shadow-[0_2px_0_0_var(--border-strong)]' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span className="font-display text-base leading-none font-extrabold tabular-nums">{f === 'all' ? s.total : s[f]}</span>
              <span className="mt-0.5 inline-flex items-center gap-1">{f !== 'all' && <span className={cn('size-1.5 rounded-full', STATUS_TONE[f].dot)} />}{f}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-4 scrollbar-thin">
        {ASSUMPTION_GROUPS.map((g) => {
          const list = shown.filter(g.match);
          if (!list.length) return null;
          const all = items.filter(g.match);
          const done = all.filter((a) => statusOf(a) !== 'pending').length;
          return (
            <section key={g.key} aria-label={g.title}>
              <div className="mb-2 flex items-center gap-2 px-0.5">
                <g.icon className={cn('size-4', g.key === 'out' ? 'text-ink' : 'text-primary')} />
                <h3 className="font-display text-[13px] font-extrabold text-ink">{g.title}</h3>
                <span className="ml-auto text-[11px] font-semibold text-muted-foreground tabular-nums">{done}/{all.length} reviewed</span>
              </div>
              <ul className="space-y-2.5">
                {list.map((a) => <AssumptionItem key={`${a.id}-${reviews.get(a.id)?.updatedAt ?? ''}`} a={a} review={reviews.get(a.id)} projectId={projectId} canEdit={canEdit} />)}
              </ul>
            </section>
          );
        })}
        {!shown.length && (
          <div className="flex flex-col items-center py-10 text-center">
            <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-pink text-primary animate-float"><PartyPopper className="size-6" /></div>
            <p className="font-display font-extrabold">{items.length ? (filter === 'pending' ? 'Nothing pending. Nice work!' : 'Nothing in this filter.') : 'This PRD has no open assumptions.'}</p>
          </div>
        )}
      </div>
      {footer}
    </div>
  );
}
