/**
 * Geometry for the background landscape, generated once from fixed seeds so
 * the scene is the same on every visit. Everything is drawn in a 1600x900
 * box; the component scales it to cover the window.
 */

export const W = 1600;
export const H = 900;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Peak {
  x: number;
  h: number;
  w: number;
}

interface RidgeOptions {
  seed: number;
  /** Baseline (y) of the ridge, before peaks rise from it. */
  base: number;
  peaks: number;
  height: [number, number];
  width: [number, number];
  /** Keep peaks out of this horizontal band (e.g. behind the table). */
  avoid?: [number, number, number];
  /** Extra height towards the left/right edges, to frame the scene. */
  edgeLift?: number;
  roughness?: number;
}

/**
 * A ridgeline of karst peaks, as in southern Chinese landscape painting:
 * steep sides, rounded tops. Each peak's profile is 1 / (1 + d^4), and the
 * ridge takes the highest peak at every x rather than summing them, so the
 * peaks stay distinct.
 */
export function ridge(o: RidgeOptions): { path: string; peaks: Peak[]; yAt: (x: number) => number } {
  const r = rng(o.seed);
  const peaks: Peak[] = [];
  for (let i = 0; i < o.peaks; i++) {
    const x = ((i + 0.2 + r() * 0.6) / o.peaks) * W;
    let h = o.height[0] + r() * (o.height[1] - o.height[0]);
    if (o.avoid) {
      const [from, to, keep] = o.avoid;
      if (x > from && x < to) h *= keep;
    }
    peaks.push({ x, h, w: o.width[0] + r() * (o.width[1] - o.width[0]) });
  }
  const yAt = (x: number) => {
    let top = 0;
    for (const p of peaks) {
      const d = (x - p.x) / p.w;
      top = Math.max(top, p.h / (1 + d * d * d * d));
    }
    const edge = o.edgeLift ? o.edgeLift * Math.pow(Math.abs(x - W / 2) / (W / 2), 3) : 0;
    return o.base - top - edge;
  };
  const rough = o.roughness ?? 3;
  const pts: string[] = [];
  for (let x = -20; x <= W + 20; x += 8) {
    const y = yAt(x) + (r() - 0.5) * rough;
    pts.push(`${x},${y.toFixed(1)}`);
  }
  return { path: `M-20,${H} L${pts.join(' L')} L${W + 20},${H} Z`, peaks, yAt };
}

/**
 * A pagoda silhouette standing on (x, y): stacked storeys, each with a roof
 * whose corners sweep upwards, topped by a spire.
 */
export function pagoda(x: number, y: number, scale = 1, storeys = 7): string {
  const parts: string[] = [];
  let top = y;
  let half = 17 * scale;
  const bodyH = 11 * scale;
  // Plinth.
  parts.push(rect(x - half * 1.25, top - 4 * scale, half * 2.5, 4 * scale));
  top -= 4 * scale;
  for (let i = 0; i < storeys; i++) {
    const h = bodyH * (1 - i * 0.05);
    parts.push(rect(x - half * 0.72, top - h, half * 1.44, h));
    top -= h;
    parts.push(roof(x, top, half * 1.35, 6 * scale));
    top -= 3 * scale;
    half *= 0.9;
  }
  // Spire with rings.
  parts.push(rect(x - 1.1 * scale, top - 22 * scale, 2.2 * scale, 22 * scale));
  for (let i = 0; i < 3; i++) parts.push(rect(x - 3 * scale, top - (6 + i * 5) * scale, 6 * scale, 1.6 * scale));
  return parts.join(' ');
}

/** A hall: a wide body under a big sweeping roof, on a platform. */
export function hall(x: number, y: number, scale = 1): string {
  const w = 60 * scale;
  return [
    rect(x - w * 0.62, y - 5 * scale, w * 1.24, 5 * scale),
    rect(x - w * 0.42, y - 22 * scale, w * 0.84, 17 * scale),
    roof(x, y - 22 * scale, w * 0.66, 13 * scale),
    rect(x - w * 0.3, y - 34 * scale, w * 0.6, 7 * scale),
    roof(x, y - 36 * scale, w * 0.45, 9 * scale),
  ].join(' ');
}

/**
 * A Chinese roof: the eave line sags in the middle and the corners turn up.
 * (x, y) is the middle of the eave; `half` the half-width; `h` the height.
 */
function roof(x: number, y: number, half: number, h: number): string {
  const tip = h * 0.55;
  return [
    `M${f(x - half)},${f(y - tip)}`,
    `Q${f(x - half * 0.82)},${f(y + h * 0.12)} ${f(x - half * 0.55)},${f(y)}`,
    `L${f(x + half * 0.55)},${f(y)}`,
    `Q${f(x + half * 0.82)},${f(y + h * 0.12)} ${f(x + half)},${f(y - tip)}`,
    `Q${f(x + half * 0.6)},${f(y - h * 0.45)} ${f(x + half * 0.25)},${f(y - h)}`,
    `L${f(x - half * 0.25)},${f(y - h)}`,
    `Q${f(x - half * 0.6)},${f(y - h * 0.45)} ${f(x - half)},${f(y - tip)} Z`,
  ].join(' ');
}

function rect(x: number, y: number, w: number, h: number): string {
  return `M${f(x)},${f(y)} h${f(w)} v${f(h)} h${f(-w)} Z`;
}

const f = (n: number) => n.toFixed(1);

/** A pine on a ridge: a trunk and layered, flat-topped boughs. */
export function pine(x: number, y: number, scale = 1, seed = 1): string {
  const r = rng(seed);
  const parts = [rect(x - 1.5 * scale, y - 42 * scale, 3 * scale, 42 * scale)];
  for (let i = 0; i < 4; i++) {
    const by = y - (16 + i * 8) * scale;
    const side = i % 2 === 0 ? 1 : -1;
    const len = (20 - i * 3 + r() * 6) * scale;
    const bx = x + side * len * 0.45;
    parts.push(
      `M${f(bx - len)},${f(by)} Q${f(bx)},${f(by - 7 * scale)} ${f(bx + len)},${f(by)} Q${f(bx)},${f(by - 2 * scale)} ${f(bx - len)},${f(by)} Z`,
    );
  }
  return parts.join(' ');
}

/** Stars for the night sky: small dots scattered above the ridges. */
export function stars(count = 90, seed = 101): { x: number; y: number; r: number; o: number }[] {
  const r = rng(seed);
  return Array.from({ length: count }, () => ({
    x: r() * W,
    y: r() * r() * 520,
    r: 0.6 + r() * r() * 1.6,
    o: 0.35 + r() * 0.65,
  }));
}

/** Gold motes drifting upwards: starting positions (percent) and timings. */
export function motes(count = 14, seed = 7): { left: number; top: number; size: number; delay: number; duration: number }[] {
  const r = rng(seed);
  return Array.from({ length: count }, () => ({
    left: r() * 100,
    top: 40 + r() * 60,
    size: 2 + r() * 3,
    delay: -r() * 24,
    duration: 16 + r() * 14,
  }));
}
