import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { usePrdCompare, usePrdVersion, usePrdVersions, useUpdatePrd } from '@/api/hooks';
import type { PrdContent } from '@/api/types';
import { ApiError, errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DiffView } from './DiffView';
import { PrdDocumentView } from './PrdDocumentView';

export function VersionViewDialog({
  projectId, version, currentVersion, canRestore, onClose, onRestore,
}: { projectId: string; version: number | null; currentVersion: number; canRestore: boolean; onClose: () => void; onRestore: (v: number) => void }) {
  const v = usePrdVersion(projectId, version);
  return (
    <Dialog open={version !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[92vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>Version {version}{version === currentVersion ? ' (current)' : ''}</DialogTitle>
          <DialogDescription>{v.data?.changeSummary ?? 'Loading…'}</DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto px-8 py-4 scrollbar-thin">
          {v.data ? <PrdDocumentView content={v.data.content} /> : <div className="space-y-3"><Skeleton className="h-8 w-1/2" /><Skeleton className="h-60" /></div>}
        </div>
        {canRestore && version !== null && version !== currentVersion && (
          <div className="flex items-center justify-between border-t px-6 py-3">
            <span className="text-[13px] text-muted-foreground">Restoring saves this content as version {currentVersion + 1}.</span>
            <Button onClick={() => onRestore(version)}><RotateCcw /> Restore this version</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function CompareDialog({
  projectId, initial, onClose,
}: { projectId: string; initial: { from: number; to: number } | null; onClose: () => void }) {
  const versions = usePrdVersions(projectId);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  useEffect(() => {
    if (initial) {
      setFrom(initial.from);
      setTo(initial.to);
    }
  }, [initial]);
  const cmp = usePrdCompare(projectId, from, to);
  const options = versions.data ?? [];
  const picker = (value: number | null, set: (v: number) => void, label: string) => (
    <Select value={value ? String(value) : undefined} onValueChange={(v) => set(Number(v))}>
      <SelectTrigger className="h-9 w-44" aria-label={label}><SelectValue placeholder={label} /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.version} value={String(o.version)}>Version {o.version}</SelectItem>)}</SelectContent>
    </Select>
  );
  return (
    <Dialog open={!!initial} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[92vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>Compare versions</DialogTitle>
          <DialogDescription>See what changed between two saved versions, section by section.</DialogDescription>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            {picker(from, setFrom, 'From version')} <span className="text-muted-foreground">→</span> {picker(to, setTo, 'To version')}
          </div>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto px-6 py-5 scrollbar-thin">
          {from === to ? <p className="text-sm text-muted-foreground">Pick two different versions.</p> : cmp.data ? <DiffView diff={cmp.data.diff} /> : <Skeleton className="h-60" />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Optional advanced editing: the structured PRD as JSON. The backend validates it with the same
 * schema as AI output and saves it as a new version.
 */
export function AdvancedEditDialog({
  projectId, open, content, baseVersion, onClose,
}: { projectId: string; open: boolean; content: PrdContent; baseVersion: number; onClose: () => void }) {
  const save = useUpdatePrd(projectId);
  const [text, setText] = useState('');
  const [summary, setSummary] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  useEffect(() => {
    if (open) {
      setText(JSON.stringify(content, null, 2));
      setErrors([]);
      setSummary('');
    }
  }, [open, content]);

  const submit = () => {
    let parsed: PrdContent;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setErrors([`Invalid JSON: ${(e as Error).message}`]);
      return;
    }
    save.mutate(
      { content: parsed, baseVersion, changeSummary: summary.trim() || undefined },
      {
        onSuccess: (prd) => { toast.success(`Saved as version ${prd.currentVersion}`); onClose(); },
        onError: (e) => setErrors(e instanceof ApiError && e.details?.length ? e.details.slice(0, 8).map((d) => `${d.path.replace(/^content\./, '')}: ${d.message}`) : [errorMessage(e)]),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Advanced edit</DialogTitle>
          <DialogDescription>Edit the structured PRD directly. For most changes, describe them to the AI assistant instead: it keeps IDs and cross-references consistent.</DialogDescription>
        </DialogHeader>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} className="h-[55vh] font-mono text-xs leading-5" spellCheck={false} aria-label="PRD JSON" />
        {errors.length > 0 && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-900">
            <div className="mb-1 flex items-center gap-1.5 font-medium"><AlertTriangle className="size-4" /> Not saved. Fix these first:</div>
            <ul className="list-disc pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}
        <Input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="What changed? (optional)" maxLength={500} aria-label="Change summary" />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={save.isPending}>Validate and save as v{baseVersion + 1}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
