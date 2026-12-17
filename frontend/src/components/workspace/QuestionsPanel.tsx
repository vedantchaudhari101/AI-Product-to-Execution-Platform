import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Save } from 'lucide-react';
import { useSaveAnswers, type AnswerInput } from '@/api/hooks';
import type { ClarificationQuestion, Prd, QuestionAnswer } from '@/api/types';
import { ApiError, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { IdTag } from './atoms';
import { SECTION_LABELS } from './meta';

type Draft = { answer: string; selectedOptions: string[] };
const toDraft = (a?: QuestionAnswer): Draft => ({ answer: a?.answer ?? '', selectedOptions: a?.selectedOptions ?? [] });
const filled = (d: Draft) => !!d.answer.trim() || d.selectedOptions.length > 0;
const same = (a: Draft, b: Draft) => a.answer.trim() === b.answer.trim() && a.selectedOptions.join('\u0000') === b.selectedOptions.join('\u0000');

function QuestionCard({
  q, draft, saved, onChange, onSave, saving, canEdit, missing: flagged,
}: {
  q: ClarificationQuestion;
  draft: Draft;
  saved?: QuestionAnswer;
  onChange: (d: Draft) => void;
  onSave: () => void;
  saving: boolean;
  canEdit: boolean;
  missing: boolean;
}) {
  const dirty = !same(draft, toDraft(saved));
  const state = dirty ? 'unsaved' : saved ? (saved.status === 'incorporated' ? 'incorporated' : 'saved') : 'unanswered';
  const inputName = `q-${q.id}`;
  // Stop flagging a required question once the user has started answering it.
  const missing = flagged && !draft.answer.trim() && draft.selectedOptions.length === 0;
  return (
    <li
      className={cn('rounded-xl border bg-card p-3.5 transition-colors', missing && 'border-red-300 ring-2 ring-red-100', state === 'incorporated' && 'bg-emerald-50/30')}
      data-testid={`question-${q.id}`}
    >
      <fieldset disabled={!canEdit}>
        <legend className="flex w-full flex-wrap items-center gap-1.5">
          <IdTag>{q.id}</IdTag>
          <Badge variant={q.required ? 'danger' : 'secondary'}>{q.required ? 'Required' : 'Optional'}</Badge>
          {q.relatedSection && <Badge variant="outline">{SECTION_LABELS[q.relatedSection] ?? q.relatedSection}</Badge>}
          <span className="ml-auto text-[11px] text-muted-foreground">
            {state === 'unsaved' && <span className="text-amber-700">Unsaved</span>}
            {state === 'saved' && <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-3" />Saved</span>}
            {state === 'incorporated' && <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-3" />In v{saved?.incorporatedInVersion}</span>}
            {state === 'unanswered' && 'Not answered'}
          </span>
        </legend>
        <p className="mt-2 text-sm font-medium">{q.question}</p>
        {q.context && <p className="mt-1 text-[12px] text-muted-foreground">{q.context}</p>}

        <div className="mt-3 space-y-2">
          {q.type === 'single_choice' && (
            <div role="radiogroup" aria-label={q.question} className="grid gap-1.5">
              {q.options.map((o) => (
                <label key={o} className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px] transition-colors hover:bg-muted/50', draft.selectedOptions[0] === o && 'border-primary bg-primary/[0.04]')}>
                  <input type="radio" name={inputName} className="accent-[var(--primary)]" checked={draft.selectedOptions[0] === o} onChange={() => onChange({ ...draft, selectedOptions: [o] })} />
                  {o}
                </label>
              ))}
            </div>
          )}
          {q.type === 'multiple_choice' && (
            <div className="grid gap-1.5" aria-label={q.question}>
              {q.options.map((o) => {
                const on = draft.selectedOptions.includes(o);
                return (
                  <label key={o} className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px] transition-colors hover:bg-muted/50', on && 'border-primary bg-primary/[0.04]')}>
                    <input
                      type="checkbox"
                      className="accent-[var(--primary)]"
                      checked={on}
                      onChange={() => onChange({ ...draft, selectedOptions: on ? draft.selectedOptions.filter((x) => x !== o) : [...draft.selectedOptions, o] })}
                    />
                    {o}
                  </label>
                );
              })}
              <span className="text-[11px] text-muted-foreground">Select all that apply.</span>
            </div>
          )}
          <Textarea
            rows={q.type === 'free_text' ? 3 : 2}
            value={draft.answer}
            onChange={(e) => onChange({ ...draft, answer: e.target.value })}
            placeholder={q.type === 'free_text' ? 'Type your answer…' : 'Add details (optional)'}
            aria-label={q.type === 'free_text' ? `Answer to ${q.id}` : `Details for ${q.id}`}
            maxLength={5000}
          />
          {missing && <p className="flex items-center gap-1 text-[12px] text-red-700"><AlertCircle className="size-3.5" /> This question is required before the PRD can be updated.</p>}
          {canEdit && dirty && (
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={onSave} loading={saving}><Save /> Save answer</Button>
            </div>
          )}
        </div>
      </fieldset>
    </li>
  );
}

export function useQuestionDrafts(prd: Prd) {
  const saved = useMemo(() => new Map(prd.questionAnswers.map((a) => [a.questionId, a])), [prd.questionAnswers]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const touched = useRef(new Set<string>());
  // Re-sync with the server after saves and new versions, keeping edits the user has not saved.
  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, Draft> = {};
      for (const q of prd.content?.clarificationQuestions ?? []) {
        next[q.id] = touched.current.has(q.id) && prev[q.id] ? prev[q.id] : toDraft(saved.get(q.id));
      }
      return next;
    });
  }, [prd.content, saved]);
  const setDraft = (id: string, d: Draft) => {
    touched.current.add(id);
    setDrafts((prev) => ({ ...prev, [id]: d }));
  };
  const markSaved = (ids: string[]) => ids.forEach((id) => touched.current.delete(id));
  const dirtyAnswers = (): AnswerInput[] =>
    Object.entries(drafts)
      .filter(([id, d]) => !same(d, toDraft(saved.get(id))))
      .map(([questionId, d]) => ({ questionId, answer: d.answer, selectedOptions: d.selectedOptions }));
  return { drafts, setDraft, markSaved, saved, dirtyAnswers };
}

