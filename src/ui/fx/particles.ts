/**
 * A small particle system on one shared canvas: sparks, glowing motes, petals,
 * paper confetti, feathers and embers. It only runs while particles are alive,
 * caps how many exist at once (fewer on phones), and clears itself when done.
 */

import { quality } from './quality';

export type ParticleShape = 'spark' | 'mote' | 'petal' | 'paper' | 'feather' | 'ember';

interface Particle {
  shape: ParticleShape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Constant acceleration (gravity or lift), px/s². */
  ax: number;
  ay: number;
  /** Fraction of speed kept per second. */
  drag: number;
  age: number;
  life: number;
  size: number;
  rot: number;
  vr: number;
  /** Side-to-side sway for things that float (petals, feathers). */
  sway: number;
  phase: number;
  colour: string;
}

export interface BurstOptions {
  count: number;
  shape: ParticleShape;
  colours: string[];
  /** Initial speed range, px/s. */
  speed: [number, number];
  /** Direction (radians, 0 = right, -π/2 = up) and spread around it. */
  angle?: number;
  spread?: number;
  life: [number, number];
  size: [number, number];
  gravity?: number;
  drag?: number;
  sway?: number;
  /** Spawn anywhere in a box this size around the point instead of at it. */
  area?: { w: number; h: number };
  /** Delay spawning over this many ms (a stream rather than a pop). */
  stagger?: number;
  /** Wait this long before starting, ms. */
  delay?: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: T[]) => xs[(Math.random() * xs.length) | 0];

export class Particles {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private list: Particle[] = [];
  private raf = 0;
  private last = 0;
  private dpr = 1;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  /** Most particles alive at once. */
  cap = 260;

  attach(canvas: HTMLCanvasElement | null): void {
    this.clear();
    this.canvas = canvas;
    this.ctx = canvas?.getContext('2d') ?? null;
    const small = window.matchMedia('(max-width: 900px), (pointer: coarse)').matches;
    this.cap = small ? 140 : 260;
  }

  get active(): number {
    return this.list.length;
  }

  burst(x: number, y: number, o: BurstOptions): void {
    if (!this.ctx) return;
    if (o.delay) {
      const t = setTimeout(() => {
        this.timers.delete(t);
        this.burst(x, y, { ...o, delay: 0 });
      }, o.delay);
      this.timers.add(t);
      return;
    }
    // Fewer particles where the device is struggling (see quality.ts).
    const { particles } = quality.detail;
    const cap = Math.round(this.cap * particles);
    const count = Math.max(1, Math.round(o.count * particles));
    const spawn = () => {
      if (this.list.length >= cap) return;
      const a = (o.angle ?? 0) + rand(-1, 1) * (o.spread ?? Math.PI);
      const v = rand(...o.speed);
      this.list.push({
        shape: o.shape,
        x: x + (o.area ? rand(-o.area.w / 2, o.area.w / 2) : 0),
        y: y + (o.area ? rand(-o.area.h / 2, o.area.h / 2) : 0),
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        ax: 0,
        ay: o.gravity ?? 0,
        drag: o.drag ?? 0.4,
        age: 0,
        life: rand(...o.life),
        size: rand(...o.size),
        rot: Math.random() * Math.PI * 2,
        vr: rand(-6, 6),
        sway: o.sway ?? 0,
        phase: Math.random() * Math.PI * 2,
        colour: pick(o.colours),
      });
    };
    for (let i = 0; i < count; i++) {
      if (o.stagger) {
        const t = setTimeout(() => {
          this.timers.delete(t);
          spawn();
          this.start();
        }, (i / count) * o.stagger);
        this.timers.add(t);
      } else spawn();
    }
    this.start();
  }

  /** Remove everything now (used when an effect is skipped). */
  clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.list = [];
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.canvas && this.ctx) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private start(): void {
    if (this.raf || !this.list.length) return;
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private resize(): void {
    const c = this.canvas;
    if (!c) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.cap > 200 ? 2 : 1.5, quality.detail.dpr);
    const w = Math.round(window.innerWidth * this.dpr);
    const h = Math.round(window.innerHeight * this.dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
  }

  private frame = (now: number) => {
    const ctx = this.ctx;
    const c = this.canvas;
    if (!ctx || !c) return;
    // Cap the step so a background tab doesn't fling everything off-screen.
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    quality.tick(now);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const keep: Particle[] = [];
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      const k = Math.pow(p.drag, dt);
      p.vx = (p.vx + p.ax * dt) * k;
      p.vy = (p.vy + p.ay * dt) * k;
      p.x += p.vx * dt + (p.sway ? Math.sin(p.phase + p.age * 3) * p.sway * dt : 0);
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      this.draw(ctx, p);
      keep.push(p);
    }
    this.list = keep;
    if (keep.length) this.raf = requestAnimationFrame(this.frame);
    else {
      this.raf = 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
    }
  };

  private draw(ctx: CanvasRenderingContext2D, p: Particle): void {
    const t = p.age / p.life;
    // Fade in quickly, out gently.
    const alpha = Math.min(1, t * 8) * (1 - t * t);
    ctx.globalAlpha = alpha;
    switch (p.shape) {
      case 'spark': {
        // A short streak along the direction of travel, added as light.
        ctx.globalCompositeOperation = 'lighter';
        const len = Math.min(18, Math.hypot(p.vx, p.vy) * 0.035) + p.size;
        const a = Math.atan2(p.vy, p.vx);
        ctx.strokeStyle = p.colour;
        ctx.lineWidth = p.size * 0.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(a) * len, p.y - Math.sin(a) * len);
        ctx.stroke();
        break;
      }
      case 'mote':
      case 'ember': {
        ctx.globalCompositeOperation = 'lighter';
        const r = p.size * (p.shape === 'ember' ? 1 - t * 0.6 : 1);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.2);
        g.addColorStop(0, p.colour);
        g.addColorStop(0.35, p.colour);
        g.addColorStop(1, 'transparent');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - r * 2.2, p.y - r * 2.2, r * 4.4, r * 4.4);
        break;
      }
      case 'petal': {
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(p.phase + p.age * 4)));
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.quadraticCurveTo(p.size * 0.9, 0, 0, p.size);
        ctx.quadraticCurveTo(-p.size * 0.9, 0, 0, -p.size);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'paper': {
        // Confetti that flutters: its apparent width follows the spin.
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot * 0.4);
        ctx.scale(Math.cos(p.phase + p.age * 7), 1);
        ctx.fillStyle = p.colour;
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
        ctx.restore();
        break;
      }
      case 'feather': {
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot * 0.3 + Math.sin(p.phase + p.age * 2.5) * 0.6);
        const s = p.size;
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.bezierCurveTo(s * 0.45, -s * 0.5, s * 0.35, s * 0.5, 0, s);
        ctx.bezierCurveTo(-s * 0.3, s * 0.4, -s * 0.4, -s * 0.5, 0, -s);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 236, 180, 0.7)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(0, s * 1.2);
        ctx.stroke();
        ctx.restore();
        break;
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
