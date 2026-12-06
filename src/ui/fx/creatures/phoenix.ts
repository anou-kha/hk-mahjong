/**
 * The fenghuang (鳳凰), drawn facing the viewer with its head raised: two
 * wings of layered feathers that open and beat, five long tail plumes that
 * stream and ripple, a crest and a hooked beak. Red and gold throughout.
 */

import type { Actor, Stagehands } from '../theatre';

const CRIMSON = '#c0272d';
const DEEP = '#7d1020';
const ORANGE = '#f0782a';
const GOLD = '#f2c35a';
const PALE = '#fff0c2';

/**
 * Feather gradients run along the feather in its own coordinates, so one
 * gradient serves every feather of the same length and colours: cache them
 * rather than build ~50 a frame.
 */
const gradients = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasGradient>>();

function featherGradient(ctx: CanvasRenderingContext2D, len: number, fill: string, tip: string): CanvasGradient {
  let cache = gradients.get(ctx);
  if (!cache) gradients.set(ctx, (cache = new Map()));
  const key = `${len}|${fill}|${tip}`;
  let g = cache.get(key);
  if (!g) {
    if (cache.size > 400) cache.clear();
    g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, fill);
    g.addColorStop(0.7, fill);
    g.addColorStop(1, tip);
    cache.set(key, g);
  }
  return g;
}

/** A long leaf-shaped feather from (x, y) along angle `a`. */
function feather(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, len: number, width: number, fill: string, tip: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  // Lengths are rounded to whole pixels so the cache stays small.
  len = Math.round(len);
  ctx.fillStyle = featherGradient(ctx, len, fill, tip);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.3, -width, len * 0.75, -width * 0.9, len, 0);
  ctx.bezierCurveTo(len * 0.75, width * 0.7, len * 0.3, width * 0.8, 0, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 236, 180, 0.55)';
  ctx.lineWidth = Math.max(0.6, width * 0.12);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(len * 0.92, 0);
  ctx.stroke();
  ctx.restore();
}

export interface PhoenixPose {
  /** Size unit, px (wingspan about 150u). */
  u: number;
  /** Wings: 0 folded, 1 spread. */
  open: number;
  /** Time, ms, for the wingbeat and the tail's ripple. */
  t: number;
}

