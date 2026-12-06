/**
 * The effects stage: a fixed overlay above the page (pointer-events: none)
 * with one particle canvas, plus helpers that animate existing elements with
 * the Web Animations API. Everything started here is tracked, so a skip can
 * finish it all at once. Nothing here touches game state.
 */

import { currentMotion } from '../motion/motion';
import { sound, type Big, type BigOptions } from '../sound/sound';
import { Particles, type BurstOptions } from './particles';
import { quality } from './quality';
import { Theatre } from './theatre';

export interface Point {
  x: number;
  y: number;
}

export const GOLD = ['#fff3c4', '#f6dc8a', '#e8c25e', '#d9a441'];
export const JADE = ['#c9f2df', '#7fd9b2', '#3fb98a', '#e8c25e'];
export const CRIMSON = ['#ffb199', '#f0643f', '#c0272d', '#f6dc8a'];
export const BLOSSOM = ['#ffd6e4', '#f7a8c4', '#e46f9b', '#fff3f6'];
export const CONFETTI = ['#c0272d', '#e8c25e', '#1d8f6b', '#fff6e0', '#d9a441'];

/** A sequence in progress. Waits resolve early when it is skipped. */
export class Run {
  cancelled = false;
  private wakers = new Set<() => void>();

  wait(ms: number): Promise<void> {
    if (this.cancelled) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(t);
        this.wakers.delete(done);
        resolve();
      };
      const t = setTimeout(done, ms);
      this.wakers.add(done);
    });
  }

  cancel(): void {
    this.cancelled = true;
    [...this.wakers].forEach((w) => w());
  }
}

class Stage {
  private root: HTMLElement | null = null;
  readonly particles = new Particles();
  readonly theatre = new Theatre();
  private anims = new Set<Animation>();
  private nodes = new Set<HTMLElement>();
  private runs = new Set<Run>();
  private timers = new Set<ReturnType<typeof setTimeout>>();

  mount(root: HTMLElement | null, canvas: HTMLCanvasElement | null, creatures: HTMLCanvasElement | null): void {
    this.root = root;
    this.particles.attach(canvas);
    this.theatre.attachFront(creatures);
  }

  /** The canvas beneath the board, for creatures passing behind the table. */
  mountBack(canvas: HTMLCanvasElement | null): void {
    this.theatre.attachBack(canvas);
  }

  /**
   * The layer is going away: stop sequences and particles. Overlay nodes and
   * animations go with their elements (and survive React's dev-mode remount).
   */
  release(): void {
    this.runs.forEach((r) => r.cancel());
    this.runs.clear();
    this.particles.clear();
    this.theatre.clear();
    sound.hush();
  }

  /**
   * A big sound, `at` ms from now. Waiting sounds are cancelled by a skip,
   * and playing ones fade out.
   */
  sfx(name: Big, at = 0, o: Omit<BigOptions, 'delay'> = {}): void {
    if (at <= 0) sound.fx(name, o);
    else this.after(at, () => sound.fx(name, o));
  }

  /** Time scaled for "Shorter big animations". */
  t(ms: number): number {
    return currentMotion().short ? Math.round(ms * 0.55) : ms;
  }

  begin(): Run {
    const run = new Run();
    this.runs.add(run);
    return run;
  }

  end(run: Run): void {
    this.runs.delete(run);
  }

  /** Finish everything now: sequences, animations, particles, overlays. */
  skip(): void {
    this.runs.forEach((r) => r.cancel());
    this.runs.clear();
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    // Cancelling drops every effect at once, so elements snap back to normal.
    for (const a of [...this.anims]) a.cancel();
    this.anims.clear();
    this.nodes.forEach((n) => n.remove());
    this.nodes.clear();
    this.particles.clear();
    this.theatre.clear();
    sound.hush();
  }