export function QuestionsPanel({
  prd, projectId, canEdit, state, missing, footer,
}: {
  prd: Prd;
  projectId: string;
  canEdit: boolean;
  state: ReturnType<typeof useQuestionDrafts>;
  missing: Set<string>;
  footer?: React.ReactNode;
}) {
  const save = useSaveAnswers(projectId);
  const [savingId, setSavingId] = useState<string | null>(null);
  const questions = prd.content?.clarificationQuestions ?? [];
  const s = prd.reviewSummary.questions;
  const unsaved = state.dirtyAnswers().length;

  const saveOne = (id: string) => {
    const d = state.drafts[id];
    setSavingId(id);
    save.mutate([{ questionId: id, answer: d.answer, selectedOptions: d.selectedOptions }], {
      onSuccess: () => {
        state.markSaved([id]);
        toast.success(filled(d) ? `Answer to ${id} saved` : `Answer to ${id} cleared`);
      },
      onError: (e) => toast.error(e instanceof ApiError ? e.message : errorMessage(e)),
      onSettled: () => setSavingId(null),
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 border-b p-4">
        <p className="text-[13px] text-muted-foreground">Answer individually and save as you go, or answer several and submit them together to update the PRD.</p>
        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="font-medium">{s.answered} of {s.total} answered</span>
            <span className={cn(s.requiredAnswered < s.required ? 'text-red-700' : 'text-emerald-700')}>{s.requiredAnswered}/{s.required} required</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${s.total ? (s.answered / s.total) * 100 : 0}%` }} /></div>
        </div>
        {unsaved > 0 && canEdit && (
          <div className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {unsaved} unsaved answer{unsaved === 1 ? '' : 's'}
            <Button size="sm" variant="outline" className="h-7" loading={save.isPending && !savingId} onClick={() => {
                const dirty = state.dirtyAnswers();
                save.mutate(dirty, { onSuccess: () => { state.markSaved(dirty.map((d) => d.questionId)); toast.success('Answers saved'); }, onError: (e) => toast.error(errorMessage(e)) });
              }}>
              Save all
            </Button>
          </div>
        )}
      </div>
      <ul className="flex-1 space-y-2 overflow-y-auto p-4 scrollbar-thin">
        {questions.map((q) => (
          <QuestionCard
            key={q.id}
            q={q}
            draft={state.drafts[q.id] ?? toDraft(state.saved.get(q.id))}
            saved={state.saved.get(q.id)}
            onChange={(d) => state.setDraft(q.id, d)}
            onSave={() => saveOne(q.id)}
            saving={savingId === q.id}
            canEdit={canEdit}
            missing={missing.has(q.id)}
          />
        ))}
        {!questions.length && <li className="py-8 text-center text-sm text-muted-foreground">No open clarification questions.</li>}
      </ul>
      {footer}
    </div>
  );
}
