import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check, MessageSquarePlus, RotateCcw, X } from 'lucide-react';
import { useReviewAssumption } from '@/api/hooks';
import type { Assumption, AssumptionReview, AssumptionStatus, Prd } from '@/api/types';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { IdTag } from './atoms';

const STATUS_LABEL: Record<AssumptionStatus, string> = { pending: 'Pending', confirmed: 'Confirmed', rejected: 'Rejected' };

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
      className={cn(
        'mt-0.5 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md border-2 transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50',
        status === 'confirmed' && 'border-emerald-600 bg-emerald-600 text-white',
        status === 'rejected' && 'border-red-500 bg-red-50 text-red-600',
        status === 'pending' && 'border-input bg-card hover:border-primary',
      )}
    >
      {status === 'confirmed' && <Check className="size-3.5" strokeWidth={3} />}
      {status === 'rejected' && <X className="size-3.5" strokeWidth={3} />}
    </button>
  );
}

function AssumptionItem({ a, review, projectId, canEdit }: { a: Assumption; review?: AssumptionReview; projectId: string; canEdit: boolean }) {
  const status = review?.status ?? 'pending';
  const mutate = useReviewAssumption(projectId);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(review?.note ?? '');
  const reworded = review && review.statement !== a.statement;

  const set = (s: AssumptionStatus, n?: string) =>
    mutate.mutate({ id: a.id, status: s, note: n }, { onError: (e) => toast.error(errorMessage(e)) });

  return (
    <li className={cn('rounded-xl border bg-card p-3.5 transition-colors', status === 'confirmed' && 'border-emerald-200 bg-emerald-50/40', status === 'rejected' && 'border-red-200 bg-red-50/40')} data-testid={`assumption-${a.id}`}>
      <div className="flex items-start gap-3">
        <AssumptionCheckbox status={status} onChange={(s) => set(s)} label={a.statement} disabled={!canEdit || mutate.isPending} />
        <div className="min-w-0 flex-1">
          <p className={cn('text-sm font-medium', status === 'rejected' && 'text-muted-foreground line-through decoration-red-400')}>{a.statement}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <IdTag>{a.id}</IdTag>
            <Badge variant="secondary" className="capitalize">{a.category}</Badge>
            <Badge variant={status === 'confirmed' ? 'success' : status === 'rejected' ? 'danger' : 'warning'}>{STATUS_LABEL[status]}</Badge>
            {reworded && <Badge variant="outline">Reworded since your review</Badge>}
          </div>
          {(a.rationale || a.impactIfWrong) && (
            <div className="mt-2 space-y-1 text-[12px] text-muted-foreground">
              {a.rationale && <p><span className="font-medium text-foreground/70">Why: </span>{a.rationale}</p>}
              {a.impactIfWrong && <p><span className="font-medium text-foreground/70">If wrong: </span>{a.impactIfWrong}</p>}
            </div>
          )}
          {review?.note && !noteOpen && <p className="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-[12px]"><span className="font-medium">Your note: </span>{review.note}</p>}
          {noteOpen && (
            <div className="mt-2 space-y-2">
              <Textarea rows={2} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason or correction, e.g. “Guest checkout must be allowed”" maxLength={2000} aria-label={`Note for ${a.id}`} />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => { setNoteOpen(false); setNote(review?.note ?? ''); }}>Cancel</Button>
                <Button size="sm" loading={mutate.isPending} onClick={() => mutate.mutate({ id: a.id, status, note }, { onSuccess: () => { setNoteOpen(false); toast.success('Note saved'); }, onError: (e) => toast.error(errorMessage(e)) })}>Save note</Button>
              </div>
            </div>
          )}
          {canEdit && !noteOpen && (
            <div className="mt-2 flex flex-wrap gap-1">
              {status !== 'rejected' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-red-700 hover:bg-red-50" onClick={() => set('rejected')}><X /> Reject</Button>}
              {status !== 'confirmed' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-emerald-700 hover:bg-emerald-50" onClick={() => set('confirmed')}><Check /> Confirm</Button>}
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setNoteOpen(true)}><MessageSquarePlus /> {review?.note ? 'Edit note' : 'Add note'}</Button>
              {status !== 'pending' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => set('pending')}><RotateCcw /> Reset</Button>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export function AssumptionsPanel({ projectId, prd, canEdit, footer }: { projectId: string; prd: Prd; canEdit: boolean; footer?: React.ReactNode }) {
  const [filter, setFilter] = useState<'all' | AssumptionStatus>('all');
  const reviews = useMemo(() => new Map(prd.assumptionReviews.map((r) => [r.assumptionId, r])), [prd.assumptionReviews]);
  const items = prd.content?.assumptions ?? [];
  const s = prd.reviewSummary.assumptions;
  const shown = items.filter((a) => filter === 'all' || (reviews.get(a.id)?.status ?? 'pending') === filter);
  const decided = s.confirmed + s.rejected;

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 border-b p-4">
        <p className="text-[13px] text-muted-foreground">Check an assumption to confirm it, uncheck it to reject it, and add a note to correct it. Unreviewed assumptions stay pending.</p>
        <div>
          <div className="mb-1 flex justify-between text-xs"><span className="font-medium">{decided} of {s.total} reviewed</span><span className="text-muted-foreground">{s.confirmed} confirmed · {s.rejected} rejected</span></div>
          <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="bg-emerald-500 transition-all" style={{ width: `${s.total ? (s.confirmed / s.total) * 100 : 0}%` }} />
            <div className="bg-red-400 transition-all" style={{ width: `${s.total ? (s.rejected / s.total) * 100 : 0}%` }} />
          </div>
        </div>
        <div className="flex gap-1" role="tablist" aria-label="Filter assumptions">
          {(['all', 'pending', 'confirmed', 'rejected'] as const).map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn('cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors', filter === f ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}
            >
              {f} {f === 'all' ? s.total : s[f]}
            </button>
          ))}
        </div>
      </div>
      <ul className="flex-1 space-y-2 overflow-y-auto p-4 scrollbar-thin">
        {shown.map((a) => <AssumptionItem key={`${a.id}-${reviews.get(a.id)?.updatedAt ?? ''}`} a={a} review={reviews.get(a.id)} projectId={projectId} canEdit={canEdit} />)}
        {!shown.length && <li className="py-8 text-center text-sm text-muted-foreground">{items.length ? 'Nothing in this filter.' : 'This PRD has no open assumptions.'}</li>}
      </ul>
      {footer}
    </div>
  );
}
