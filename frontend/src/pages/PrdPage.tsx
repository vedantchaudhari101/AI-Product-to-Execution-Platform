import { useEffect, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router';
import { toast } from 'sonner';
import { AlertTriangle, ArrowLeft, CheckCircle2, Lock, Pencil, RefreshCw, RotateCcw, Save, Sparkles, X } from 'lucide-react';
import { useAIStatus, useApprovePrd, useCan, useGeneratePrd, usePrd, useProject, useReopenPrd, useUpdatePrd } from '@/api/hooks';
import type { PrdContent } from '@/api/types';
import { ApiError, errorMessage } from '@/lib/api';
import { formatDate, timeAgo } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { PrdStatusBadge } from '@/components/StatusBadge';
import { PrdDocument } from '@/components/prd/PrdDocument';
import { VersionHistory } from '@/components/prd/VersionHistory';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

function GeneratingState() {
  return (
    <Card className="overflow-hidden">
      <div className="h-1 w-full overflow-hidden bg-primary/10"><div className="h-full w-1/3 animate-[shimmer_1.4s_ease-in-out_infinite] bg-primary" style={{ animationName: 'pulse' }} /></div>
      <CardContent className="py-10 text-center">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><Sparkles className="size-6 animate-pulse" /></div>
        <h3 className="font-semibold">Drafting your PRD</h3>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          The AI is writing requirements, epics and user stories from your brief. The result is validated before it is saved. This page updates automatically.
        </p>
        <div className="mx-auto mt-8 grid max-w-xl gap-2 text-left">
          {[80, 95, 60, 88, 72].map((w, i) => <Skeleton key={i} className="h-3" style={{ width: `${w}%` }} />)}
        </div>
      </CardContent>
    </Card>
  );
}

export function PrdPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const project = useProject(id);
  const prd = usePrd(id);
  const ai = useAIStatus();
  const generate = useGeneratePrd(id);
  const save = useUpdatePrd(id);
  const approve = useApprovePrd(id);
  const reopen = useReopenPrd(id);

  const [draft, setDraft] = useState<PrdContent | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [summary, setSummary] = useState('');
  const [confirm, setConfirm] = useState<'approve' | 'regenerate' | 'reopen' | null>(null);
  const editing = draft !== null;
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(prd.data?.content);

  // Warn before navigating away from unsaved edits.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  if (prd.isLoading || project.isLoading) {
    return <div className="space-y-4"><Skeleton className="h-8 w-80" /><Skeleton className="h-10 w-full" /><Skeleton className="h-80" /></div>;
  }
  if (prd.isError || !prd.data) {
    return <EmptyState icon={AlertTriangle} title="Could not load the PRD" description={errorMessage(prd.error)} action={<Button variant="outline" onClick={() => prd.refetch()}>Retry</Button>} />;
  }

  const p = prd.data;
  const approved = p.approvalStatus === 'approved';
  const generating = p.generationStatus === 'generating';
  const content = p.content;

  const runGenerate = () =>
    generate.mutate(undefined, {
      onSuccess: () => toast.success('Generating a new version…'),
      onError: (e) => toast.error(errorMessage(e)),
    });

  const doSave = () =>
    save.mutate(
      { content: draft!, baseVersion: p.currentVersion, changeSummary: summary.trim() || undefined },
      {
        onSuccess: (res) => {
          toast.success(`Saved as version ${res.currentVersion}`);
          setDraft(null);
          setSaveOpen(false);
          setSummary('');
        },
        onError: (e) => {
          setSaveOpen(false);
          if (e instanceof ApiError && e.details?.length) {
            toast.error('Some fields need attention', { description: e.details.slice(0, 4).map((d) => `${d.path.replace(/^content\./, '')}: ${d.message}`).join('\n') });
          } else toast.error(errorMessage(e));
        },
      },
    );

  const header = (
    <PageHeader
      eyebrow={<Link to={`/projects/${id}`} className="inline-flex items-center gap-1 hover:text-foreground"><ArrowLeft className="size-3.5" /> {project.data?.name ?? 'Project'}</Link>}
      title={content ? `${content.overview.productName} PRD` : 'Product Requirements Document'}
      description={
        content ? (
          <span className="flex flex-wrap items-center gap-2">
            <PrdStatusBadge generation={p.generationStatus} approval={p.approvalStatus} />
            <Badge variant="outline">v{p.currentVersion}</Badge>
            {approved ? <span>Approved {formatDate(p.approvedAt)} (version {p.approvedVersion})</span> : <span>Last generated {timeAgo(p.lastGeneratedAt)}{p.aiModel && ` with ${p.aiModel}`}</span>}
          </span>
        ) : undefined
      }
      actions={
        content &&
        !editing && (
          <>
            {approved ? (
              can('prd:approve') && <Button variant="outline" onClick={() => setConfirm('reopen')}><RotateCcw /> Reopen for edits</Button>
            ) : (
              <>
                {can('prd:generate') && (
                  <Button variant="outline" onClick={() => setConfirm('regenerate')} disabled={generating || ai.data?.configured === false} loading={generate.isPending}>
                    <RefreshCw /> Regenerate
                  </Button>
                )}
                {can('prd:edit') && <Button variant="outline" onClick={() => setDraft(structuredClone(content))} disabled={generating}><Pencil /> Edit</Button>}
                {can('prd:approve') && <Button onClick={() => setConfirm('approve')} disabled={generating}><CheckCircle2 /> Approve PRD</Button>}
              </>
            )}
          </>
        )
      }
    />
  );

  return (
    <div className="animate-fade-in pb-24">
      {header}

      {p.generationStatus === 'failed' && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 sm:flex-row sm:items-center">
          <AlertTriangle className="size-4 shrink-0" />
          <div className="flex-1">
            <span className="font-medium">PRD generation failed.</span> {p.generationError}
            {content && ' The previous version is still shown below.'}
          </div>
          {can('prd:generate') && !approved && <Button size="sm" variant="outline" onClick={runGenerate} loading={generate.isPending}><RefreshCw /> Try again</Button>}
        </div>
      )}
      {approved && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <Lock className="size-4 shrink-0" /> This PRD is approved and read-only. It is the agreed baseline for engineering planning.
        </div>
      )}

      {generating && !content ? (
        <GeneratingState />
      ) : generating && content ? (
        <>
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
            <Sparkles className="size-4 animate-pulse" /> Generating a new version. You are viewing version {p.currentVersion} until it finishes.
          </div>
          <PrdDocument content={content} />
        </>
      ) : !content ? (
        <EmptyState
          icon={Sparkles}
          title="No PRD generated yet"
          description={
            ai.data?.configured === false
              ? 'AI generation is not configured on the server. An administrator needs to set LLM_PROVIDER and LLM_API_KEY.'
              : 'Submit the product brief to generate a PRD, or generate now from the submitted brief.'
          }
          action={
            <div className="flex gap-2">
              <Button variant="outline" asChild><Link to={`/projects/${id}/brief`}>Open brief</Link></Button>
              {can('prd:generate') && project.data?.briefStatus === 'submitted' && ai.data?.configured && (
                <Button onClick={runGenerate} loading={generate.isPending}><Sparkles /> Generate PRD</Button>
              )}
            </div>
          }
        />
      ) : (
        <PrdDocument
          content={draft ?? content}
          editing={editing}
          onChange={setDraft}
          extraTabs={editing ? undefined : [{ value: 'history', label: 'Version history', content: <VersionHistory projectId={id} currentVersion={p.currentVersion} approvedVersion={p.approvedVersion} /> }]}
        />
      )}

      {editing && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/90 backdrop-blur lg:left-[260px]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-10">
            <span className="text-[13px] text-muted-foreground">{dirty ? 'Editing · unsaved changes' : 'Editing · no changes yet'}</span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDraft(null)}><X /> Cancel</Button>
              <Button onClick={() => setSaveOpen(true)} disabled={!dirty}><Save /> Save as new version</Button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save changes</DialogTitle>
            <DialogDescription>Your edits are saved as version {p.currentVersion + 1}. Earlier versions stay in the history.</DialogDescription>
          </DialogHeader>
          <Field label="What changed?" htmlFor="change-summary" optional>
            <Input id="change-summary" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="e.g. Tightened MVP scope, added payment stories" maxLength={500} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveOpen(false)}>Cancel</Button>
            <Button onClick={doSave} loading={save.isPending}>Save version</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === 'approve' ? 'Approve this PRD?' : confirm === 'reopen' ? 'Reopen the PRD?' : 'Regenerate the PRD?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === 'approve'
                ? `Version ${p.currentVersion} becomes the approved baseline and the PRD is locked for editing. The project moves to Active.`
                : confirm === 'reopen'
                  ? 'The PRD returns to draft so it can be edited or regenerated. It will need approval again.'
                  : 'AI will write a new version from the current brief. The current version stays in the history.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirm === 'approve') approve.mutate(undefined, { onSuccess: () => toast.success('PRD approved'), onError: (e) => toast.error(errorMessage(e)) });
                if (confirm === 'reopen') reopen.mutate(undefined, { onSuccess: () => toast.success('PRD reopened'), onError: (e) => toast.error(errorMessage(e)) });
                if (confirm === 'regenerate') runGenerate();
              }}
            >
              {confirm === 'approve' ? 'Approve' : confirm === 'reopen' ? 'Reopen' : 'Regenerate'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={blocker.state === 'blocked'}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>Your edits to the PRD have not been saved.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.reset?.()}>Keep editing</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={() => blocker.proceed?.()}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
