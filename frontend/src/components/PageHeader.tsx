import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Page title block. `hero` turns it into a branded band (used on the dashboard) so the top of the
 * page reads as a header rather than blending into the content below.
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  icon: Icon,
  hero = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  icon?: LucideIcon;
  hero?: boolean;
}) {
  return (
    <div
      className={cn(
        'relative mb-7',
        hero ? 'hero-wash overflow-hidden rounded-3xl border border-primary/10 px-6 py-7 sm:px-8 sm:py-9' : 'border-b border-border pb-6',
      )}
    >
      {hero && (
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-7 right-[26%] size-16 rotate-12 rounded-2xl bg-primary/15 animate-float" />
          <div className="absolute top-5 right-[5%] size-8 rounded-full bg-pink-strong/70 animate-float [animation-delay:-1.5s]" />
          <div className="absolute top-9 right-[40%] size-3 rounded-full bg-primary/40 animate-bob" />
          <div className="dot-grid absolute inset-y-0 right-0 w-1/2 [mask-image:linear-gradient(to_left,black,transparent)]" />
        </div>
      )}
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          {Icon && (
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-white shadow-[0_4px_0_0_var(--primary-strong)] animate-pop-in">
              <Icon className="size-6" strokeWidth={2.2} />
            </div>
          )}
          <div className="min-w-0">
            {eyebrow && <div className="mb-1 text-[13px] font-semibold text-primary">{eyebrow}</div>}
            <h1 className={cn('truncate font-extrabold tracking-tight text-ink', hero ? 'text-[30px] sm:text-[34px]' : 'text-[28px]')}>{title}</h1>
            {description && <p className="mt-1 text-[15px] text-muted-foreground">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}
