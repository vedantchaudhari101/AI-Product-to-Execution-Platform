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
  return <span className={cn('inline-flex shrink-0 items-center rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground transition-colors', className)}>{children}</span>;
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
    <section id={id} data-prd-section={id} className="group/section relative py-8 first:pt-2 sm:pl-16">
      {/* The spine: every section is a stop on one line running down the document. */}
      <span aria-hidden className="absolute top-0 bottom-0 left-[19px] hidden w-0.5 bg-border group-first/section:top-6 group-last/section:bottom-auto group-last/section:h-12 sm:block" />
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-controls={`${id}-body`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <span
            title={highlighted ? 'Changed in the pending AI proposal' : undefined}
            className={cn(
              'relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-primary/25 bg-card text-primary ring-4 ring-card transition-colors duration-300 group-hover/section:border-primary group-hover/section:bg-primary group-hover/section:text-white sm:-ml-16',
              highlighted && 'border-warning bg-amber-50 text-amber-800',
            )}
          >
            <Icon className="size-[18px]" strokeWidth={2} />
          </span>
          <h2 className="min-w-0 text-2xl leading-tight font-extrabold tracking-[-0.025em] text-ink sm:ml-3">
            <span className="sr-only">{index}. </span>
            {title}
          </h2>
          {count !== null && count !== undefined && <span className="text-[15px] font-medium text-muted-foreground tabular-nums">{count}</span>}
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
  return <p className="rounded-xl border border-dashed border-border-strong bg-canvas px-4 py-3 text-sm text-muted-foreground">{children}</p>;
}
