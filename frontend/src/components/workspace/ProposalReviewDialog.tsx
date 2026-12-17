import { useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Check, Loader2, Sparkles, X } from 'lucide-react';
import { useAcceptRefinement, useRefinement, useRejectRefinement } from '@/api/hooks';
import { errorMessage } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DiffView } from './DiffView';
import { SECTION_LABELS } from './meta';

/** Full-screen review of an AI proposal: summary, per-section reasons, diff, accept or reject. */
export function ProposalReviewDialog({
  projectId, refinementId, currentVersion, canDecide, onClose,
}: { projectId: string; refinementId: string | null; currentVersion: number; canDecide: boolean; onClose: () => void }) {
  const q = useRefinement(projectId, refinementId);
  const accept = useAcceptRefinement(projectId);
  const reject = useRejectRefinement(projectId);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const r = q.data;

  const descriptions = Object.fromEntries((r?.changes ?? []).map((c) => [c.section, c.description]));
  const decidable = canDecide && r?.status === 'ready';

  return (
    <Dialog open={!!refinementId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[92vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4">
          <div className="flex items-center gap-2 text-xs font-medium text-primary"><Sparkles className="size-3.5" /> {r?.kind === 'clarifications' ? 'Answers and decisions' : 'AI refinement'} · based on version {r?.baseVersion ?? '…'}</div>
          <DialogTitle className="mt-1 text-xl leading-snug">{r ? (r.kind === 'clarifications' ? 'Proposed update from your answers' : `“${r.prompt}”`) : 'Loading proposal…'}</DialogTitle>
          <DialogDescription>{r?.summary || (r?.status === 'generating' ? 'The AI is preparing the proposal.' : '')}</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 scrollbar-thin">
          {!r ? (
            <div className="space-y-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
          ) : r.status === 'generating' ? (
            <div className="flex flex-col items-center py-20 text-center text-sm text-muted-foreground"><Loader2 className="mb-3 size-6 animate-spin text-primary" />Generating the proposal. This usually takes under a minute.</div>
          ) : r.status === 'failed' ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"><span className="font-medium">The AI could not produce a valid proposal.</span> {r.error}</div>
          ) : (
            <div className="space-y-5">
              {r.status !== 'ready' && (
                <div className="rounded-xl border bg-muted/40 px-4 py-3 text-sm">
                  This proposal was <span className="font-medium">{r.status}</span>
                  {r.resultVersion ? ` and saved as version ${r.resultVersion}` : ''}
                  {r.status === 'superseded' ? ' because the PRD changed after it was created. Run the request again to get an up-to-date proposal.' : '.'}
                  {r.rejectionReason && <span className="text-muted-foreground"> Reason: {r.rejectionReason}</span>}
                </div>
              )}
              {r.warnings.map((w) => (
                <div key={w} className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{w}</div>
              ))}
              <div className="flex flex-wrap gap-1.5">
                {r.changedSections.map((s) => <Badge key={s} variant="outline">{SECTION_LABELS[s] ?? s}</Badge>)}
              </div>
              {r.diff ? <DiffView diff={r.diff} descriptions={descriptions} /> : <p className="text-sm text-muted-foreground">No comparison available.</p>}
            </div>
          )}
        </div>

        {decidable && (
          <div className="border-t bg-card px-6 py-3">
            {rejecting ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why are you rejecting it? (optional)" maxLength={1000} className="flex-1" aria-label="Rejection reason" />
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setRejecting(false)}>Back</Button>
                  <Button
                    variant="destructive"
                    loading={reject.isPending}
                    onClick={() =>
                      reject.mutate(
                        { id: r!.id, reason },
                        { onSuccess: () => { toast.success('Proposal rejected. The PRD is unchanged.'); onClose(); }, onError: (e) => toast.error(errorMessage(e)) },
                      )
                    }
                  >
                    Reject proposal
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-[13px] text-muted-foreground">Nothing is saved until you accept. Accepting creates version {currentVersion + 1}.</span>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setRejecting(true)}><X /> Reject</Button>
                  <Button
                    loading={accept.isPending}
                    onClick={() =>
                      accept.mutate(r!.id, {
                        onSuccess: (prd) => { toast.success(`Changes accepted. Saved as version ${prd.currentVersion}.`); onClose(); },
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                  >
                    <Check /> Accept changes
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
