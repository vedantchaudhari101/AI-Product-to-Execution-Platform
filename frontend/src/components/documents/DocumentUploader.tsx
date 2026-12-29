import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, FileText, Loader2, RefreshCw, ScanLine, Trash2, UploadCloud, X } from 'lucide-react';
import { useDeleteDocument, useDocuments, useUploadDocument } from '@/api/hooks';
import type { ProjectDocument } from '@/api/types';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.doc'];
export const MAX_FILE_MB = 10;
const ACCEPT_ATTR = '.pdf,.docx,.doc,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const extOf = (name: string) => (name.match(/\.[^.]+$/)?.[0] ?? '').toLowerCase();

/** Client-side checks for instant feedback. The server re-validates type, content and size. */
export function validateFile(file: File): string | null {
  const ext = extOf(file.name);
  if (!ACCEPTED_EXTENSIONS.includes(ext)) return `${ext || 'This file type'} is not supported. Use PDF, DOCX or DOC.`;
  if (file.size === 0) return 'The file is empty.';
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `The file is ${formatBytes(file.size)}. The limit is ${MAX_FILE_MB} MB.`;
  return null;
}

type Pending = { key: string; file: File; progress: number; error: string | null; controller: AbortController; replaces?: string };

const FORMAT_TONE: Record<string, string> = { pdf: 'bg-red-50 text-red-700', docx: 'bg-primary-soft text-primary', doc: 'bg-indigo-50 text-indigo-700' };

function FormatIcon({ format }: { format: string }) {
  return (
    <div className={cn('flex size-10 shrink-0 flex-col items-center justify-center rounded-lg text-[10px] font-bold uppercase', FORMAT_TONE[format] ?? 'bg-muted text-muted-foreground')}>
      <FileText className="mb-0.5 size-4" />
      {format}
    </div>
  );
}

function StatusLine({ doc }: { doc: ProjectDocument }) {
  if (doc.extractionStatus === 'ready') {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-700">
        <CheckCircle2 className="size-3.5" /> Text extracted · {doc.textLength.toLocaleString()} characters{doc.pageCount ? ` · ${doc.pageCount} page${doc.pageCount === 1 ? '' : 's'}` : ''}
      </span>
    );
  }
  const Icon = doc.extractionStatus === 'needs_ocr' ? ScanLine : AlertTriangle;
  return (
    <span className="inline-flex items-start gap-1 text-amber-700">
      <Icon className="mt-0.5 size-3.5 shrink-0" /> {doc.extractionMessage}
    </span>
  );
}

/**
 * Drag-and-drop upload for requirement documents: multiple files, per-file progress, remove and
 * replace, and clear validation and extraction messages.
 */
export function DocumentUploader({ projectId, readOnly = false }: { projectId: string; readOnly?: boolean }) {
  const docs = useDocuments(projectId);
  const upload = useUploadDocument(projectId);
  const remove = useDeleteDocument(projectId);
  const [pending, setPending] = useState<Pending[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | undefined>(undefined);

  const patch = (key: string, p: Partial<Pending>) => setPending((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const start = useCallback(
    async (files: File[], replaces?: string) => {
      for (const file of files) {
        const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
        const error = validateFile(file);
        const item: Pending = { key, file, progress: 0, error, controller: new AbortController(), replaces };
        setPending((list) => [...list, item]);
        if (error) continue;
        try {
          await upload.mutateAsync({ file, signal: item.controller.signal, onProgress: (f) => patch(key, { progress: f }) });
          if (replaces) await remove.mutateAsync(replaces).catch(() => undefined);
          setPending((list) => list.filter((x) => x.key !== key));
          toast.success(`${file.name} uploaded`);
        } catch (e) {
          patch(key, { error: errorMessage(e), progress: 0 });
        }
      }
    },
    [upload, remove],
  );

  const onFiles = (list: FileList | null) => {
    if (!list?.length) return;
    void start(Array.from(list), replaceTarget.current);
    replaceTarget.current = undefined;
    if (inputRef.current) inputRef.current.value = '';
  };

  const existing = docs.data ?? [];

  return (
    <div className="space-y-3">
      {!readOnly && (
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload requirement documents"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onFiles(e.dataTransfer.files);
          }}
          className={cn(
            'group flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30',
            dragging ? 'scale-[1.01] border-primary bg-primary/5' : 'border-border bg-muted/20 hover:border-primary/40 hover:bg-primary/[0.03]',
          )}
        >
          <div className={cn('mb-3 flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary transition-transform', dragging && 'scale-110')}>
            <UploadCloud className="size-5" />
          </div>
          <div className="text-sm font-medium">
            {dragging ? 'Drop to upload' : <>Drag and drop files here, or <span className="text-primary underline-offset-4 group-hover:underline">browse</span></>}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">PDF, DOCX or DOC · up to {MAX_FILE_MB} MB each · multiple files allowed</div>
          <input ref={inputRef} type="file" accept={ACCEPT_ATTR} multiple className="hidden" onChange={(e) => onFiles(e.target.files)} data-testid="document-input" />
        </div>
      )}

      {(existing.length > 0 || pending.length > 0) && (
        <ul className="space-y-2">
          {existing.map((d) => (
            <li key={d.id} className="flex items-start gap-3 rounded-xl border bg-card p-3 shadow-soft animate-fade-in">
              <FormatIcon format={d.format} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium">{d.name}</span>
                  <Badge variant="secondary">{d.formatLabel}</Badge>
                  <span className="text-xs text-muted-foreground">{formatBytes(d.size)}</span>
                  {!d.usableForGeneration && <Badge variant="warning">Not used for generation</Badge>}
                </div>
                <div className="mt-1 text-xs"><StatusLine doc={d} /></div>
              </div>
              {!readOnly && (
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Replace ${d.name}`}
                    title="Replace"
                    onClick={() => {
                      replaceTarget.current = d.id;
                      inputRef.current?.click();
                    }}
                  >
                    <RefreshCw />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${d.name}`}
                    title="Remove"
                    onClick={() => remove.mutate(d.id, { onSuccess: () => toast.success(`${d.name} removed`), onError: (e) => toast.error(errorMessage(e)) })}
                  >
                    <Trash2 />
                  </Button>
                </div>
              )}
            </li>
          ))}
          {pending.map((p) => (
            <li key={p.key} className={cn('flex items-start gap-3 rounded-xl border p-3 animate-fade-in', p.error ? 'border-red-200 bg-red-50/60' : 'bg-card')}>
              <FormatIcon format={extOf(p.file.name).slice(1)} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium">{p.file.name}</span>
                  <span className="text-xs text-muted-foreground">{formatBytes(p.file.size)}</span>
                  {p.replaces && <Badge variant="outline">Replacing</Badge>}
                </div>
                {p.error ? (
                  <div role="alert" className="mt-1 flex items-start gap-1 text-xs text-red-700"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {p.error}</div>
                ) : (
                  <div className="mt-2">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(p.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${p.file.name}`}>
                      <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${Math.max(4, p.progress * 100)}%` }} />
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <Loader2 className="size-3 animate-spin" /> {p.progress < 1 ? `Uploading ${Math.round(p.progress * 100)}%` : 'Extracting text…'}
                    </div>
                  </div>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={p.error ? `Dismiss ${p.file.name}` : `Cancel ${p.file.name}`}
                onClick={() => {
                  p.controller.abort();
                  setPending((list) => list.filter((x) => x.key !== p.key));
                }}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
