/**
 * How much detail the effects can afford on this device, adjusted as they run.
 *
 * The particle and creature loops report each frame. If, over a window of
 * frames, the median frame takes too long (the effects are running below
 * ~35 fps), detail steps down a level and stays down for the session: fewer
 * particles, lower-resolution canvases, a plainer and shorter dragon, no
 * camera move and no turn trail. Devices that look modest (few cores or
 * little memory) start a level down.
 */

export type Quality = 'high' | 'medium' | 'low';

const LEVELS: Quality[] = ['high', 'medium', 'low'];
const KEY = 'hk-mahjong:fx-quality';

/** Frames per judgement, and the median frame time (ms) that counts as too slow. */
export const WINDOW = 40;
export const TOO_SLOW = 28;

export interface Detail {
  /** Particle counts and the particle cap are multiplied by this. */
  particles: number;
  /** Highest device-pixel ratio for the effect canvases. */
  dpr: number;
  /** Dragon body segments are multiplied by this (it stays as long). */
  segments: number;
  /** Glows (shadow blur) and scales on the creatures. */
  finery: boolean;
  /** Creatures can pass behind the table (a second canvas). */
  backCanvas: boolean;
  /** The view closes in on the winner. */
  camera: boolean;
  /** The gold trail that follows each turn. */
  turnTrail: boolean;
}

const DETAIL: Record<Quality, Detail> = {
  high: { particles: 1, dpr: 2, segments: 1, finery: true, backCanvas: true, camera: true, turnTrail: true },
  medium: { particles: 0.6, dpr: 1.25, segments: 0.75, finery: true, backCanvas: true, camera: true, turnTrail: false },
  low: { particles: 0.35, dpr: 1, segments: 0.55, finery: false, backCanvas: false, camera: false, turnTrail: false },
};

/** Where to start: what this session settled on, or a guess from the hardware. */
function startingLevel(): Quality {
  if (typeof window === 'undefined') return 'high';
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved === 'high' || saved === 'medium' || saved === 'low') return saved;
  } catch {
    // Storage blocked: fall through.
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const modest = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  return modest ? 'medium' : 'high';
}

/** The median of a list of frame times. */
export function median(frames: readonly number[]): number {
  const s = [...frames].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export class QualityGovernor {
  private last = 0;
  private frames: number[] = [];
  private listeners = new Set<(q: Quality) => void>();

  constructor(public level: Quality = startingLevel()) {}

  get detail(): Detail {
    return DETAIL[this.level];
  }

  /**
   * An effects loop drew a frame at `now` (its rAF timestamp). Several loops
   * may report the same frame; that counts once.
   */
  tick(now: number): void {
    if (now === this.last) return;
    const dt = now - this.last;
    this.last = now;
    // A long gap means the loops had stopped: start a fresh window.
    if (dt > 250) {
      this.frames = [];
      return;
    }
    this.frames.push(dt);
    if (this.frames.length < WINDOW) return;
    const slow = median(this.frames) > TOO_SLOW;
    this.frames = [];
    if (slow) this.stepDown();
  }

  stepDown(): void {
    const i = LEVELS.indexOf(this.level);
    if (i >= LEVELS.length - 1) return;
    this.level = LEVELS[i + 1];
    try {
      sessionStorage.setItem(KEY, this.level);
    } catch {
      // Not remembered; it'll find out again.
    }
    this.listeners.forEach((f) => f(this.level));
  }

  onChange(f: (q: Quality) => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
}

/** The app-wide governor. */
export const quality = new QualityGovernor();
