/**
 * Where the creatures perform: two canvases, one above everything (front) and
 * one beneath the board (back), so a dragon circling the table can pass
 * behind it. Actors draw themselves each frame until they say they're done;
 * the loop only runs while one is on stage.
 */

import { quality } from './quality';

export interface Stagehands {
  front: CanvasRenderingContext2D;
  /** Beneath the board; null when there isn't one (e.g. the #tiles page). */
  back: CanvasRenderingContext2D | null;
}

export interface Actor {
  /** Draw at `t` ms since the actor arrived. Return false once finished. */
  draw(t: number, s: Stagehands): boolean;
}

export class Theatre {
  private front: HTMLCanvasElement | null = null;
  private back: HTMLCanvasElement | null = null;
  private actors: { actor: Actor; start: number }[] = [];
  private raf = 0;
  private dpr = 1;
  private level = quality.level;

  attachFront(c: HTMLCanvasElement | null): void {
    this.front = c;
    if (!c) this.clear();
  }

  attachBack(c: HTMLCanvasElement | null): void {
    this.back = c;
  }

  add(actor: Actor, delay = 0): void {
    if (!this.front) return;
    this.actors.push({ actor, start: performance.now() + delay });
    if (!this.raf) {
      this.resize();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  clear(): void {
    this.actors = [];
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const c of [this.front, this.back]) c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  }

  private resize(): void {
    const small = window.matchMedia('(max-width: 900px), (pointer: coarse)').matches;
    this.dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2, quality.detail.dpr);
    for (const c of [this.front, this.back]) {
      if (!c) continue;
      const w = Math.round(innerWidth * this.dpr);
      const h = Math.round(innerHeight * this.dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
  }

  private frame = (now: number) => {
    const f = this.front?.getContext('2d');
    if (!f) return;
    quality.tick(now);
    // If detail just dropped, pick up the new resolution.
    if (this.level !== quality.level) {
      this.level = quality.level;
      this.resize();
      // Don't leave a frozen frame behind the table if that canvas is retired.
      this.back?.getContext('2d')?.clearRect(0, 0, this.back.width, this.back.height);
    }
    // At low detail there's no second canvas: creatures fade instead of passing behind.
    const b = quality.detail.backCanvas ? (this.back?.getContext('2d') ?? null) : null;
    for (const ctx of [f, b]) {
      if (!ctx) continue;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    this.actors = this.actors.filter(({ actor, start }) => {
      if (now < start) return true;
      f.save();
      b?.save();
      const alive = actor.draw(now - start, { front: f, back: b });
      f.restore();
      b?.restore();
      return alive;
    });
    if (this.actors.length) this.raf = requestAnimationFrame(this.frame);
    else this.clear();
  };
}
