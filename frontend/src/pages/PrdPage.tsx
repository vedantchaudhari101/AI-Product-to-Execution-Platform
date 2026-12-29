import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowLeft, Braces, CheckCircle2, ChevronRight, FileText, History, Lightbulb, Lock, MessageCircleQuestion, MoreHorizontal, PanelRightClose,
  PanelRightOpen, RefreshCw, Rocket, RotateCcw, Sparkles, X,
} from 'lucide-react';
import { useAIStatus, useApprovePrd, useCan, useGeneratePrd, usePrd, useProject, useReopenPrd, useRestoreVersion, useSubmitAnswers } from '@/api/hooks';
import type { Prd } from '@/api/types';
import { ApiError, errorMessage } from '@/lib/api';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { pulseBlueprint, useAmbientStore } from '@/stores/ambient';
import { MotionToggle } from '@/components/blueprint/MotionToggle';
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
import { AssumptionsBoard, AssumptionsPanel } from '@/components/workspace/AssumptionsPanel';
import { QuestionsPanel, useQuestionDrafts } from '@/components/workspace/QuestionsPanel';
import { HistoryPanel } from '@/components/workspace/HistoryPanel';
import { ProposalReviewDialog } from '@/components/workspace/ProposalReviewDialog';
import { AdvancedEditDialog, CompareDialog, VersionViewDialog } from '@/components/workspace/VersionDialogs';
import { RecommendationsView } from '@/components/workspace/RecommendationsView';
import { DOC_SECTIONS } from '@/components/workspace/meta';
import { GenerationProgress } from '@/components/workspace/GenerationProgress';

type PanelTab = 'assistant' | 'assumptions' | 'questions' | 'history';
type View = 'document' | 'assumptions' | 'recommendations';
const VIEWS: { id: View; label: string; icon: typeof Sparkles }[] = [
  { id: 'document', label: 'Document', icon: FileText },
  { id: 'assumptions', label: 'Assumptions', icon: Lightbulb },
  { id: 'recommendations', label: 'Recommendations', icon: Rocket },
];

