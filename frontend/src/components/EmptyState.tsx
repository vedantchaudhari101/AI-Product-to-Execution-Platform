import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function EmptyState({ icon: Icon, title, description, action, className }: { icon: LucideIcon; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-border-strong bg-canvas px-6 py-14 text-center', className)}>
      <div className="relative mb-5">
        <div className="absolute inset-0 -z-0 translate-y-1 rounded-2xl bg-pink-strong" aria-hidden />
        <div className="relative flex size-14 items-center justify-center rounded-2xl bg-pink text-primary animate-float">
          <Icon className="size-7" strokeWidth={2.2} />
        </div>
      </div>
      <h3 className="text-lg font-extrabold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
