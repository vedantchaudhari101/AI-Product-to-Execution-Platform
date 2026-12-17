import type { ReactNode } from 'react';
import { FileText, ListChecks, Route, Sparkles } from 'lucide-react';
import { Logo } from './Logo';

const points = [
  { icon: Sparkles, text: 'Turn a rough brief into a structured PRD' },
  { icon: Route, text: 'Personas, user journeys and workflows included' },
  { icon: ListChecks, text: 'Requirements, epics and user stories in minutes' },
  { icon: FileText, text: 'Review, refine and approve with your team' },
];

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-sidebar p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-32 -right-32 size-[28rem] rounded-full bg-primary/50 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 size-[24rem] rounded-full bg-[#c026d3]/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute top-[22%] right-[14%] size-20 rotate-12 rounded-3xl bg-primary shadow-[0_6px_0_0_var(--primary-strong)] animate-float" />
        <div aria-hidden className="pointer-events-none absolute top-[38%] right-[30%] size-10 rounded-full bg-pink shadow-[0_4px_0_0_var(--pink-strong)] animate-float [animation-delay:-2s]" />
        <div aria-hidden className="pointer-events-none absolute top-[14%] right-[40%] size-6 -rotate-12 rounded-lg bg-white/80 animate-float [animation-delay:-1s]" />
        <Logo inverted className="relative" />
        <div className="relative mt-auto max-w-md">
          <h2 className="text-4xl leading-tight font-extrabold tracking-tight">From product idea to an execution-ready plan.</h2>
          <ul className="mt-8 grid gap-3 text-[15px] text-white/80">
            {points.map((p, i) => (
              <li key={p.text} className="flex animate-pop-in items-center gap-3" style={{ animationDelay: `${120 + i * 80}ms` }}>
                <span className="flex size-8 items-center justify-center rounded-xl bg-white/10 text-pink"><p.icon className="size-4" /></span> {p.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-16 text-xs text-white/40">AI Product-to-Execution Platform · Phase 1</p>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-[24rem] animate-fade-in">
          <Logo className="mb-8 lg:hidden" />
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{title}</h1>
          <p className="mt-1.5 mb-7 text-[15px] text-muted-foreground">{subtitle}</p>
          {children}
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
