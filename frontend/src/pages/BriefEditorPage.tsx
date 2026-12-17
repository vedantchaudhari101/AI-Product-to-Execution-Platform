import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, FileStack, Layers, PenLine, Save, Sparkles } from 'lucide-react';
import { useAIStatus, useBrief, useCan, useDocuments, useProject, useSaveBrief, useSubmitBrief, type BriefInput } from '@/api/hooks';
import type { Brief } from '@/api/types';
import { ApiError, errorMessage } from '@/lib/api';
import { timeAgo, toDateInput } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { ListEditor } from '@/components/ListEditor';
import { DocumentUploader } from '@/components/documents/DocumentUploader';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const MIN_DESCRIPTION = 30;

type InputMode = 'brief' | 'document' | 'both';
const MODES: { value: InputMode; title: string; text: string; icon: typeof PenLine }[] = [
  { value: 'brief', title: 'Write a brief', text: 'Describe the product in your own words.', icon: PenLine },
  { value: 'document', title: 'Upload documents', text: 'Use an existing PDF or Word spec.', icon: FileStack },
  { value: 'both', title: 'Combine both', text: 'Upload a spec and add your own notes.', icon: Layers },
];

type FormState = {
  projectName: string;
  productDescription: string;
  problemStatement: string;
  targetAudience: string;
  objectives: string[];
  expectedFeatures: string[];
  targetDeadline: string;
  teamSize: string;
  constraints: string;
};

const fromBrief = (b: Brief): FormState => ({
  projectName: b.projectName,
  productDescription: b.productDescription,
  problemStatement: b.problemStatement,
  targetAudience: b.targetAudience,
  objectives: b.objectives,
  expectedFeatures: b.expectedFeatures,
  targetDeadline: toDateInput(b.targetDeadline),
  teamSize: b.teamSize ? String(b.teamSize) : '',
  constraints: b.constraints,
});

function validate(f: FormState) {
  const errors: Partial<Record<keyof FormState, string>> = {};
  if (f.projectName.trim().length < 2) errors.projectName = 'Project name must be at least 2 characters';
  if (f.teamSize && !(/^\d+$/.test(f.teamSize) && +f.teamSize >= 1 && +f.teamSize <= 1000)) errors.teamSize = 'Enter a number between 1 and 1000';
  return errors;
}

const toPayload = (f: FormState): BriefInput => ({
  projectName: f.projectName.trim(),
  productDescription: f.productDescription,
  problemStatement: f.problemStatement,
  targetAudience: f.targetAudience,
  objectives: f.objectives,
  expectedFeatures: f.expectedFeatures,
  constraints: f.constraints,
  targetDeadline: f.targetDeadline || null,
  teamSize: f.teamSize ? Number(f.teamSize) : null,
});

