import { Bot, Eye, GitCompare, History, Pencil, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { usePrdVersions } from '@/api/hooks';
import type { PrdVersionSummary } from '@/api/types';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SECTION_LABELS } from './meta';

const SOURCE: Record<PrdVersionSummary['source'], { label: string; icon: typeof Bot; tone: string }> = {
  generated: { label: 'AI generated', icon: Bot, tone: 'bg-primary-soft text-primary' },
  refined: { label: 'AI refinement', icon: Sparkles, tone: 'bg-primary/10 text-primary' },
  restored: { label: 'Restored', icon: Undo2, tone: 'bg-pink text-primary-strong' },
  edited: { label: 'Manual edit', icon: Pencil, tone: 'bg-amber-100 text-amber-700' },
};

export function HistoryPanel({
  projectId, currentVersion, approvedVersion, canRestore, onView, onCompare, onRestore,
}: {
  projectId: string;
  currentVersion: number;
  approvedVersion: number | null;
  canRestore: boolean;
  onView: (v: number) => void;
  onCompare: (from: number, to: number) => void;
  onRestore: (v: number) => void;
}) {
  const versions = usePrdVersions(projectId);
  if (versions.isLoading) return <div className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>;
  const list = versions.data ?? [];
  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] text-muted-foreground">Every accepted change is a version. Restoring creates a new version; nothing is overwritten.</p>
      </div>
      <ol className="relative space-y-3 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-border">
        {list.map((v) => {
          const meta = SOURCE[v.source];
          const current = v.version === currentVersion;
          return (
            <li key={v.version} className="relative flex gap-3" data-testid={`version-${v.version}`}>
              <span className={cn('relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card', meta.tone)}><meta.icon className="size-4" /></span>
              <div className={cn('min-w-0 flex-1 rounded-xl border bg-card p-3', current && 'border-primary/40 ring-1 ring-primary/20')}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold">v{v.version}</span>
                  <span className="text-xs text-muted-foreground">{meta.label}</span>
                  {current && <Badge>Current</Badge>}
                  {approvedVersion === v.version && <Badge variant="success">Approved</Badge>}
                </div>
                <p className="mt-1 line-clamp-3 text-[13px]">{v.changeSummary}</p>
                {v.changedSections.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {v.changedSections.slice(0, 5).map((s) => <span key={s} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{SECTION_LABELS[s] ?? s}</span>)}
                    {v.changedSections.length > 5 && <span className="text-[10px] text-muted-foreground">+{v.changedSections.length - 5}</span>}
                  </div>
                )}
                {v.sources.length > 0 && <p className="mt-1 text-[11px] text-muted-foreground">From: {v.sources.map((s) => s.name).join(', ')}</p>}
                <div className="mt-1 text-[11px] text-muted-foreground" title={formatDate(v.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}>
                  {v.createdBy?.name ?? 'Someone'} · {timeAgo(v.createdAt)}
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onView(v.version)}><Eye /> View</Button>
                  {!current && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onCompare(v.version, currentVersion)}><GitCompare /> Compare with current</Button>}
                  {current && v.version > 1 && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onCompare(v.version - 1, v.version)}><GitCompare /> What changed</Button>}
                  {!current && canRestore && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onRestore(v.version)}><RotateCcw /> Restore</Button>}
                </div>
              </div>
            </li>
          );
        })}
        {!list.length && <li className="flex flex-col items-center py-10 text-center text-sm text-muted-foreground"><History className="mb-2 size-5" />No versions yet.</li>}
      </ol>
    </div>
  );
}
