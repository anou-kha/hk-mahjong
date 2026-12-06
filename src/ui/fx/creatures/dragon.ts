/**
 * The long (龍): a serpentine Chinese dragon drawn on canvas each frame. Its
 * spine follows a path through time (segment i sits where the head was i
 * steps ago), so it coils, circles and swoops naturally. Body, belly plates,
 * scales, dorsal flames, four clawed legs, a flaming tail, and a head with
 * antlers, mane, whiskers and a jaw that opens to roar.
 *
 * Depth: each point has d in [-1, 1]; d < 0 is behind the table. Segments
 * behind go on the back canvas (or are faded on the front one).
 */

import { quality } from '../quality';
import type { Actor, Stagehands } from '../theatre';

export interface DragonPalette {
  body: string;
  bodyHi: string;
  scale: string;
  belly: string;
  fin: string;
  finTip: string;
  mane: string;
  maneTip: string;
  horn: string;
  eye: string;
  glow: string;
}

export const GOLD_DRAGON: DragonPalette = {
  body: '#e3ad45',
  bodyHi: '#ffe7a3',
  scale: '#9a6420',
  belly: '#fff3cf',
  fin: '#c0272d',
  finTip: '#ffcf6b',
  mane: '#d8452a',
  maneTip: '#ffb347',
  horn: '#fff1c9',
  eye: '#fff7c2',
  glow: 'rgba(255, 210, 110, 0.85)',
};

export const JADE_DRAGON: DragonPalette = {
  body: '#2b9c73',
  bodyHi: '#8fe0bd',
  scale: '#0f5a40',
  belly: '#e4f4d0',
  fin: '#d9a441',
  finTip: '#fff0b0',
  mane: '#e0b04a',
  maneTip: '#fff1c4',
  horn: '#f6ecd0',
  eye: '#fff3a8',
  glow: 'rgba(110, 230, 180, 0.8)',
};

export const CRIMSON_DRAGON: DragonPalette = {
  body: '#b5161f',
  bodyHi: '#f0644a',
  scale: '#5e070d',
  belly: '#f7c27a',
  fin: '#f08a24',
  finTip: '#ffe08a',
  mane: '#ff7a1a',
  maneTip: '#ffd36b',
  horn: '#f3dcc0',
  eye: '#ffe14d',
  glow: 'rgba(255, 90, 40, 0.85)',
};

export interface SpinePoint {
  x: number;
  y: number;
  /** Depth: -1 far behind the table, 0 level with its edge, 1 nearest. */
  d: number;
}

interface Seg extends SpinePoint {
  /** Unit vector towards the head, and the dorsal (back) side. */
  hx: number;
  hy: number;
  nx: number;
  ny: number;
  /** Half-thickness, px. */
  w: number;
  /** Perspective scale. */
  k: number;
  s: number;
}

/** Thickness along the body, head (0) to tail (1). */
function profile(s: number): number {
  if (s < 0.07) return 0.62 + 0.38 * (s / 0.07);
  if (s < 0.3) return 1;
  return 1 - 0.86 * Math.pow((s - 0.3) / 0.7, 1.15);
}

function segments(spine: SpinePoint[], u: number): Seg[] {
  const n = spine.length;
  return spine.map((p, i) => {
    const a = spine[Math.max(0, i - 1)];
    const b = spine[Math.min(n - 1, i + 1)];
    let hx = a.x - b.x;
    let hy = a.y - b.y;
    const len = Math.hypot(hx, hy) || 1;
    hx /= len;
    hy /= len;
    const k = 1 + 0.18 * p.d;
    const s = i / (n - 1);
    return { ...p, hx, hy, nx: hy, ny: -hx, k, s, w: u * 13 * profile(s) * k };
  });
}

/** A tapering flame from (x0, y0) to (x1, y1), bent sideways by `bend`. */
function flame(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, width: number, bend: number): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  const mx = x0 + dx * 0.5 + px * bend;
  const my = y0 + dy * 0.5 + py * bend;
  ctx.beginPath();
  ctx.moveTo(x0 + px * width, y0 + py * width);
  ctx.quadraticCurveTo(mx + px * width * 0.6, my + py * width * 0.6, x1, y1);
  ctx.quadraticCurveTo(mx - px * width * 0.6, my - py * width * 0.6, x0 - px * width, y0 - py * width);
  ctx.closePath();
  ctx.fill();
}

