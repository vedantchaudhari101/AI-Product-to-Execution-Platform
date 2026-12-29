import type { Project } from '@/api/types';
import { cn } from '@/lib/utils';
import { isStuck, PLAN_STAGES, stageOf } from '@/lib/projectStage';

/** Four connected points showing how far a plan has travelled: brief, drafting, review, approved. */
export function PlanTrack({ project, inverted = false, labels = false, compact = false, className }: { project: Project; inverted?: boolean; labels?: boolean; compact?: boolean; className?: string }) {
  const stage = stageOf(project);
  const at = PLAN_STAGES.findIndex((s) => s.key === stage);
  const stuck = isStuck(project);
  const approved = stage === 'approved';
  const on = approved ? 'bg-success' : inverted ? 'bg-pink' : 'bg-primary';
  const off = inverted ? 'bg-white/15' : 'bg-border';
  return (
    <div className={cn('w-full', className)}>
      <div className="flex items-center" role="img" aria-label={`Plan stage: ${PLAN_STAGES[at].label}${stuck ? ', failed' : ''}`}>
        {PLAN_STAGES.map((s, i) => (
          <div key={s.key} className={cn('flex items-center', i > 0 && 'flex-1')}>
            {i > 0 && <span className={cn('flex-1 transition-colors duration-500', compact ? 'h-0.5' : 'h-[3px]', i <= at ? on : off)} />}
            <span
              className={cn(
                'relative shrink-0 rounded-full transition-colors duration-500',
                compact ? 'size-1.5' : 'size-2.5',
                i <= at ? on : off,
                i === at && !approved && (compact ? 'size-2 ring-2' : 'size-3.5 ring-4'),
                i === at && !approved && (stuck ? 'bg-destructive ring-destructive/20' : inverted ? 'ring-white/15' : 'ring-primary/15'),
              )}
            />
          </div>
        ))}
      </div>
      {labels && (
        <div className={cn('mt-2.5 flex justify-between text-xs font-medium', inverted ? 'text-white/50' : 'text-muted-foreground')}>
          {PLAN_STAGES.map((s, i) => <span key={s.key} className={cn(i === at && (inverted ? 'font-semibold text-white' : 'font-semibold text-foreground'))}>{i === at && stuck ? 'Draft failed' : s.label}</span>)}
        </div>
      )}
    </div>
  );
}