/** Draw the phoenix centred on its body at (0, 0); the caller translates. */
export function drawPhoenix(ctx: CanvasRenderingContext2D, p: PhoenixPose): void {
  const u = p.u;
  const time = p.t / 1000;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Tail plumes, streaming down and rippling.
  for (let j = 0; j < 5; j++) {
    const base = Math.PI / 2 + (j - 2) * 0.24;
    const len = (70 + (2 - Math.abs(j - 2)) * 22) * u;
    const steps = 16;
    const pts: { x: number; y: number }[] = [{ x: (j - 2) * 1.5 * u, y: 10 * u }];
    for (let k = 1; k <= steps; k++) {
      const s = k / steps;
      const a = base + Math.sin(s * 3.2 + time * 3 + j * 1.3) * 0.32 * s;
      const prev = pts[k - 1];
      pts.push({ x: prev.x + Math.cos(a) * (len / steps), y: prev.y + Math.sin(a) * (len / steps) });
    }
    // A ribbon that widens towards the tip.
    const left: { x: number; y: number }[] = [];
    const right: { x: number; y: number }[] = [];
    pts.forEach((q, k) => {
      const a = pts[Math.min(k + 1, steps)];
      const b = pts[Math.max(k - 1, 0)];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const l = Math.hypot(dx, dy) || 1;
      const w = u * (1.2 + 3.4 * Math.sin((k / steps) * Math.PI * 0.85));
      left.push({ x: q.x - (dy / l) * w, y: q.y + (dx / l) * w });
      right.push({ x: q.x + (dy / l) * w, y: q.y - (dx / l) * w });
    });
    const g = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[steps].x, pts[steps].y);
    g.addColorStop(0, j % 2 ? ORANGE : CRIMSON);
    g.addColorStop(0.75, j % 2 ? GOLD : ORANGE);
    g.addColorStop(1, PALE);
    ctx.fillStyle = g;
    ctx.beginPath();
    left.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    for (let k = right.length - 1; k >= 0; k--) ctx.lineTo(right[k].x, right[k].y);
    ctx.closePath();
    ctx.fill();
    // An eye at the tip of each plume.
    const tip = pts[steps - 1];
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.ellipse(tip.x, tip.y, 4.2 * u, 3 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = CRIMSON;
    ctx.beginPath();
    ctx.ellipse(tip.x, tip.y, 2.2 * u, 1.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wings: a bone from each shoulder, feathers fanned along it.
  const flap = Math.sin(time * 7) * 0.22 * p.open;
  const bone = 1.25 + (-0.75 - 1.25) * p.open + flap;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const sx = 5 * u;
    const sy = -6 * u;
    const layers = [
      { n: 9, len: 30, grow: 5, width: 4.2, fill: CRIMSON, tip: GOLD, reach: 20 },
      { n: 7, len: 20, grow: 3.5, width: 3.6, fill: ORANGE, tip: PALE, reach: 16 },
      { n: 6, len: 11, grow: 1.6, width: 3, fill: GOLD, tip: PALE, reach: 12 },
    ];
    for (const L of layers) {
      for (let f = 0; f < L.n; f++) {
        const at = f / (L.n - 1);
        const rx = sx + Math.cos(bone) * at * L.reach * u;
        const ry = sy + Math.sin(bone) * at * L.reach * u;
        const a = bone + (1 - at) * (0.5 + 0.9 * p.open) + 0.15;
        feather(ctx, rx, ry, a, (L.len + at * L.grow * 2) * u * (0.6 + 0.4 * p.open), L.width * u, L.fill, L.tip);
      }
    }
    ctx.restore();
  }

  // A warm glow behind the body (a gradient: far cheaper than shadowBlur).
  const halo = ctx.createRadialGradient(0, -4 * u, 0, 0, -4 * u, 26 * u);
  halo.addColorStop(0, 'rgba(255, 190, 80, 0.75)');
  halo.addColorStop(1, 'rgba(255, 150, 50, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -4 * u, 26 * u, 0, Math.PI * 2);
  ctx.fill();

  // Body.
  ctx.save();
  const body = ctx.createLinearGradient(0, -12 * u, 0, 14 * u);
  body.addColorStop(0, GOLD);
  body.addColorStop(0.45, ORANGE);
  body.addColorStop(1, CRIMSON);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -12 * u);
  ctx.bezierCurveTo(8 * u, -8 * u, 9 * u, 8 * u, 0, 15 * u);
  ctx.bezierCurveTo(-9 * u, 8 * u, -8 * u, -8 * u, 0, -12 * u);
  ctx.fill();
  ctx.restore();
  // Breast scallops.
  ctx.strokeStyle = 'rgba(255, 240, 194, 0.7)';
  ctx.lineWidth = 0.8 * u;
  for (let r = 0; r < 3; r++)
    for (let c = -1; c <= 1; c++) {
      ctx.beginPath();
      ctx.arc(c * 3 * u, (-4 + r * 4) * u, 1.8 * u, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }

  // Neck and head, raised and turned a little.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4.5 * u;
  ctx.beginPath();
  ctx.moveTo(0, -10 * u);
  ctx.bezierCurveTo(-4 * u, -16 * u, 4 * u, -20 * u, 1 * u, -25 * u);
  ctx.stroke();
  // Crest: three plumes with round tips.
  for (let j = 0; j < 3; j++) {
    const a = -2.2 - j * 0.35 + Math.sin(time * 5 + j) * 0.08;
    const x0 = 0;
    const y0 = -28 * u;
    const x1 = x0 + Math.cos(a) * (10 + j * 2) * u;
    const y1 = y0 + Math.sin(a) * (10 + j * 2) * u;
    ctx.strokeStyle = CRIMSON;
    ctx.lineWidth = 1.2 * u;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2 - 2 * u, (y0 + y1) / 2, x1, y1);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(x1, y1, 1.6 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = CRIMSON;
  ctx.beginPath();
  ctx.ellipse(1 * u, -27 * u, 4.2 * u, 3.8 * u, 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Beak, wattle, eye.
  ctx.fillStyle = PALE;
  ctx.beginPath();
  ctx.moveTo(4.5 * u, -28.5 * u);
  ctx.quadraticCurveTo(9 * u, -28 * u, 9.5 * u, -25 * u);
  ctx.lineTo(4.5 * u, -25.5 * u);
  ctx.fill();
  ctx.fillStyle = DEEP;
  ctx.beginPath();
  ctx.ellipse(4 * u, -23.5 * u, 1.3 * u, 2 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a0500';
  ctx.beginPath();
  ctx.arc(2.6 * u, -28 * u, 0.9 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.6 * u;
  ctx.beginPath();
  ctx.arc(2.6 * u, -28 * u, 1.5 * u, 0, Math.PI * 2);
  ctx.stroke();
}

export interface PhoenixOptions {
  duration: number;
  /** Position and size over time. */
  at: (t: number) => { x: number; y: number; scale: number; tilt?: number };
  open: (t: number) => number;
  alpha?: (t: number) => number;
  u: number;
  onFrame?: (p: { x: number; y: number }, t: number) => void;
}

export class PhoenixActor implements Actor {
  constructor(private o: PhoenixOptions) {}

  draw(t: number, s: Stagehands): boolean {
    const o = this.o;
    if (t > o.duration) return false;
    const pos = o.at(t);
    const ctx = s.front;
    ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha?.(t) ?? 1));
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pos.tilt ?? 0);
    ctx.scale(pos.scale, pos.scale);
    drawPhoenix(ctx, { u: o.u, open: o.open(t), t });
    o.onFrame?.(pos, t);
    return true;
  }
}