/** A closed ribbon between two offsets from the spine (fractions of half-thickness). */
function ribbon(ctx: CanvasRenderingContext2D, segs: Seg[], from: number, to: number, outer: number, inner: number): void {
  ctx.beginPath();
  for (let i = from; i <= to; i++) {
    const g = segs[i];
    const x = g.x + g.nx * g.w * outer;
    const y = g.y + g.ny * g.w * outer;
    if (i === from) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = to; i >= from; i--) {
    const g = segs[i];
    ctx.lineTo(g.x + g.nx * g.w * inner, g.y + g.ny * g.w * inner);
  }
  ctx.closePath();
}

export interface DragonPose {
  /** Size unit, px (the body is about 26u thick at its widest). */
  u: number;
  /** Jaw opening, 0-1. */
  jaw: number;
  /** Time, ms, for whiskers and legs. */
  t: number;
}

/**
 * Draw the stretch of dragon whose segments `pick` gives an opacity (0 skips
 * them). Called once per canvas.
 */
export function drawDragon(ctx: CanvasRenderingContext2D, spine: SpinePoint[], pose: DragonPose, pal: DragonPalette, pick: (d: number) => number): void {
  const segs = segments(spine, pose.u);
  const n = segs.length;
  // Split into runs of the same opacity.
  let start = 0;
  for (let i = 1; i <= n; i++) {
    if (i < n && pick(segs[i].d) === pick(segs[start].d)) continue;
    const alpha = pick(segs[start].d);
    if (alpha > 0) {
      ctx.globalAlpha = alpha;
      // Overlap one segment so runs join without a seam.
      drawRun(ctx, segs, Math.max(0, start - 1), Math.min(n - 1, i), pose, pal);
    }
    start = i;
  }
  ctx.globalAlpha = 1;
}

function drawRun(ctx: CanvasRenderingContext2D, segs: Seg[], from: number, to: number, pose: DragonPose, pal: DragonPalette): void {
  const u = pose.u;
  const n = segs.length;
  const time = pose.t / 1000;

  // Legs first, so the body covers their roots.
  for (const [s, side, phase] of [
    [0.17, 1, 0],
    [0.22, 0.75, 1.6],
    [0.55, 1, 3.1],
    [0.6, 0.75, 4.7],
  ] as const) {
    const i = Math.round(s * (n - 1));
    if (i < from || i > to) continue;
    leg(ctx, segs[i], u, Math.sin(time * 7 + phase) * 0.4, side, pal);
  }

  // Glow and scales are the costly parts; they go first.
  const finery = quality.detail.finery;

  // Dorsal flames (cheap, and they make it a dragon: kept at every detail level).
  ctx.fillStyle = pal.fin;
  ctx.strokeStyle = pal.finTip;
  ctx.lineWidth = 0.8 * u;
  for (let i = Math.max(from, 3); i <= Math.min(to, n - 4); i += 2) {
    const g = segs[i];
    if (g.s > 0.9) break;
    const L = u * 8 * profile(g.s) * g.k * (1 + 0.15 * Math.sin(time * 9 + i));
    const bx = g.x + g.nx * g.w * 0.85;
    const by = g.y + g.ny * g.w * 0.85;
    flame(ctx, bx, by, bx + g.nx * L - g.hx * L * 0.9, by + g.ny * L - g.hy * L * 0.9, u * 2.2 * g.k, L * 0.25);
  }

  // The body, glowing.
  ctx.save();
  if (finery) {
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = 14 * u;
  }
  ctx.fillStyle = pal.body;
  ribbon(ctx, segs, from, to, 1, -1);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = pal.scale;
  ctx.lineWidth = 0.9 * u;
  ribbon(ctx, segs, from, to, 1, -1);
  ctx.stroke();

  // Light along the back.
  ctx.fillStyle = pal.bodyHi;
  ctx.globalAlpha *= 0.55;
  ribbon(ctx, segs, from, to, 0.85, 0.45);
  ctx.fill();
  ctx.globalAlpha /= 0.55;

  // Belly plates.
  ctx.fillStyle = pal.belly;
  ribbon(ctx, segs, from, to, -0.3, -0.92);
  ctx.fill();
  ctx.strokeStyle = pal.scale;
  ctx.lineWidth = 0.6 * u;
  ctx.beginPath();
  for (let i = Math.max(from, 2); i <= to; i++) {
    const g = segs[i];
    ctx.moveTo(g.x - g.nx * g.w * 0.3, g.y - g.ny * g.w * 0.3);
    ctx.lineTo(g.x - g.nx * g.w * 0.92, g.y - g.ny * g.w * 0.92);
  }
  ctx.stroke();

  // Scales: rows of arcs opening towards the head.
  ctx.lineWidth = 0.7 * u;
  ctx.beginPath();
  for (let i = Math.max(from, 3); finery && i <= to; i++) {
    const g = segs[i];
    if (g.s > 0.93) break;
    const a = Math.atan2(g.hy, g.hx);
    for (const [off, r] of i % 2 ? ([[0.05, 0.36]] as const) : ([[0.5, 0.26], [-0.08, 0.3]] as const)) {
      const cx = g.x + g.nx * g.w * off;
      const cy = g.y + g.ny * g.w * off;
      const rad = g.w * r;
      ctx.moveTo(cx + Math.cos(a + Math.PI / 2) * rad, cy + Math.sin(a + Math.PI / 2) * rad);
      ctx.arc(cx, cy, rad, a + Math.PI / 2, a + Math.PI * 1.5);
    }
  }
  ctx.stroke();

  if (to === n - 1) tail(ctx, segs[n - 1], u, time, pal);
  if (from === 0) head(ctx, segs[0], u, pose, pal);
}

