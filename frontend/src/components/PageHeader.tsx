import type { ReactNode } from 'react';

/** Page title set straight on the live background, which fades out behind the words (`data-quiet`). */
export function PageHeader({ title, description, actions, eyebrow, mark }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  /** Leading visual, such as a project's glyph. */
  mark?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-5 pt-2 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-start gap-4" data-quiet>
        {mark}
        <div className="min-w-0">
          {eyebrow && <div className="mb-1.5 text-sm font-medium text-primary">{eyebrow}</div>}
          <h1 className="text-[32px] leading-[1.1] font-extrabold tracking-[-0.03em] text-ink [overflow-wrap:anywhere] sm:text-[40px]">{title}</h1>
          {description && <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