/** Submit answers + decisions to the AI. Shared by the assumptions and questions panels. */
function ApplyFooter({ prd, onSubmit, pending, wide = false }: { prd: Prd; onSubmit: () => void; pending: boolean; wide?: boolean }) {
  const s = prd.reviewSummary;
  const missingRequired = s.questions.required - s.questions.requiredAnswered;
  const busy = prd.activeRefinement?.status === 'generating';
  return (
    <div className={cn('bg-card/95 p-3 backdrop-blur', wide ? 'flex items-center gap-4 max-sm:flex-col sm:flex-row-reverse sm:pl-6' : 'border-t')}>
      <Button className={cn(wide ? 'max-sm:w-full' : 'w-full')} onClick={onSubmit} loading={pending} disabled={busy || prd.approvalStatus === 'approved'}>
        <Sparkles /> Update PRD with answers and decisions
      </Button>
      <p className={cn('text-muted-foreground', wide ? 'flex-1 text-sm' : 'mt-1.5 text-center text-xs')}>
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
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find((v) => v.id === params.get('view'))?.id ?? 'document';
  // Beside the document the panel is open by default; the focused views start with the full width.
  const isPanelOpen = panelOpen ?? (wide && view === 'document');
  const [seed, setSeed] = useState({ text: '', n: 0 });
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
  // The background works harder while the AI does.
  const aiBusy = prd?.generationStatus === 'generating' || prd?.activeRefinement?.status === 'generating';
  useEffect(() => {
    useAmbientStore.getState().setEnergy(aiBusy ? 3 : 1);
    return () => useAmbientStore.getState().setEnergy(1);
  }, [aiBusy]);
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
  const goTo = (v: View) => {
    setParams(v === 'document' ? {} : { view: v });
    setPanelOpen(null);
    // The board already shows the assumptions, so the panel shouldn't repeat them.
    if (v === 'assumptions' && tab === 'assumptions') setTab('assistant');
    window.scrollTo({ top: 0 });
  };
  const openInDocument = (anchor: string) => {
    goTo('document');
    setCollapsed(new Set());
    // Wait for the document to render before looking for the item.
    setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  };
  const askAssistant = (text: string) => {
    setSeed((s) => ({ text, n: s.n + 1 }));
    openPanel('assistant');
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
      <div className="flex min-w-0 items-center gap-0.5 border-b px-2 pt-1.5" role="tablist" aria-label="Workspace panel">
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
            {t.badge ? <span className="rounded-md bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800 tabular-nums">{t.badge}</span> : null}
          </button>
        ))}
        <button type="button" onClick={() => setPanelOpen(false)} className="ml-auto cursor-pointer rounded p-1.5 text-muted-foreground hover:bg-muted" aria-label="Close panel">
          {wide ? <PanelRightClose className="size-4" /> : <X className="size-4" />}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin" role="tabpanel">
        {tab === 'assistant' && <AssistantPanel key={seed.n} seed={seed.text} projectId={id} prd={prd} canEdit={can('prd:edit')} onReview={setReviewId} />}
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
    <header className="sticky top-0 z-20 bg-white/90 shadow-header backdrop-blur-md max-lg:top-[60px] max-sm:static">
      <div className="flex min-h-[68px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 lg:px-6">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <Link to="/projects" className="hover:text-primary">Projects</Link>
            <ChevronRight className="size-3" />
            <Link to={`/projects/${id}`} className="inline-flex max-w-48 items-center gap-1 truncate hover:text-primary"><ArrowLeft className="size-3 lg:hidden" />{project.data?.name ?? 'Project'}</Link>
            <ChevronRight className="size-3" />
            <span className="font-semibold text-primary">PRD</span>
          </nav>
          <div className="mt-0.5 flex items-center gap-2 max-sm:flex-wrap">
            <h1 className="truncate text-xl font-extrabold tracking-[-0.025em] text-ink">{content ? <>{content.productName} <span className="font-medium text-muted-foreground max-xl:sr-only">Product Requirements</span></> : 'Product Requirements Document'}</h1>
            {content && <Badge variant="outline" className="font-mono">v{prd.currentVersion}</Badge>}
            <span className="inline-flex sm:max-xl:hidden"><PrdStatusBadge generation={prd.generationStatus} approval={prd.approvalStatus} /></span>
          </div>
        </div>
        {content && (
          <nav aria-label="PRD views" className="flex items-center gap-0.5 rounded-2xl bg-muted p-1 max-sm:w-full">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-current={view === v.id ? 'page' : undefined}
                onClick={() => goTo(v.id)}
                className={cn('inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold whitespace-nowrap outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-primary max-sm:flex-1 max-sm:px-1.5 max-sm:text-[13px]', view === v.id ? 'bg-card text-primary shadow-soft' : 'text-muted-foreground hover:text-foreground')}
              >
                <v.icon className="size-4 max-xl:hidden" /> {v.label}
                {v.id === 'assumptions' && s.assumptions.pending > 0 && <span aria-label={`${s.assumptions.pending} pending`} className="rounded-md bg-amber-100 px-1.5 text-xs font-semibold text-amber-800 tabular-nums">{s.assumptions.pending}</span>}
              </button>
            ))}
          </nav>
        )}
        {content && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden text-[13px] text-muted-foreground min-[1500px]:inline">
              {approved ? `Approved ${formatDate(prd.approvedAt)}` : `Updated ${timeAgo(prd.updatedAt)}`}
            </span>
            {!isPanelOpen && (
              <Button variant="outline" size="sm" onClick={() => openPanel('assistant')}><PanelRightOpen /> <span className="sm:max-xl:sr-only">AI assistant</span></Button>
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
            <MotionToggle className="max-lg:hidden" />
          </div>
        )}
      </div>
    </header>
  );

  const banners = (
    <div className="mb-6 space-y-3 empty:hidden">
      {prd.generationStatus === 'failed' && (
        <div className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 sm:flex-row sm:items-center">
          <AlertTriangle className="size-4 shrink-0" />
          <div className="flex-1"><span className="font-medium">PRD generation failed.</span> {prd.generationError}{content && ' The previous version is still shown.'}</div>
          {can('prd:generate') && !approved && <Button size="sm" variant="outline" onClick={runGenerate} loading={generate.isPending}><RefreshCw /> Try again</Button>}
        </div>
      )}
      {approved && (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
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
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center animate-pop-in">
          <Sparkles className="size-4 shrink-0 text-amber-600" />
          <div className="flex-1">
            <span className="font-medium">The AI proposed changes to {prd.activeRefinement.changedSections.length} section{prd.activeRefinement.changedSections.length === 1 ? '' : 's'}.</span>{' '}
            <span className="text-amber-900/80">Marked sections below are affected. Nothing is saved until you accept.</span>
          </div>
          <Button size="sm" onClick={() => setReviewId(prd.activeRefinement!.id)}>Review changes</Button>
        </div>
      )}
      {prd.activeRefinement?.status === 'generating' && (
        <div className="flex items-center gap-3 rounded-2xl border border-primary/20 bg-primary-soft/60 px-4 py-3 text-sm text-primary-strong" role="status">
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
      <div
        className={cn(
          'grid',
          view === 'document' && showToc && 'lg:grid-cols-[252px_minmax(0,1fr)]',
          wide && isPanelOpen && (view === 'document' ? 'lg:grid-cols-[252px_minmax(0,1fr)_420px]' : 'lg:grid-cols-[minmax(0,1fr)_420px]'),
        )}
      >
        {view === 'document' && showToc && (
          <aside className="sticky top-[69px] hidden h-[calc(100vh-69px)] py-4 pl-4 lg:block">
           <div className="h-full overflow-hidden rounded-[20px] border bg-card shadow-soft">
            <SectionNav
              content={content}
              review={s}
              highlighted={highlighted}
              onJump={jump}
              allCollapsed={collapsed.size === DOC_SECTIONS.length}
              onToggleAll={() => setCollapsed((c) => (c.size === DOC_SECTIONS.length ? new Set() : new Set(DOC_SECTIONS.map((d) => d.id))))}
            />
           </div>
          </aside>
        )}

        {view !== 'document' && (
          <main className="min-w-0 animate-fade-in">
            <div className="mx-auto max-w-[1240px] px-4 pt-6 empty:hidden sm:px-6 lg:px-10">{banners}</div>
            {view === 'assumptions' && <AssumptionsBoard projectId={id} prd={prd} canEdit={canEdit} footer={canEdit ? <ApplyFooter wide prd={prd} onSubmit={doSubmitAnswers} pending={submitAnswers.isPending} /> : undefined} />}
            {view === 'recommendations' && <RecommendationsView content={content} canAsk={canEdit} onOpen={openInDocument} onAsk={askAssistant} />}
          </main>
        )}
        {view === 'document' && <main className="min-w-0 px-3 pt-4 pb-24 sm:px-5">
          <article className="mx-auto max-w-[880px] rounded-[28px] border bg-card px-5 pt-6 pb-6 shadow-soft sm:px-9">
            {banners}
            <div className="mb-8">
              <h2 className="mt-2 text-[44px] leading-[1.02] font-extrabold tracking-[-0.04em] text-ink sm:text-[60px]">{content.productName}</h2>
              {/* Title block, as on an engineering drawing: what this sheet is, which revision, and how much it holds. */}
              <dl className="mt-6 grid grid-cols-3 overflow-hidden rounded-2xl border text-sm sm:grid-cols-6 [&>div]:-mt-px [&>div]:-ml-px [&>div]:border-t [&>div]:border-l [&>div]:px-3.5 [&>div]:py-3">
                {([
                  ['Version', prd.currentVersion],
                  ['Requirements', content.functionalRequirements.length],
                  ['Stories', content.userStories.length],
                  ['Epics', content.epics.length],
                  ['Journeys', content.userJourneys.length],
                  ['Workflows', content.workflows.length],
                ] as const).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="font-display text-2xl leading-tight font-extrabold text-ink tabular-nums">{value}</dd>
                  </div>
                ))}
                <div className="col-span-3 bg-canvas text-[13px] text-muted-foreground sm:col-span-6">
                  {prd.aiModel && <>Drafted with {prd.aiModel}. </>}
                  {prd.sources.length > 0 && <>Built from your brief and {prd.sources.map((d) => d.name + (d.truncated ? ' (partly)' : '')).join(', ')}. </>}
                  {approved ? `Approved ${formatDate(prd.approvedAt)}.` : `Updated ${timeAgo(prd.updatedAt)}.`}
                </div>
              </dl>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {([
                  { t: 'assumptions', icon: Lightbulb, tone: 'bg-pink text-primary', title: `${s.assumptions.pending} assumption${s.assumptions.pending === 1 ? '' : 's'} to review`, sub: `${s.assumptions.confirmed} confirmed, ${s.assumptions.rejected} rejected` },
                  { t: 'questions', icon: MessageCircleQuestion, tone: 'bg-amber-100 text-amber-800', title: `${openQuestions} question${openQuestions === 1 ? '' : 's'} to answer`, sub: `${s.questions.requiredAnswered} of ${s.questions.required} required answered` },
                ] as const).map((c) => (
                  <button key={c.t} type="button" onClick={() => openPanel(c.t)} className="group flex cursor-pointer items-center gap-3.5 rounded-2xl border bg-card px-4 py-3.5 text-left outline-none transition-[translate,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lift focus-visible:ring-4 focus-visible:ring-primary/25">
                    <span className={cn('flex size-10 items-center justify-center rounded-full', c.tone)}><c.icon className="size-[18px]" /></span>
                    <span className="flex-1"><span className="block font-display text-[17px] leading-tight font-extrabold">{c.title}</span><span className="block text-[13px] text-muted-foreground">{c.sub}</span></span>
                    <ChevronRight className="size-4 text-muted-foreground transition-transform duration-300 group-hover:translate-x-1" />
                  </button>
                ))}
              </div>
              <div className="mt-5"><SourceLegend /></div>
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
        </main>}

        {wide && isPanelOpen && (
          <aside className="sticky top-[69px] h-[calc(100vh-69px)] min-w-0 py-4 pr-4 animate-slide-in-right"><div className="h-full overflow-hidden rounded-[20px] border shadow-soft">{panel}</div></aside>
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
                if (confirm === 'approve') approve.mutate(undefined, { onSuccess: () => { toast.success('PRD approved'); pulseBlueprint(); }, onError: (e) => toast.error(errorMessage(e)) });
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
