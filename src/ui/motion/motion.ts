/**
 * Motion helpers. Animations are decoration: they respect the user's
 * reduced-motion preference and the animation settings, and the game never
 * waits for them.
 *
 * The settings are mirrored onto <html> (data-motion, data-ridiculous,
 * data-short) so CSS and non-React code (flights, effects) can read them.
 */

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AnimationLevel } from '../../app/config';

export interface MotionSettings {
  level: AnimationLevel;
  ridiculous: boolean;
  short: boolean;
}

export const DEFAULT_MOTION: MotionSettings = { level: 'full', ridiculous: false, short: false };

/** The animation settings from the config. */
export const MotionContext = createContext<MotionSettings>(DEFAULT_MOTION);

const REDUCED = '(prefers-reduced-motion: reduce)';

function subscribeReduced(cb: () => void): () => void {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

const systemReduced = () => window.matchMedia(REDUCED).matches;

/** The settings as they apply right now: reduced motion turns everything off. */
function effective(s: MotionSettings, reduced: boolean): MotionSettings {
  const level = reduced ? 'off' : s.level;
  // The creatures need room to move: Ridiculous Mode plays only at Full.
  return { level, ridiculous: s.ridiculous && level === 'full', short: s.short };
}

/** The animation settings in effect (hook). */
export function useMotionSettings(): MotionSettings {
  const s = useContext(MotionContext);
  const reduced = useSyncExternalStore(subscribeReduced, systemReduced, () => false);
  return effective(s, reduced);
}

/** True when animations should play. */
export function useMotion(): boolean {
  return useMotionSettings().level !== 'off';
}

/** Write the settings onto <html> for CSS and non-React code. */
export function applyMotionSettings(s: MotionSettings): void {
  const d = document.documentElement.dataset;
  d.motion = s.level;
  if (s.ridiculous && s.level === 'full') d.ridiculous = 'on';
  else delete d.ridiculous;
  if (s.short) d.short = 'on';
  else delete d.short;
}

/** The settings in effect, for event handlers and code outside React. */
export function currentMotion(): MotionSettings {
  const d = document.documentElement.dataset;
  const level = (d.motion === 'off' || d.motion === 'subtle' ? d.motion : 'full') as AnimationLevel;
  return effective({ level, ridiculous: d.ridiculous === 'on', short: d.short === 'on' }, systemReduced());
}

/** Non-hook check: should anything move at all? */
export function motionAllowed(): boolean {
  return currentMotion().level !== 'off';
}

/** Animate a number towards `target` (instantly when motion is off). Starts from `initial`. */
export function useCountUp(target: number, duration = 700, initial = 0): number {
  const motion = useMotion();
  const [value, setValue] = useState(motion ? initial : target);
  const from = useRef(motion ? initial : target);
  useEffect(() => {
    if (!motion) {
      setValue(target);
      from.current = target;
      return;
    }
    const start = performance.now();
    const begin = from.current;
    if (begin === target) return;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const v = begin + (target - begin) * eased;
      setValue(v);
      from.current = v;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, motion]);
  return value;
}
