import type { ReactNode } from 'react';
import { Bot, ChevronDown, FileText, MessageSquareReply, UserRound } from 'lucide-react';
import type { Level, Source } from '@/api/types';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const SOURCE_META: Record<Source, { label: string; icon: typeof Bot; variant: 'info' | 'violet' | 'success' | 'secondary'; help: string }> = {
  user_brief: { label: 'From brief', icon: UserRound, variant: 'info', help: 'Stated in your brief or project details' },
  uploaded_document: { label: 'From document', icon: FileText, variant: 'success', help: 'Found in an uploaded requirements document' },
  clarification_answer: { label: 'From your answer', icon: MessageSquareReply, variant: 'secondary', help: 'Based on your answer to a clarification question' },
  ai_assumption: { label: 'AI assumption', icon: Bot, variant: 'violet', help: 'Inferred by the AI. Confirm or correct it.' },
};

/** Shows where a piece of information came from: brief, document, answer or AI assumption. */
export function SourceBadge({ source, sourceRef, compact = false }: { source: Source; sourceRef?: string; compact?: boolean }) {
  const m = SOURCE_META[source] ?? SOURCE_META.ai_assumption;
  const detail = sourceRef && sourceRef !== 'Refinement request' ? sourceRef : '';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">
          <Badge variant={m.variant} className="cursor-default">
            <m.icon />
            {compact ? null : m.label}
            {detail && !compact && <span className="max-w-32 truncate font-normal opacity-80">· {detail}</span>}
          </Badge>
        </span>
      </TooltipTrigger>
      <TooltipContent>{m.help}{detail ? `: ${detail}` : ''}</TooltipContent>
    </Tooltip>
  );
}

export function SourceLegend() {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Sources:</span>
      {(Object.keys(SOURCE_META) as Source[]).map((s) => <SourceBadge key={s} source={s} />)}
    </div>
  );
}

const LEVEL_VARIANT: Record<Level, 'danger' | 'warning' | 'secondary'> = { high: 'danger', medium: 'warning', low: 'secondary' };
export function LevelBadge({ value, label }: { value: Level; label?: string }) {
  return <Badge variant={LEVEL_VARIANT[value]} className="capitalize">{label ? `${label}: ` : ''}{value}</Badge>;
}

export function IdTag({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground', className)}>{children}</span>;
}

/** Numbered, anchored, collapsible document section. */
export function DocSection({
  id, index, title, icon: Icon, count, collapsed, onToggle, highlighted, children, actions,
}: {
  id: string;
  index: number;
  title: string;
  icon: typeof Bot;
  count?: number | null;
  collapsed: boolean;
  onToggle: () => void;
  highlighted?: boolean;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section id={id} data-prd-section={id} className={cn('group/section border-t py-8 first:border-t-0 first:pt-2', highlighted && 'relative')}>
      {highlighted && <div className="absolute top-8 -left-4 h-8 w-1 rounded-full bg-amber-400" title="Changed in the pending AI proposal" />}
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-controls={`${id}-body`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary ring-1 ring-primary/15">
            <Icon className="size-4" />
          </span>
          <h2 className="min-w-0 text-lg font-semibold tracking-tight">
            <span className="mr-2 text-sm font-medium text-muted-foreground tabular-nums">{index}.</span>
            {title}
          </h2>
          {count !== null && count !== undefined && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">{count}</span>}
          <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground opacity-0 transition-all group-hover/section:opacity-100', collapsed && '-rotate-90 opacity-100')} />
        </button>
        {actions}
      </div>
      {!collapsed && (
        <div id={`${id}-body`} className="animate-fade-in">
          {children}
        </div>
      )}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">{children}</p>;
}
