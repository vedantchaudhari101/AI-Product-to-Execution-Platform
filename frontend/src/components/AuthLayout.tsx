import type { ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Logo } from './Logo';

const points = ['Turn a rough brief into a structured PRD', 'Requirements, epics and user stories in minutes', 'Review, edit and approve with your team'];

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-[oklch(0.22_0.06_275)] p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-32 -right-32 size-[28rem] rounded-full bg-primary/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 size-[24rem] rounded-full bg-violet-500/30 blur-3xl" />
        <Logo className="relative [&_span]:text-white" />
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight">From product idea to an execution-ready plan.</h2>
          <ul className="mt-8 grid gap-3 text-[15px] text-white/80">
            {points.map((p) => (
              <li key={p} className="flex items-center gap-3">
                <CheckCircle2 className="size-5 text-indigo-300" /> {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-16 text-xs text-white/50">AI Product-to-Execution Platform · Phase 1</p>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-[22rem] animate-fade-in">
          <Logo className="mb-8 lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 mb-7 text-sm text-muted-foreground">{subtitle}</p>
          {children}
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