function leg(ctx: CanvasRenderingContext2D, g: Seg, u: number, swing: number, near: number, pal: DragonPalette): void {
  const k = g.k * u;
  const rx = g.x - g.nx * g.w * 0.55;
  const ry = g.y - g.ny * g.w * 0.55;
  const c = Math.cos(swing);
  const s = Math.sin(swing);
  // Upper limb back and down, forearm forward, three claws.
  const ux = -g.hx * 0.55 - g.nx * 0.85;
  const uy = -g.hy * 0.55 - g.ny * 0.85;
  const kx = rx + (ux * c - uy * s) * 10 * k;
  const ky = ry + (ux * s + uy * c) * 10 * k;
  const fx = kx + (g.hx * 0.85 - g.nx * 0.35) * 8 * k;
  const fy = ky + (g.hy * 0.85 - g.ny * 0.35) * 8 * k;
  ctx.globalAlpha *= near;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [colour, width] of [
    [pal.scale, 5.2],
    [pal.body, 3.6],
  ] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width * k;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();
  }
  // A flame of fur at the elbow.
  ctx.fillStyle = pal.mane;
  flame(ctx, kx, ky, kx - g.hx * 7 * k - g.nx * 2 * k, ky - g.hy * 7 * k - g.ny * 2 * k, 1.6 * k, 2 * k);
  ctx.strokeStyle = pal.horn;
  ctx.lineWidth = 1.3 * k;
  ctx.beginPath();
  for (const spread of [-0.6, 0, 0.6]) {
    const ax = g.hx * Math.cos(spread) - g.hy * Math.sin(spread);
    const ay = g.hx * Math.sin(spread) + g.hy * Math.cos(spread);
    ctx.moveTo(fx, fy);
    ctx.quadraticCurveTo(fx + ax * 3 * k, fy + ay * 3 * k, fx + ax * 3.5 * k - g.nx * 2 * k, fy + ay * 3.5 * k - g.ny * 2 * k);
  }
  ctx.stroke();
  ctx.globalAlpha /= near;
}

function tail(ctx: CanvasRenderingContext2D, g: Seg, u: number, time: number, pal: DragonPalette): void {
  const k = g.k * u;
  for (let j = -2; j <= 2; j++) {
    const a = Math.atan2(-g.hy, -g.hx) + j * 0.32 + Math.sin(time * 6 + j) * 0.12;
    const L = (16 - Math.abs(j) * 3) * k;
    ctx.fillStyle = j % 2 ? pal.finTip : pal.fin;
    flame(ctx, g.x, g.y, g.x + Math.cos(a) * L, g.y + Math.sin(a) * L, 2.2 * k, j * 2 * k);
  }
}

