import { Pause, Waves } from 'lucide-react';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useAmbientStore } from '@/stores/ambient';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Lets anyone stop the moving background. Hidden when the system already asks for reduced motion. */
export function MotionToggle({ className }: { className?: string }) {
  const motion = useAmbientStore((s) => s.motion);
  const setMotion = useAmbientStore((s) => s.setMotion);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  if (reduced) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" className={className} aria-pressed={motion} aria-label="Background motion" onClick={() => setMotion(!motion)}>
          {motion ? <Waves /> : <Pause />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{motion ? 'Pause background motion' : 'Resume background motion'}</TooltipContent>
    </Tooltip>
  );
}
