import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** An unwired spot in the plan: the missing item sits between two loose connectors. */
export function EmptyState({ icon: Icon, title, description, action, className }: { icon: LucideIcon; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-3xl border border-border bg-card px-6 py-14 text-center shadow-soft', className)}>
      <div className="mb-5 flex items-center" aria-hidden>
        <svg width="72" height="12" className="overflow-visible"><circle cx="4" cy="6" r="4" className="fill-border-strong" /><path d="M10 6H70" strokeDasharray="6 8" strokeWidth="2.5" strokeLinecap="round" className="ambient animate-flow stroke-border-strong" /></svg>
        <div className="flex size-14 items-center justify-center rounded-2xl border-2 border-dashed border-primary/45 bg-pink text-primary"><Icon className="size-6" strokeWidth={2} /></div>
        <svg width="72" height="12" className="overflow-visible"><path d="M4 6H62" strokeDasharray="6 8" strokeWidth="2.5" strokeLinecap="round" className="ambient animate-flow stroke-border-strong" /><circle cx="68" cy="6" r="4" className="fill-border-strong" /></svg>
      </div>
      <h3 className="text-xl font-extrabold">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
