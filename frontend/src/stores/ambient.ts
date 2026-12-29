import { create } from 'zustand';

const KEY = 'blueprint.motion';

interface AmbientState {
  /** The user's own switch for background motion, on top of the system reduced-motion setting. */
  motion: boolean;
  /** How busy the background is. 1 is ambient, higher while the AI is working. */
  energy: number;
  setMotion: (on: boolean) => void;
  setEnergy: (n: number) => void;
}

const stored = () => {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
};
const apply = (on: boolean) => document.documentElement.toggleAttribute('data-still', !on);

export const useAmbientStore = create<AmbientState>((set) => ({
  motion: stored(),
  energy: 1,
  setMotion: (motion) => {
    try { localStorage.setItem(KEY, motion ? 'on' : 'off'); } catch { /* storage blocked: applies to this visit only */ }
    apply(motion);
    set({ motion });
  },
  setEnergy: (energy) => set({ energy }),
}));
apply(stored());

export const PULSE_EVENT = 'blueprint:pulse';
/** Sends a ripple through the background from an element (or the middle of the screen). */
export function pulseBlueprint(from?: Element | null) {
  const r = from?.getBoundingClientRect();
  const detail = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  window.dispatchEvent(new CustomEvent(PULSE_EVENT, { detail }));
}
