/**
 * The auspicious cloud (祥雲): a row of curls, each turning into a spiral,
 * over a soft base, with a tail that trails away. Generated from circles and
 * spirals so the curls stay round at any size. Drawn in a 200x90 box, the
 * tail running off to the right.
 */

interface Curl {
  x: number;
  y: number;
  r: number;
  /** Spiral direction: 1 = clockwise from the bottom. */
  dir: 1 | -1;
}

const CURLS: Curl[] = [
  { x: 42, y: 52, r: 20, dir: -1 },
  { x: 82, y: 40, r: 26, dir: 1 },
  { x: 122, y: 54, r: 17, dir: 1 },
];

const f = (n: number) => n.toFixed(1);

/** A spiral from the circle's edge inwards, starting at `start` radians. */
function spiral(c: Curl, start: number, turns: number, shrink: number): string {
  const pts: string[] = [];
  const steps = Math.ceil(turns * 28);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + c.dir * t * turns * Math.PI * 2;
    const r = c.r * (1 - shrink * t);
    pts.push(`${f(c.x + Math.cos(a) * r)},${f(c.y + Math.sin(a) * r)}`);
  }
  return `M${pts.join(' L')}`;
}

/** The cloud's silhouette: arcs over each curl, a gently curved base. */
function outline(): string {
  const [a, b, c] = CURLS;
  return [
    `M${f(a.x - a.r)},${f(a.y + 4)}`,
    `A${a.r},${a.r} 0 0 1 ${f(a.x + a.r * 0.55)},${f(a.y - a.r * 0.83)}`,
    `A${b.r},${b.r} 0 0 1 ${f(b.x + b.r * 0.72)},${f(b.y + b.r * 0.1 - b.r * 0.65)}`,
    `A${c.r},${c.r} 0 0 1 ${f(c.x + c.r)},${f(c.y + 4)}`,
    `C${f(c.x + c.r)},${f(c.y + 18)} ${f(c.x)},${f(c.y + 20)} ${f(b.x + 10)},${f(c.y + 14)}`,
    `C${f(b.x - 12)},${f(c.y + 22)} ${f(a.x)},${f(a.y + 22)} ${f(a.x - a.r)},${f(a.y + 4)} Z`,
  ].join(' ');
}

export const XIANGYUN = {
  outline: outline(),
  /** Inner spirals: each starts on its curl's rim and winds about 1.2 turns inwards. */
  curls: [
    spiral(CURLS[0], Math.PI * 0.95, 1.15, 0.8),
    spiral(CURLS[1], Math.PI * 0.1, 1.25, 0.82),
    spiral(CURLS[2], Math.PI * 0.05, 1.1, 0.78),
  ].join(' '),
  tail: `M${f(CURLS[2].x + CURLS[2].r - 2)},${f(CURLS[2].y + 10)} C160,72 176,60 198,66`,
  tail2: `M${f(CURLS[0].x - CURLS[0].r + 4)},${f(CURLS[0].y + 14)} C10,74 4,70 0,76`,
};
