import type { ReactNode } from 'react';
import { LiveBlueprint } from './blueprint/LiveBlueprint';
import { MotionToggle } from './blueprint/MotionToggle';
import { Logo } from './Logo';

/** Sign-in and sign-up: the product's idea running at full strength beside a quiet form. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1.2fr_1fr]">
      <div className="p-3 max-lg:hidden">
        <div className="relative isolate flex h-full flex-col overflow-hidden rounded-[32px] bg-ink p-10 text-white xl:p-14">
          <LiveBlueprint tone="dark" seed={5} className="absolute -z-10" />
          <div className="flex items-center justify-between">
            <Logo inverted />
            <MotionToggle className="text-white/60 hover:bg-white/10 hover:text-white" />
          </div>
          <div className="mt-auto w-fit max-w-[560px]" data-quiet>
            <h2 className="text-5xl leading-[1.02] font-extrabold tracking-[-0.04em] xl:text-[64px]">Rough idea in. Buildable plan out.</h2>
            <p className="mt-5 max-w-[46ch] text-[17px] leading-relaxed text-white/70">
              Describe a product or upload a spec. Blueprint drafts the PRD with personas, journeys, requirements and user stories, and your team reviews every assumption before anyone builds.
            </p>
          </div>
        </div>
      </div>
      <div className="relative isolate flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-[25rem] animate-rise">
          <Logo className="mb-10 lg:hidden" />
          <h1 className="text-[38px] leading-[1.05] font-extrabold tracking-[-0.035em] text-ink">{title}</h1>
          <p className="mt-2 mb-8 text-[15px] text-muted-foreground">{subtitle}</p>
          {children}
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