export function BriefEditorPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const can = useCan();
  const readOnly = !can('brief:write');
  const project = useProject(id);
  const brief = useBrief(id);
  const ai = useAIStatus();
  const save = useSaveBrief(id);
  const submit = useSubmitBrief(id);
  const [form, setForm] = useState<FormState | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [confirm, setConfirm] = useState(false);
  const documents = useDocuments(id);
  const usableDocs = (documents.data ?? []).filter((d) => d.usableForGeneration).length;
  const [mode, setMode] = useState<InputMode | null>(null);
  const activeMode: InputMode = mode ?? ((documents.data?.length ?? 0) > 0 ? 'both' : 'brief');
  const showUploader = activeMode !== 'brief';

  useEffect(() => {
    if (brief.data && !form) setForm(fromBrief(brief.data));
  }, [brief.data, form]);

  const dirty = useMemo(() => !!form && !!brief.data && JSON.stringify(form) !== JSON.stringify(fromBrief(brief.data)), [form, brief.data]);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  if (brief.isLoading || !form) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-72" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  const prdExists = project.data?.prd.generationStatus !== 'not_started';
  const approved = project.data?.prd.approvalStatus === 'approved';

  const doSave = async (quiet = false) => {
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error('Fix the highlighted fields');
      return false;
    }
    try {
      const saved = await save.mutateAsync(toPayload(form));
      setForm(fromBrief(saved));
      if (!quiet) toast.success('Draft saved');
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };

  const doSubmit = async () => {
    setConfirm(false);
    if (form.productDescription.trim().length < MIN_DESCRIPTION && !usableDocs) {
      setErrors({
        productDescription: showUploader
          ? `Upload a readable document or describe the product in at least ${MIN_DESCRIPTION} characters`
          : `Describe the product in at least ${MIN_DESCRIPTION} characters`,
      });
      return;
    }
    if (!(await doSave(true))) return;
    submit.mutate(undefined, {
      onSuccess: () => {
        toast.success('Brief submitted. Generating your PRD…');
        navigate(`/projects/${id}/prd`);
      },
      onError: (e) => {
        if (e instanceof ApiError && e.code === 'AI_NOT_CONFIGURED') {
          toast.error('Brief saved, but AI generation is not configured on the server.', { description: e.message });
        } else toast.error(errorMessage(e));
      },
    });
  };

  const submitLabel = prdExists ? 'Submit and regenerate PRD' : 'Submit and generate PRD';

  return (
    <div className="mx-auto max-w-3xl animate-fade-in pb-24">
      <PageHeader
        eyebrow={<Link to={`/projects/${id}`} className="inline-flex items-center gap-1 hover:text-primary-strong"><ArrowLeft className="size-3.5" /> {project.data?.name ?? 'Project'}</Link>}
        icon={PenLine}
        title="Product brief"
        description="Describe the idea in your own words. The more context you give, the better the PRD."
        actions={
          brief.data?.status === 'submitted' ? (
            <Badge variant="success"><CheckCircle2 /> Submitted {timeAgo(brief.data.submittedAt)}</Badge>
          ) : (
            <Badge variant="secondary">Draft</Badge>
          )
        }
      />

      <div className="mb-6 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="How do you want to start?">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={activeMode === m.value}
            onClick={() => setMode(m.value)}
            className={cn(
              'group flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-border bg-card p-4 text-left shadow-[0_3px_0_0_var(--border)] transition-all hover:-translate-y-0.5 hover:border-primary/40 active:translate-y-0.5 active:shadow-none',
              activeMode === m.value && 'border-primary bg-primary-soft/50 shadow-[0_3px_0_0_var(--primary)]',
            )}
          >
            <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl transition-all group-hover:-rotate-6', activeMode === m.value ? 'bg-primary text-white' : 'bg-pink text-primary')}>
              <m.icon className="size-[18px]" />
            </span>
            <span>
              <span className="block font-display text-[15px] font-extrabold">{m.title}</span>
              <span className="block text-xs text-muted-foreground">{m.text}</span>
            </span>
          </button>
        ))}
      </div>

      {showUploader && (
        <Card className="mb-6 animate-fade-in">
          <CardHeader>
            <CardTitle>Requirement documents</CardTitle>
            <CardDescription>
              Text is extracted on upload and combined with anything you write below. Scanned PDFs without selectable text are detected and not used.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DocumentUploader projectId={id} readOnly={readOnly} />
          </CardContent>
        </Card>
      )}

      <fieldset disabled={readOnly} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>{activeMode === 'document' ? 'Additional instructions' : 'The product'}</CardTitle>
            <CardDescription>
              {activeMode === 'document' ? 'Optional. Anything the documents do not say, or what to focus on.' : 'What are you building, and why?'}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <Field label="Project name" htmlFor="b-name" error={errors.projectName}>
              <Input id="b-name" value={form.projectName} onChange={(e) => set('projectName', e.target.value)} aria-invalid={!!errors.projectName} />
            </Field>
            <Field
              label="Product description"
              htmlFor="b-desc"
              error={errors.productDescription}
              hint={
                usableDocs
                  ? `${form.productDescription.trim().length} characters · optional because ${usableDocs} readable document${usableDocs === 1 ? ' is' : 's are'} uploaded`
                  : `${form.productDescription.trim().length} characters · at least ${MIN_DESCRIPTION} needed to generate a PRD`
              }
            >
              <Textarea
                id="b-desc"
                rows={7}
                value={form.productDescription}
                onChange={(e) => set('productDescription', e.target.value)}
                placeholder="e.g. A food delivery app like Swiggy. V1 supports customer registration, restaurant listings, ordering, payments and order tracking. We have 10 weeks and 6 developers."
                aria-invalid={!!errors.productDescription}
              />
            </Field>
            <Field label="Problem statement" htmlFor="b-problem" optional>
              <Textarea id="b-problem" rows={3} value={form.problemStatement} onChange={(e) => set('problemStatement', e.target.value)} placeholder="What problem does this solve, and for whom?" />
            </Field>
            <Field label="Target audience" htmlFor="b-audience" optional>
              <Textarea id="b-audience" rows={2} value={form.targetAudience} onChange={(e) => set('targetAudience', e.target.value)} placeholder="Who are the primary users?" />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Goals and scope</CardTitle>
            <CardDescription>Press Enter to add each item.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <Field label="Main objectives" htmlFor="b-objectives" optional>
              <ListEditor id="b-objectives" value={form.objectives} onChange={(v) => set('objectives', v)} placeholder="e.g. Launch an MVP in one city" disabled={readOnly} />
            </Field>
            <Field label="Expected features" htmlFor="b-features" optional>
              <ListEditor id="b-features" value={form.expectedFeatures} onChange={(v) => set('expectedFeatures', v)} placeholder="e.g. Real-time order tracking" disabled={readOnly} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Delivery constraints</CardTitle>
            <CardDescription>Helps the AI scope must-haves realistically.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Target deadline" htmlFor="b-deadline" optional>
                <Input id="b-deadline" type="date" value={form.targetDeadline} onChange={(e) => set('targetDeadline', e.target.value)} />
              </Field>
              <Field label="Estimated team size" htmlFor="b-team" optional error={errors.teamSize}>
                <Input id="b-team" inputMode="numeric" value={form.teamSize} onChange={(e) => set('teamSize', e.target.value)} aria-invalid={!!errors.teamSize} />
              </Field>
            </div>
            <Field label="Additional constraints or requirements" htmlFor="b-constraints" optional>
              <Textarea id="b-constraints" rows={3} value={form.constraints} onChange={(e) => set('constraints', e.target.value)} placeholder="Tech stack, compliance, budget, integrations…" />
            </Field>
          </CardContent>
        </Card>
      </fieldset>

      {!readOnly && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 shadow-[0_-8px_24px_-16px_rgb(31_25_38/0.3)] backdrop-blur lg:left-[var(--sidebar-w)]">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <span className="text-[13px] text-muted-foreground">
              {dirty ? 'Unsaved changes' : brief.data?.updatedAt ? `Saved ${timeAgo(brief.data.updatedAt)}` : ''}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => doSave()} loading={save.isPending && !submit.isPending} disabled={!dirty}>
                <Save /> Save draft
              </Button>
              {can('prd:generate') && (
                <Button onClick={() => (prdExists ? setConfirm(true) : doSubmit())} loading={submit.isPending} disabled={approved || ai.data?.configured === false}>
                  <Sparkles /> {submitLabel}
                </Button>
              )}
            </div>
          </div>
          {(approved || ai.data?.configured === false) && (
            <p className="mx-auto max-w-3xl px-4 pb-3 text-xs text-muted-foreground sm:px-6">
              {approved ? 'The PRD is approved. Reopen it from the PRD page before regenerating.' : 'AI generation is not configured on the server, so you can save drafts but not generate yet.'}
            </p>
          )}
        </div>
      )}

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerate the PRD?</AlertDialogTitle>
            <AlertDialogDescription>
              AI will create a new PRD version from this brief. Your current version stays in the version history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doSubmit}>Regenerate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