  /** Run `fn` later, unless skipped first. */
  after(ms: number, fn: () => void): void {
    if (ms <= 0) return fn();
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  /** Track an animation so a skip can finish it. */
  track(a: Animation): Animation {
    this.anims.add(a);
    const forget = () => this.anims.delete(a);
    a.addEventListener('finish', forget);
    a.addEventListener('cancel', forget);
    return a;
  }

  animate(el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions): Animation {
    return this.track(el.animate(frames, opts));
  }

  /**
   * An element on the overlay, removed when its animation ends (or on skip).
   * `under` puts it beneath the creatures and particles (a vignette, say).
   */
  node(className: string, at?: Point, under = false): HTMLElement {
    const n = document.createElement('div');
    n.className = className;
    if (at) {
      n.style.left = `${at.x}px`;
      n.style.top = `${at.y}px`;
    }
    if (under) this.root?.prepend(n);
    else this.root?.appendChild(n);
    this.nodes.add(n);
    return n;
  }

  drop(n: HTMLElement): void {
    n.remove();
    this.nodes.delete(n);
  }

  burst(at: Point, o: BurstOptions): void {
    this.particles.burst(at.x, at.y, o);
  }

  /** An expanding ring of light, e.g. where a tile lands. */
  ring(at: Point, o: { colour: string; size: number; width?: number; duration?: number; delay?: number }): void {
    if (!this.root) return;
    const n = this.node('fx-ring', at);
    n.style.width = n.style.height = `${o.size}px`;
    n.style.borderWidth = `${o.width ?? 3}px`;
    n.style.color = o.colour;
    const a = this.animate(
      n,
      [
        { transform: 'translate(-50%, -50%) scale(0.15)', opacity: 0 },
        { transform: 'translate(-50%, -50%) scale(0.45)', opacity: 1, offset: 0.15 },
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
      ],
      { duration: o.duration ?? 700, delay: o.delay ?? 0, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'backwards' },
    );
    a.finished.finally(() => this.drop(n)).catch(() => {});
  }

  /**
   * A banner across the middle of the board: large characters, an English
   * line under them, in gold, crimson or a quieter gold.
   */
  banner(o: { zh: string; en: string; tone: 'gold' | 'crimson' | 'quiet'; duration: number; small?: boolean; high?: boolean }): void {
    if (!this.root) return;
    // Centred on the board, or (high) over the empty top of the table.
    const area = document.querySelector(o.high ? '.board .table' : '.board');
    const r = area?.getBoundingClientRect();
    const at = r
      ? { x: r.left + r.width / 2, y: o.high ? r.top + r.height * 0.24 : r.top + Math.min(r.height * 0.45, window.innerHeight * 0.45) }
      : { x: innerWidth / 2, y: innerHeight / 2 };
    const n = this.node(`fx-banner ${o.tone}${o.small ? ' small' : ''}`, at);
    const zh = document.createElement('span');
    zh.className = 'fx-banner-zh';
    zh.lang = 'zh-Hant';
    zh.textContent = o.zh;
    const en = document.createElement('span');
    en.className = 'fx-banner-en';
    en.textContent = o.en;
    n.append(zh, en);
    const a = this.animate(
      n,
      [
        { opacity: 0, transform: 'translate(-50%, -50%) scale(1.25)', filter: 'blur(6px)', easing: 'ease-out' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', filter: 'blur(0)', offset: 0.14 },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1.02)', offset: 0.82, easing: 'ease-in' },
        { opacity: 0, transform: 'translate(-50%, -50%) scale(1.04)' },
      ],
      { duration: o.duration },
    );
    a.finished.finally(() => this.drop(n)).catch(() => {});
  }

  /** Light up an element: lift it and give it a coloured glow. */
  glow(el: Element, o: { colour: string; duration: number; lift?: number; scale?: number }): void {
    const lift = o.lift ?? 0;
    const scale = o.scale ?? 1;
    this.animate(
      el,
      [
        { transform: 'none', filter: 'drop-shadow(0 0 0 transparent)', easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)' },
        { transform: `translateY(${-lift}px) scale(${scale})`, filter: `drop-shadow(0 0 10px ${o.colour}) brightness(1.08)`, opacity: 1, offset: 0.2 },
        { transform: `translateY(${-lift}px) scale(${scale})`, filter: `drop-shadow(0 0 7px ${o.colour}) brightness(1.04)`, opacity: 1, offset: 0.8 },
        { transform: 'none', filter: 'drop-shadow(0 0 0 transparent)' },
      ],
      { duration: o.duration },
    );
  }

  /**
   * Move in on part of the board: the whole board scales up around it.
   * Returns a function that moves back out.
   */
  camera(target: Element, zoom: number, duration: number): () => void {
    const board = document.querySelector<HTMLElement>('.board');
    if (!board || !quality.detail.camera) return () => {};
    const b = board.getBoundingClientRect();
    const c = centre(target);
    const root = document.documentElement;
    const done = () => {
      root.classList.remove('fx-cam');
      board.style.transformOrigin = '';
    };
    board.style.transformOrigin = `${c.x - b.left}px ${c.y - b.top}px`;
    // While zoomed, the page clips the board instead of growing scrollbars.
    root.classList.add('fx-cam');
    const a = this.animate(board, [{ transform: 'none' }, { transform: `scale(${zoom})` }], {
      duration,
      easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)',
      fill: 'forwards',
    });
    a.addEventListener('cancel', done);
    return () => {
      if (a.playState === 'idle') return;
      const back = this.animate(board, [{ transform: `scale(${zoom})` }, { transform: 'none' }], { duration: 450, easing: 'ease-in-out' });
      const end = () => {
        a.cancel();
        done();
      };
      back.addEventListener('finish', end);
      back.addEventListener('cancel', end);
    };
  }

  /**
   * Draw the eye to some parts of the board by dimming the rest (opacity
   * only, so it stays cheap). Returns a function that brings them back.
   */
  focus(keep: Element[], o: { amount: number; duration: number }): () => void {
    const board = document.querySelector('.board');
    if (!board) return () => {};
    const parts = [...board.querySelectorAll(':scope > .panel, :scope > .table > .pond-area, :scope > .table > .table-center')];
    const dim = parts.filter((p) => !keep.some((k) => p === k || p.contains(k)));
    const anims = dim.map((p) =>
      this.animate(p, [{ opacity: 1 }, { opacity: o.amount }], { duration: o.duration, easing: 'ease-out', fill: 'forwards' }),
    );
    return () => {
      anims.forEach((a, i) => {
        // Already undone by a skip.
        if (a.playState === 'idle') return;
        const back = this.animate(dim[i], [{ opacity: o.amount }, { opacity: 1 }], { duration: 260, easing: 'ease-in' });
        // The forwards fill would otherwise hold the dim once "back" ends.
        back.addEventListener('finish', () => a.cancel());
        back.addEventListener('cancel', () => a.cancel());
      });
    };
  }
}

export const fx = new Stage();

/** The centre of an element on screen. */
export function centre(el: Element): Point {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** A seat's panel on the board. */
export function seatPanel(seat: number): Element | null {
  return document.querySelector(`.board [data-seat="${seat}"]`);
}

/** A tile on the board, preferring one inside `within`. */
export function findTile(tile: number, within?: Element | null): Element | null {
  return within?.querySelector(`[data-t="${tile}"]`) ?? document.querySelector(`.board [data-t="${tile}"]`);
}
