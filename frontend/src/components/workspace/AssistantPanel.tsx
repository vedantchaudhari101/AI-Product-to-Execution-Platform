import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowUp, CheckCircle2, Clock, Eye, Loader2, MessageSquareText, Sparkles, XCircle } from 'lucide-react';
import { useRefinements, useStartRefinement } from '@/api/hooks';
import type { Prd, Refinement, RefinementStatus } from '@/api/types';
import { errorMessage } from '@/lib/api';
import { cn, timeAgo } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SECTION_LABELS, SUGGESTED_PROMPTS } from './meta';

const STATUS: Record<RefinementStatus, { label: string; variant: 'info' | 'warning' | 'danger' | 'success' | 'secondary' | 'outline'; icon: typeof Clock }> = {
  generating: { label: 'Generating', variant: 'info', icon: Loader2 },
  ready: { label: 'Awaiting review', variant: 'warning', icon: Clock },
  failed: { label: 'Failed', variant: 'danger', icon: XCircle },
  accepted: { label: 'Accepted', variant: 'success', icon: CheckCircle2 },
  rejected: { label: 'Rejected', variant: 'secondary', icon: XCircle },
  superseded: { label: 'Superseded', variant: 'outline', icon: Clock },
};

export function RefinementStatusBadge({ status }: { status: RefinementStatus }) {
  const s = STATUS[status];
  return <Badge variant={s.variant}><s.icon className={cn(status === 'generating' && 'animate-spin')} />{s.label}</Badge>;
}

/** Live status of the current request: progress while generating, a review call-to-action when ready. */
function ActiveRefinement({ r, onReview }: { r: Refinement; onReview: (id: string) => void }) {
  if (r.status === 'generating') {
    return (
      <div className="overflow-hidden rounded-2xl border border-primary/20 bg-primary-soft/50" role="status" aria-live="polite">
        <div className="relative h-2 overflow-hidden bg-primary-soft"><div className="progress-stripes absolute inset-0 animate-stripes bg-primary" /></div>
        <div className="p-3.5">
          <div className="flex items-center gap-2 text-sm font-medium text-primary-strong"><Loader2 className="size-4 animate-spin" /> Working on your request</div>
          <p className="mt-1 line-clamp-2 text-[13px] text-foreground/75">“{r.prompt}”</p>
          <ol className="mt-3 space-y-1 text-xs text-muted-foreground">
            <li>✓ Sent the current PRD, your decisions and answers</li>
            <li className="flex items-center gap-1"><Loader2 className="size-3 animate-spin" /> Drafting changes to the affected sections</li>
            <li className="opacity-60">Validating and comparing with version {r.baseVersion}</li>
          </ol>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 animate-pop-in">
      <div className="flex items-center gap-2 text-sm font-medium text-amber-900"><Sparkles className="size-4" /> Proposed changes ready</div>
      <p className="mt-1 text-[13px] text-amber-900/80">{r.summary}</p>
      <div className="mt-2 flex flex-wrap gap-1">{r.changedSections.map((s) => <Badge key={s} variant="outline" className="bg-white/60">{SECTION_LABELS[s] ?? s}</Badge>)}</div>
      <Button size="sm" className="mt-3 w-full" onClick={() => onReview(r.id)}><Eye /> Review and accept or reject</Button>
    </div>
  );
}

export function AssistantPanel({ projectId, prd, canEdit, onReview, seed }: { projectId: string; prd: Prd; canEdit: boolean; onReview: (id: string) => void; /** Text to start the request with. */ seed?: string }) {
  const [prompt, setPrompt] = useState(seed ?? '');
  const start = useStartRefinement(projectId);
  const history = useRefinements(projectId);
  const active = prd.activeRefinement;
  const locked = prd.approvalStatus === 'approved';
  const busy = active?.status === 'generating' || prd.generationStatus === 'generating';

  const submit = () => {
    const text = prompt.trim();
    if (text.length < 3) return;
    start.mutate(text, {
      onSuccess: () => { setPrompt(''); toast.success('Request sent. The AI is preparing a proposal.'); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 p-4">
        {active && <ActiveRefinement r={active} onReview={onReview} />}
        {canEdit && !locked ? (
          <div className="rounded-2xl border border-input bg-card transition-colors focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/12">
            <label htmlFor="refine-prompt" className="sr-only">Describe the change you want</label>
            <textarea
              id="refine-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
              }}
              placeholder="Describe a change, e.g. “Add an admin dashboard for restaurant owners”"
              className="block w-full resize-none rounded-t-xl bg-transparent px-3.5 pt-3 text-sm outline-none placeholder:text-muted-foreground/70"
              maxLength={4000}
              disabled={busy}
            />
            <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
              <span className="text-[11px] text-muted-foreground">{busy ? 'Wait for the current request to finish' : 'Ctrl/⌘ + Enter to send'}</span>
              <Button size="icon-sm" onClick={submit} disabled={prompt.trim().length < 3 || busy} loading={start.isPending} aria-label="Send request">
                {!start.isPending && <ArrowUp />}
              </Button>
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed px-3 py-2.5 text-[13px] text-muted-foreground">
            {locked ? 'This PRD is approved. Reopen it to request AI changes.' : 'You can view refinement history. Project managers and admins can request changes.'}
          </p>
        )}
        {canEdit && !locked && !busy && (
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_PROMPTS.map((s) => (
              <button key={s} type="button" onClick={() => setPrompt(s)} className="cursor-pointer rounded-lg border bg-card px-3 py-1.5 text-left text-[13px] font-medium text-foreground/75 transition-all hover:-translate-y-px hover:border-primary/40 hover:bg-pink hover:text-primary-strong active:translate-y-0">
                {s}
              </button>
            ))}
          </div>
        )}
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          The AI only changes the sections your request affects. You review every change before it is saved as a new version.
        </p>
      </div>

      <div className="border-t px-4 pt-3 pb-4">
        <h3 className="mb-2 flex items-center gap-1.5 text-[15px] font-bold text-ink"><MessageSquareText className="size-4 text-primary" /> Previous requests</h3>
        {history.data?.length ? (
          <ul className="space-y-2">
            {history.data.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onReview(r.id)} className="w-full cursor-pointer rounded-xl border bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted/50">
                  <div className="flex items-start justify-between gap-2">
                    <span className="line-clamp-2 text-[13px] font-medium">{r.kind === 'clarifications' ? 'Apply answers and assumption decisions' : r.prompt}</span>
                    <RefinementStatusBadge status={r.status} />
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    {timeAgo(r.createdAt)} · on v{r.baseVersion}{r.resultVersion ? ` → saved as v${r.resultVersion}` : ''}
                  </div>
                  {r.status === 'failed' && r.error && <p className="mt-1 line-clamp-2 text-[11px] text-red-700">{r.error}</p>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted-foreground">No requests yet.</p>
        )}
      </div>
    </div>
  );
}
