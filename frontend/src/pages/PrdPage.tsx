import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowLeft, Braces, CheckCircle2, ChevronRight, FileText, History, Lightbulb, Lock, MessageCircleQuestion, MoreHorizontal, PanelRightClose,
  PanelRightOpen, RefreshCw, RotateCcw, Sparkles, X,
} from 'lucide-react';
import { useAIStatus, useApprovePrd, useCan, useGeneratePrd, usePrd, useProject, useReopenPrd, useRestoreVersion, useSubmitAnswers } from '@/api/hooks';
import type { Prd } from '@/api/types';
import { ApiError, errorMessage } from '@/lib/api';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { EmptyState } from '@/components/EmptyState';
import { PrdStatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { SourceLegend } from '@/components/workspace/atoms';
import { PrdDocumentView } from '@/components/workspace/PrdDocumentView';
import { SectionNav } from '@/components/workspace/SectionNav';
import { AssistantPanel } from '@/components/workspace/AssistantPanel';
import { AssumptionsPanel } from '@/components/workspace/AssumptionsPanel';
import { QuestionsPanel, useQuestionDrafts } from '@/components/workspace/QuestionsPanel';
import { HistoryPanel } from '@/components/workspace/HistoryPanel';
import { ProposalReviewDialog } from '@/components/workspace/ProposalReviewDialog';
import { AdvancedEditDialog, CompareDialog, VersionViewDialog } from '@/components/workspace/VersionDialogs';
import { DOC_SECTIONS } from '@/components/workspace/meta';
import { GenerationProgress } from '@/components/workspace/GenerationProgress';

type PanelTab = 'assistant' | 'assumptions' | 'questions' | 'history';

/** Submit answers + decisions to the AI. Shared by the assumptions and questions panels. */
function ApplyFooter({ prd, onSubmit, pending }: { prd: Prd; onSubmit: () => void; pending: boolean }) {
  const s = prd.reviewSummary;
  const missingRequired = s.questions.required - s.questions.requiredAnswered;
  const busy = prd.activeRefinement?.status === 'generating';
  return (
    <div className="border-t bg-card/95 p-3 backdrop-blur">
      <Button className="w-full" onClick={onSubmit} loading={pending} disabled={busy || prd.approvalStatus === 'approved'}>
        <Sparkles /> Update PRD with answers and decisions
      </Button>
      <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
        {busy ? 'An AI request is already running.' : missingRequired > 0 ? `${missingRequired} required question${missingRequired === 1 ? '' : 's'} still unanswered.` : 'You will review the proposed changes before they are saved.'}
      </p>
    </div>
  );
}

export function PrdPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const project = useProject(id);
  const prdQ = usePrd(id);
  const ai = useAIStatus();
  const generate = useGeneratePrd(id);
  const approve = useApprovePrd(id);
  const reopen = useReopenPrd(id);
  const restore = useRestoreVersion(id);
  const submitAnswers = useSubmitAnswers(id);

  const wide = useMediaQuery('(min-width: 1400px)');
  const showToc = useMediaQuery('(min-width: 1024px)');
  const [panelOpen, setPanelOpen] = useState<boolean | null>(null);
  const isPanelOpen = panelOpen ?? wide;
  const [tab, setTab] = useState<PanelTab>('assistant');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [viewVersion, setViewVersion] = useState<number | null>(null);
  const [compare, setCompare] = useState<{ from: number; to: number } | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<'approve' | 'regenerate' | 'reopen' | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  const prd = prdQ.data;
  const drafts = useQuestionDrafts(prd ?? ({ questionAnswers: [], content: null } as unknown as Prd));
  const highlighted = prd?.activeRefinement?.status === 'ready' ? new Set<string>(prd.activeRefinement.changedSections) : undefined;

  // Announce when a background refinement finishes.
  const activeStatus = prd?.activeRefinement?.status;
  const [lastStatus, setLastStatus] = useState(activeStatus);
  useEffect(() => {
    if (lastStatus === 'generating' && activeStatus === 'ready') toast.success('The AI proposal is ready to review', { action: { label: 'Review', onClick: () => setReviewId(prd?.activeRefinement?.id ?? null) } });
    setLastStatus(activeStatus);
  }, [activeStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  if (prdQ.isLoading || project.isLoading) {
    return <div className="mx-auto max-w-4xl space-y-4 p-8"><Skeleton className="h-8 w-80" /><Skeleton className="h-10 w-full" /><Skeleton className="h-96" /></div>;
  }
  if (prdQ.isError || !prd) {
    return <div className="p-8"><EmptyState icon={AlertTriangle} title="Could not load the PRD" description={errorMessage(prdQ.error)} action={<Button variant="outline" onClick={() => prdQ.refetch()}>Retry</Button>} /></div>;
  }

  const approved = prd.approvalStatus === 'approved';
  const generating = prd.generationStatus === 'generating';
  const content = prd.content;
  const canEdit = can('prd:edit') && !approved;
  const s = prd.reviewSummary;
  const openQuestions = s.questions.total - s.questions.answered;

  const openPanel = (t: PanelTab) => {
    setTab(t);
    setPanelOpen(true);
  };
  const jump = (sectionId: string) => {
    setCollapsed((c) => {
      const n = new Set(c);
      n.delete(sectionId);
      return n;
    });
    requestAnimationFrame(() => document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const runGenerate = () =>
    generate.mutate(undefined, { onSuccess: () => toast.success('Generating a new version…'), onError: (e) => toast.error(errorMessage(e)) });
  const doSubmitAnswers = () => {
    const dirty = drafts.dirtyAnswers();
    submitAnswers.mutate(dirty, {
      onSuccess: () => {
        drafts.markSaved(dirty.map((d) => d.questionId));
        setMissing(new Set());
        setTab('assistant');
        toast.success('Sent to the AI. You will review the proposed update before it is saved.');
      },
      onError: (e) => {
        if (e instanceof ApiError && e.code === 'INCOMPLETE_ANSWERS') {
          const ids = (content?.clarificationQuestions ?? []).filter((q) => q.required && e.message.includes(q.id)).map((q) => q.id);
          setMissing(new Set(ids));
          setTab('questions');
          toast.error('Answer the required questions first', { description: ids.join(', ') });
        } else toast.error(errorMessage(e));
      },
    });
  };

  const footer = canEdit ? <ApplyFooter prd={prd} onSubmit={doSubmitAnswers} pending={submitAnswers.isPending} /> : undefined;
  const tabs: { id: PanelTab; label: string; icon: typeof Sparkles; badge?: number }[] = [
    { id: 'assistant', label: 'AI assistant', icon: Sparkles },
    { id: 'assumptions', label: 'Assumptions', icon: Lightbulb, badge: s.assumptions.pending || undefined },
    { id: 'questions', label: 'Questions', icon: MessageCircleQuestion, badge: openQuestions || undefined },
    { id: 'history', label: 'History', icon: History },
  ];

  const panel = content && (
    <div className="@container flex h-full min-w-0 flex-col bg-card">
      <div className="flex min-w-0 items-center gap-0.5 border-b px-2 pt-2" role="tablist" aria-label="Workspace panel">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-label={t.label}
            title={t.label}
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              '-mb-px flex cursor-pointer items-center gap-1.5 border-b-[3px] border-transparent px-2.5 py-2.5 font-display text-[13px] font-bold whitespace-nowrap text-muted-foreground transition-colors hover:text-primary',
              tab === t.id && 'border-primary text-primary',
            )}
          >
            <t.icon className="size-3.5" />
            <span className={cn(tab !== t.id && '@max-[520px]:hidden')}>{t.label}</span>
            {t.badge ? <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">{t.badge}</span> : null}
          </button>
        ))}
        <button type="button" onClick={() => setPanelOpen(false)} className="ml-auto cursor-pointer rounded p-1.5 text-muted-foreground hover:bg-muted" aria-label="Close panel">
          {wide ? <PanelRightClose className="size-4" /> : <X className="size-4" />}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin" role="tabpanel">
        {tab === 'assistant' && <AssistantPanel projectId={id} prd={prd} canEdit={can('prd:edit')} onReview={setReviewId} />}
        {tab === 'assumptions' && <AssumptionsPanel projectId={id} prd={prd} canEdit={canEdit} footer={footer} />}
        {tab === 'questions' && <QuestionsPanel projectId={id} prd={prd} canEdit={canEdit} state={drafts} missing={missing} footer={footer} />}
        {tab === 'history' && (
          <HistoryPanel
            projectId={id}
            currentVersion={prd.currentVersion}
            approvedVersion={prd.approvedVersion}
            canRestore={canEdit}
            onView={setViewVersion}
            onCompare={(from, to) => setCompare({ from, to })}
            onRestore={setRestoreTarget}
          />
        )}
      </div>
    </div>
  );

  const header = (
    <header className="sticky top-0 z-20 border-b bg-card/95 shadow-header backdrop-blur-md max-lg:top-[60px]">
      <div className="flex min-h-[68px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 lg:px-6">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <Link to="/projects" className="hover:text-primary">Projects</Link>
            <ChevronRight className="size-3" />
            <Link to={`/projects/${id}`} className="inline-flex max-w-48 items-center gap-1 truncate hover:text-primary"><ArrowLeft className="size-3 lg:hidden" />{project.data?.name ?? 'Project'}</Link>
            <ChevronRight className="size-3" />
            <span className="font-semibold text-primary">PRD</span>
          </nav>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-extrabold tracking-tight text-ink">{content ? `${content.productName} — Product Requirements` : 'Product Requirements Document'}</h1>
            {content && <Badge variant="outline" className="font-mono">v{prd.currentVersion}</Badge>}
            <PrdStatusBadge generation={prd.generationStatus} approval={prd.approvalStatus} />
          </div>
        </div>
        {content && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden text-xs text-muted-foreground xl:inline">
              {approved ? `Approved ${formatDate(prd.approvedAt)}` : `Updated ${timeAgo(prd.updatedAt)}`}
            </span>
            {!isPanelOpen && (
              <Button variant="outline" size="sm" onClick={() => openPanel('assistant')}><PanelRightOpen /> AI assistant</Button>
            )}
            {approved ? (
              can('prd:approve') && <Button variant="outline" size="sm" onClick={() => setConfirm('reopen')}><RotateCcw /> Reopen</Button>
            ) : (
              can('prd:approve') && <Button size="sm" onClick={() => setConfirm('approve')} disabled={generating}><CheckCircle2 /> Approve</Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="More actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => openPanel('history')}><History /> Version history</DropdownMenuItem>
                <DropdownMenuItem asChild><Link to={`/projects/${id}/brief`}><FileText /> Brief and documents</Link></DropdownMenuItem>
                {can('prd:generate') && !approved && (
                  <DropdownMenuItem onSelect={() => setConfirm('regenerate')} disabled={generating || ai.data?.configured === false}><RefreshCw /> Regenerate from scratch</DropdownMenuItem>
                )}
                {canEdit && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setAdvanced(true)} disabled={generating}><Braces /> Advanced edit (JSON)</DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
    </header>
  );

  const banners = (
    <div className="space-y-3">
      {prd.generationStatus === 'failed' && (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 sm:flex-row sm:items-center">
          <AlertTriangle className="size-4 shrink-0" />
          <div className="flex-1"><span className="font-medium">PRD generation failed.</span> {prd.generationError}{content && ' The previous version is still shown.'}</div>
          {can('prd:generate') && !approved && <Button size="sm" variant="outline" onClick={runGenerate} loading={generate.isPending}><RefreshCw /> Try again</Button>}
        </div>
      )}
      {approved && (
        <div className="flex items-center gap-3 rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <Lock className="size-4 shrink-0" /> Approved and read-only (version {prd.approvedVersion}). This is the agreed baseline for engineering planning.
        </div>
      )}
      {generating && content && (
        <div>
          <GenerationProgress compact stage={prd.generationStage} startedAt={prd.generationStartedAt} />
          <p className="mt-1.5 px-1 text-xs text-muted-foreground">Generating a new version. You are viewing version {prd.currentVersion} until it finishes.</p>
        </div>
      )}
      {prd.activeRefinement?.status === 'ready' && (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center animate-pop-in">
          <Sparkles className="size-4 shrink-0 text-amber-600" />
          <div className="flex-1">
            <span className="font-medium">The AI proposed changes to {prd.activeRefinement.changedSections.length} section{prd.activeRefinement.changedSections.length === 1 ? '' : 's'}.</span>{' '}
            <span className="text-amber-900/80">Marked sections below are affected. Nothing is saved until you accept.</span>
          </div>
          <Button size="sm" onClick={() => setReviewId(prd.activeRefinement!.id)}>Review changes</Button>
        </div>
      )}
      {prd.activeRefinement?.status === 'generating' && (
        <div className="flex items-center gap-3 rounded-2xl border-2 border-primary/20 bg-primary-soft/60 px-4 py-3 text-sm text-primary-strong" role="status">
          <Sparkles className="size-4 animate-pulse" /> The AI is working on “{prd.activeRefinement.prompt}”. You can keep reading.
        </div>
      )}
    </div>
  );

  if (!content) {
    return (
      <div className="animate-fade-in">
        {header}
        <div className="mx-auto max-w-3xl px-4 py-8">
          {banners}
          {generating ? (
            <GenerationProgress stage={prd.generationStage} startedAt={prd.generationStartedAt} />
          ) : (
            <EmptyState
              className="mt-6"
              icon={Sparkles}
              title="No PRD generated yet"
              description={
                ai.data?.configured === false
                  ? 'AI generation is not configured on the server. An administrator needs to set GEMINI_API_KEY in the backend .env.'
                  : 'Write a product brief, upload a requirements document, or both. Then generate a detailed PRD.'
              }
              action={
                <div className="flex gap-2">
                  <Button variant="outline" asChild><Link to={`/projects/${id}/brief`}>Open brief and documents</Link></Button>
                  {can('prd:generate') && ai.data?.configured && (
                    <Button onClick={runGenerate} loading={generate.isPending}><Sparkles /> Generate PRD</Button>
                  )}
                </div>
              }
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      {header}
      <div className={cn('grid', showToc ? 'lg:grid-cols-[230px_minmax(0,1fr)]' : '', wide && isPanelOpen && 'lg:grid-cols-[230px_minmax(0,1fr)_400px]')}>
        {showToc && (
          <aside className="sticky top-[69px] hidden h-[calc(100vh-69px)] border-r bg-card lg:block">
            <SectionNav
              content={content}
              review={s}
              highlighted={highlighted}
              onJump={jump}
              allCollapsed={collapsed.size === DOC_SECTIONS.length}
              onToggleAll={() => setCollapsed((c) => (c.size === DOC_SECTIONS.length ? new Set() : new Set(DOC_SECTIONS.map((d) => d.id))))}
            />
          </aside>
        )}

        <main className="min-w-0 bg-canvas px-3 pt-6 pb-24 sm:px-6 lg:px-10">
          <article className="mx-auto max-w-[860px] rounded-3xl border bg-card px-5 pt-7 pb-4 shadow-soft sm:px-10">
            {banners}
            <div className="mt-6 mb-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-pink px-3 py-1 text-[11px] font-bold tracking-wider text-primary uppercase"><FileText className="size-3.5" /> Product Requirements Document</div>
              <h2 className="mt-3 text-4xl font-extrabold tracking-tight text-ink">{content.productName}</h2>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
                <span>Version {prd.currentVersion}</span>
                <span>{content.functionalRequirements.length} requirements · {content.userStories.length} stories · {content.epics.length} epics · {content.userJourneys.length} journeys · {content.workflows.length} workflows</span>
                {prd.aiModel && <span>Generated with {prd.aiModel}</span>}
              </div>
              {prd.sources.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
                  <FileText className="size-3.5" /> Built from your brief and {prd.sources.map((d) => d.name + (d.truncated ? ' (partly)' : '')).join(', ')}
                </div>
              )}
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => openPanel('assumptions')} className="group flex cursor-pointer items-center gap-3 rounded-2xl border-2 bg-card px-3.5 py-3 text-left shadow-[0_3px_0_0_var(--border)] transition-all hover:-translate-y-0.5 hover:border-primary/40 active:translate-y-0.5 active:shadow-none">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-pink text-primary transition-transform group-hover:-rotate-6"><Lightbulb className="size-[18px]" /></span>
                  <span className="flex-1 text-[13px]"><span className="font-display text-[15px] font-extrabold">{s.assumptions.pending} assumption{s.assumptions.pending === 1 ? '' : 's'} to review</span><span className="block text-xs text-muted-foreground">{s.assumptions.confirmed} confirmed · {s.assumptions.rejected} rejected</span></span>
                  <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </button>
                <button type="button" onClick={() => openPanel('questions')} className="group flex cursor-pointer items-center gap-3 rounded-2xl border-2 bg-card px-3.5 py-3 text-left shadow-[0_3px_0_0_var(--border)] transition-all hover:-translate-y-0.5 hover:border-primary/40 active:translate-y-0.5 active:shadow-none">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 transition-transform group-hover:-rotate-6"><MessageCircleQuestion className="size-[18px]" /></span>
                  <span className="flex-1 text-[13px]"><span className="font-display text-[15px] font-extrabold">{openQuestions} question{openQuestions === 1 ? '' : 's'} to answer</span><span className="block text-xs text-muted-foreground">{s.questions.requiredAnswered}/{s.questions.required} required answered</span></span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              </div>
              <div className="mt-4"><SourceLegend /></div>
            </div>
            <PrdDocumentView
              content={content}
              collapsed={collapsed}
              onToggle={(sid) => setCollapsed((c) => { const n = new Set(c); if (n.has(sid)) n.delete(sid); else n.add(sid); return n; })}
              highlighted={highlighted}
              reviews={prd.assumptionReviews}
              answers={prd.questionAnswers}
              onOpenPanel={openPanel}
            />
          </article>
        </main>

        {wide && isPanelOpen && (
          <aside className="sticky top-[69px] h-[calc(100vh-69px)] min-w-0 border-l animate-slide-in-right">{panel}</aside>
        )}
      </div>

      {!wide && isPanelOpen && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" onClick={() => setPanelOpen(false)} />
          <aside className="absolute inset-y-0 right-0 w-[min(440px,100vw)] border-l shadow-2xl animate-slide-in-right">{panel}</aside>
        </div>
      )}

      <ProposalReviewDialog key={reviewId ?? 'none'} projectId={id} refinementId={reviewId} currentVersion={prd.currentVersion} canDecide={canEdit} onClose={() => setReviewId(null)} />
      <VersionViewDialog projectId={id} version={viewVersion} currentVersion={prd.currentVersion} canRestore={canEdit} onClose={() => setViewVersion(null)} onRestore={(v) => { setViewVersion(null); setRestoreTarget(v); }} />
      <CompareDialog projectId={id} initial={compare} onClose={() => setCompare(null)} />
      {canEdit && <AdvancedEditDialog projectId={id} open={advanced} content={content} baseVersion={prd.currentVersion} onClose={() => setAdvanced(false)} />}

      <AlertDialog open={restoreTarget !== null} onOpenChange={(o) => !o && setRestoreTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore version {restoreTarget}?</AlertDialogTitle>
            <AlertDialogDescription>Its content is saved as version {prd.currentVersion + 1}. The current version stays in the history, so you can switch back at any time.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => restore.mutate(restoreTarget!, { onSuccess: (p) => toast.success(`Restored as version ${p.currentVersion}`), onError: (e) => toast.error(errorMessage(e)) })}>Restore</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === 'approve' ? 'Approve this PRD?' : confirm === 'reopen' ? 'Reopen the PRD?' : 'Regenerate the PRD from scratch?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === 'approve'
                ? `Version ${prd.currentVersion} becomes the approved baseline and the PRD is locked. ${s.assumptions.pending ? `${s.assumptions.pending} assumption(s) are still pending review. ` : ''}${s.questions.required - s.questions.requiredAnswered ? `${s.questions.required - s.questions.requiredAnswered} required question(s) are unanswered.` : ''}`
                : confirm === 'reopen'
                  ? 'The PRD returns to draft so it can be refined. It will need approval again.'
                  : 'AI writes a completely new version from the brief and documents. To change specific parts, use the AI assistant instead. The current version stays in the history.'}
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
    </div>
  );
}