function head(ctx: CanvasRenderingContext2D, g: Seg, u: number, pose: DragonPose, pal: DragonPalette): void {
  const k = g.k * u;
  const time = pose.t / 1000;
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.rotate(Math.atan2(g.hy, g.hx));
  // The head stays upright whichever way the dragon is heading; the neck hides the turn.
  ctx.scale(k * 1.25, g.hx < 0 ? -k * 1.25 : k * 1.25);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Mane: flames streaming back from the head.
  for (let j = 0; j < 9; j++) {
    const a = -2.3 + j * 0.42;
    const x0 = -3 + Math.cos(a) * 8;
    const y0 = Math.sin(a) * 8;
    const wave = Math.sin(time * 8 + j) * 2.5;
    ctx.fillStyle = j % 2 ? pal.maneTip : pal.mane;
    flame(ctx, x0, y0, x0 - 20 + Math.abs(j - 4) * 2, y0 + (j - 4) * 2.6 + wave, 2.6, wave);
  }

  // Antlers.
  ctx.strokeStyle = pal.horn;
  for (const [dx, shade] of [
    [3, 0.7],
    [0, 1],
  ] as const) {
    ctx.globalAlpha *= shade;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(dx, -8);
    ctx.quadraticCurveTo(dx - 8, -13, dx - 19, -17);
    ctx.moveTo(dx - 8, -12.5);
    ctx.quadraticCurveTo(dx - 10, -18, dx - 13, -22);
    ctx.moveTo(dx - 14, -15.5);
    ctx.quadraticCurveTo(dx - 16, -19, dx - 20, -21);
    ctx.stroke();
    ctx.globalAlpha /= shade;
  }

  const jaw = pose.jaw * 0.55;

  // Mouth, lower jaw and beard.
  ctx.save();
  ctx.translate(-4, 2);
  ctx.rotate(jaw);
  ctx.translate(4, -2);
  ctx.fillStyle = pal.mane;
  for (let j = 0; j < 4; j++) flame(ctx, 2 + j * 3, 7, -6 + j * 2, 15 + j * 1.5 + Math.sin(time * 7 + j) * 1.5, 1.6, 1.5);
  ctx.fillStyle = pal.bodyHi;
  ctx.strokeStyle = pal.scale;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-6, 2);
  ctx.lineTo(22, 2);
  ctx.bezierCurveTo(24, 3, 23, 6, 20, 7);
  ctx.bezierCurveTo(12, 9, 2, 9, -6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fffbe8';
  for (const x of [8, 13, 18]) {
    ctx.beginPath();
    ctx.moveTo(x, 2);
    ctx.lineTo(x + 1.2, -0.8);
    ctx.lineTo(x + 2.4, 2);
    ctx.fill();
  }
  ctx.restore();
  if (jaw > 0.02) {
    ctx.fillStyle = '#4a0608';
    ctx.beginPath();
    ctx.moveTo(-3, 1.5);
    ctx.lineTo(24, 1);
    ctx.lineTo(24 * Math.cos(jaw), 2 + 24 * Math.sin(jaw));
    ctx.closePath();
    ctx.fill();
  }

  // Skull and snout.
  ctx.save();
  if (quality.detail.finery) {
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = 10;
  }
  ctx.fillStyle = pal.body;
  ctx.beginPath();
  ctx.moveTo(-8, -3);
  ctx.bezierCurveTo(-8, -10, -2, -12, 4, -10);
  ctx.bezierCurveTo(8, -9, 10, -12.5, 14, -11);
  ctx.bezierCurveTo(19, -10, 22, -8, 25, -7);
  ctx.bezierCurveTo(29.5, -6, 31, -2.5, 29, -0.5);
  ctx.lineTo(12, 1.5);
  ctx.bezierCurveTo(4, 2.5, -4, 4, -8, 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = pal.scale;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Brow ridge and a light along the snout.
  ctx.strokeStyle = pal.bodyHi;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(15, -8);
  ctx.quadraticCurveTo(21, -7, 26, -5);
  ctx.stroke();
  ctx.fillStyle = pal.fin;
  flame(ctx, 4, -9.5, -4, -14, 1.4, -1);
  // Teeth on the upper jaw.
  ctx.fillStyle = '#fffbe8';
  for (const x of [11, 16, 21]) {
    ctx.beginPath();
    ctx.moveTo(x, 1.4);
    ctx.lineTo(x + 1.3, 4.2 + (x === 21 ? 1.5 : 0));
    ctx.lineTo(x + 2.4, 1.2);
    ctx.fill();
  }
  // Eye.
  ctx.fillStyle = pal.eye;
  ctx.beginPath();
  ctx.ellipse(9.5, -6, 2.8, 1.9, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a0a00';
  ctx.beginPath();
  ctx.ellipse(10, -6, 0.7, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.scale;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(6, -8.6);
  ctx.quadraticCurveTo(10, -10, 13.5, -8.2);
  ctx.stroke();
  // Nostril curl.
  ctx.beginPath();
  ctx.arc(26.5, -4, 1.1, 0.5, 4.5);
  ctx.stroke();

  // Whiskers.
  ctx.strokeStyle = pal.maneTip;
  ctx.lineWidth = 0.9;
  for (const side of [0, 1]) {
    ctx.beginPath();
    for (let j = 0; j <= 14; j++) {
      const s = j / 14;
      const x = 27 + 10 * s - 44 * s * s;
      const y = (side ? 1 : -2) + (side ? 16 : 9) * s + Math.sin(s * 5 + time * 6 + side * 2) * 4 * s;
      if (j === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export type DragonPath = (t: number) => SpinePoint;

export interface DragonOptions {
  path: DragonPath;
  /** How long it's on stage, ms. */
  duration: number;
  u: number;
  palette: DragonPalette;
  /** Body segments, and the time between them along the path, ms. */
  segments?: number;
  spacing: number;
  /** Segments behind the table: on the back canvas, or faded on the front. */
  behind: 'canvas' | 'fade';
  /** Jaw opening over time (0-1). */
  jaw?: (t: number) => number;
  /** Overall opacity over time. */
  alpha?: (t: number) => number;
  /** Called each frame with the head's position (for trails). */
  onFrame?: (head: SpinePoint, t: number) => void;
}

/** A dragon following a path for a while. */
export class DragonActor implements Actor {
  constructor(private o: DragonOptions) {}

  draw(t: number, s: Stagehands): boolean {
    const o = this.o;
    if (t > o.duration) return false;
    // Fewer, longer segments where the device is struggling; the same length overall.
    const k = quality.detail.segments;
    const count = Math.max(12, Math.round((o.segments ?? 60) * k));
    const spacing = (o.spacing * (o.segments ?? 60)) / count;
    const spine: SpinePoint[] = [];
    for (let i = 0; i < count; i++) spine.push(o.path(t - i * spacing));
    const pose = { u: o.u, jaw: o.jaw?.(t) ?? 0, t };
    const alpha = Math.max(0, Math.min(1, o.alpha?.(t) ?? 1));
    if (alpha <= 0) return true;
    if (o.behind === 'canvas' && s.back) {
      drawDragon(s.back, spine, pose, o.palette, (d) => (d < 0 ? alpha : 0));
      drawDragon(s.front, spine, pose, o.palette, (d) => (d >= 0 ? alpha : 0));
    } else {
      drawDragon(s.front, spine, pose, o.palette, (d) => (d < 0 ? alpha * 0.4 : alpha));
    }
    o.onFrame?.(spine[0], t);
    return true;
  }
}

/**
 * An elliptical orbit, clockwise on screen, so the dragon's back always faces
 * outward. `radius` scales the ellipse over time (spiral in and out).
 */
export function orbit(o: {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Angle (radians, 0 = right, π/2 = bottom) at time `at`. */
  angle: number;
  at: number;
  /** Radians per ms. */
  speed: number;
  radius?: (t: number) => number;
}): DragonPath {
  return (t) => {
    const a = o.angle + (t - o.at) * o.speed;
    const r = o.radius?.(t) ?? 1;
    return { x: o.cx + o.rx * r * Math.cos(a), y: o.cy + o.ry * r * Math.sin(a), d: Math.sin(a) };
  };
}
