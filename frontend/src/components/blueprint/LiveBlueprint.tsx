import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { PULSE_EVENT, useAmbientStore } from '@/stores/ambient';
import { BlueprintEngine, type BlueprintTone } from './engine';

/**
 * The animated workflow graph behind the app. Decorative only: hidden from assistive tech, ignores
 * the pointer, stops while the tab is hidden, and becomes a still drawing when motion is off.
 */
export function LiveBlueprint({ tone = 'light', className, seed }: { tone?: BlueprintTone; className?: string; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const animate = useAmbientStore((s) => s.motion) && !reduced;

  useEffect(() => {
    const canvas = ref.current;
    const box = canvas?.parentElement;
    if (!canvas || !box) return;
    const engine = new BlueprintEngine(canvas, { tone, animate, seed });
    engine.energy = useAmbientStore.getState().energy;
    const unsubscribe = useAmbientStore.subscribe((s) => { engine.energy = s.energy; });

    let size = '';
    const measure = () => {
      const { width, height } = box.getBoundingClientRect();
      // Height is rounded up, so a mobile toolbar hiding on scroll doesn't redraw the whole graph.
      const w = Math.round(width);
      const h = Math.ceil(height / 120) * 120;
      if (size === `${w}:${h}`) return;
      size = `${w}:${h}`;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      engine.resize(w, h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    // Still drawings have no loop, so repaint when the page content (and its quiet zones) moves.
    const still = animate ? null : new ResizeObserver(() => engine.refresh());
    still?.observe(document.body);
    const onScroll = () => engine.setScroll(window.scrollY);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    const onVisibility = () => (document.hidden ? engine.stop() : engine.start());
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = canvas.getBoundingClientRect();
      engine.setPointer(e.clientX - r.left, e.clientY - r.top, true);
    };
    const onLeave = () => engine.setPointer(-9999, -9999, false);
    const onPulse = (e: Event) => {
      const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail;
      const r = canvas.getBoundingClientRect();
      engine.pulse(x - r.left, y - r.top);
    };
    if (animate) {
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('pointermove', onMove, { passive: true });
      document.documentElement.addEventListener('pointerleave', onLeave);
      window.addEventListener(PULSE_EVENT, onPulse);
      onVisibility();
    }
    return () => {
      engine.stop();
      unsubscribe();
      ro.disconnect();
      still?.disconnect();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener(PULSE_EVENT, onPulse);
    };
  }, [tone, animate, seed]);

  return (
    <div aria-hidden data-live-blueprint={animate ? 'running' : 'still'} className={cn('pointer-events-none inset-0 overflow-hidden', className)}>
      <canvas ref={ref} className="block" />
    </div>
  );
}
