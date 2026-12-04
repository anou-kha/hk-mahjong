/**
 * Motion helpers. Animations are decoration: they respect the user's
 * reduced-motion preference and the "Animations" setting, and the game never
 * waits for them.
 */

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** The "Animations" setting. */
export const MotionContext = createContext(true);

const REDUCED = '(prefers-reduced-motion: reduce)';

function subscribeReduced(cb: () => void): () => void {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** True when animations should play. */
export function useMotion(): boolean {
  const enabled = useContext(MotionContext);
  const reduced = useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => false);
  return enabled && !reduced;
}

/** Non-hook check for event handlers and effects outside React state. */
export function motionAllowed(): boolean {
  return document.documentElement.dataset.motion !== 'off' && !window.matchMedia(REDUCED).matches;
}

/** Animate a number towards `target` (instantly when motion is off). */
export function useCountUp(target: number, duration = 700): number {
  const motion = useMotion();
  const [value, setValue] = useState(motion ? 0 : target);
  const from = useRef(motion ? 0 : target);
  useEffect(() => {
    if (!motion) {
      setValue(target);
      return;
    }
    const start = performance.now();
    const begin = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const v = begin + (target - begin) * eased;
      setValue(v);
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, motion]);
  return value;
}
