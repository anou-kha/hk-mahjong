/**
 * Ridiculous Mode's big moments, with the creatures:
 * - Pung: a jade dragon coils round the new set (Jade Resonance).
 * - Kong: the tiles lift on gold energy, a dragon winds round them, and they
 *   slam down under lightning (Dragon's Wrath).
 * - Your flowers: blossoms open and petals spiral round your hand.
 * - Wins: a gold dragon circles the table and roars at the winner (Dragon's
 *   Ascension); dealt in, a crimson one breathes fire (Wrath of the Dragon);
 *   self-drawn, a phoenix rises from the hand (Phoenix Rebirth); a drawn hand
 *   brings a palace out of the mist (The Silent Kingdom).
 *
 * The in-play ones never hold anything up; the finales only hold back the
 * result window, and any click or key skips them.
 */

import { hall, pagoda } from '../art/scenery';
import { CRIMSON_DRAGON, DragonActor, GOLD_DRAGON, JADE_DRAGON, orbit, type DragonPalette } from './creatures/dragon';
import { PhoenixActor } from './creatures/phoenix';
import type { Finale } from './cues';
import { cloud, lightning } from './ridiculous';
import { BLOSSOM, centre, CONFETTI, CRIMSON, findTile, fx, GOLD, JADE, seatPanel, type Point, type Run } from './stage';
import type { Actor, Stagehands } from './theatre';

/** Stereo position for a point on screen, -1 to 1. */
const panOf = (x: number) => clamp((x / innerWidth) * 2 - 1, -1, 1) * 0.8;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

/** A small dragon coiling once and a half round an element, then away. */
function coil(target: Element, palette: DragonPalette, o: { duration: number; turns: number; delay?: number }): void {
  const r = target.getBoundingClientRect();
  const c = centre(target);
  const R = Math.max(r.width * 0.72, 46);
  const u = clamp(R / 70, 0.5, 1.1);
  const speed = (o.turns * Math.PI * 2) / o.duration;
  const D = o.duration;
  fx.theatre.add(
    new DragonActor({
      path: orbit({
        cx: c.x,
        cy: c.y,
        rx: R,
        ry: Math.max(r.height * 0.9, R * 0.5),
        angle: Math.PI,
        at: 0,
        speed,
        radius: (t) => 1 + 2.4 * (1 - ease(t / (D * 0.3))) + 2.6 * ease((t - D * 0.75) / (D * 0.25)),
      }),
      duration: D,
      u,
      palette,
      segments: 46,
      spacing: (6 * u) / (speed * R),
      behind: 'fade',
      alpha: (t) => Math.min(t / 150, (D - t) / 200),
    }),
    o.delay ?? 0,
  );
}

/** Pung: a jade dragon coils round the set, then a jade pulse. */
export function pungDragon(meld: Element): void {
  const D = fx.t(1300);
  coil(meld, JADE_DRAGON, { duration: D, turns: 1.4, delay: 150 });
  const x = centre(meld).x;
  fx.sfx('whoosh', 150, { length: (D * 0.6) / 1000, pan: panOf(x) - 0.3, panTo: panOf(x) + 0.3 });
  fx.sfx('jade', 150 + D * 0.62);
  fx.after(150 + D * 0.62, () => {
    const at = centre(meld);
    fx.ring(at, { colour: '#5fd3a4', size: Math.max(130, meld.getBoundingClientRect().width * 2), width: 3, duration: 700 });
    fx.burst(at, { count: 24, shape: 'spark', colours: JADE, speed: [120, 280], life: [0.4, 0.8], size: [1.5, 2.5], drag: 0.05 });
  });
}

/** Kong: the tiles rise on gold energy, a dragon winds round, they slam down. */
export function kongWrath(meld: Element, delay = 0): void {
  const tiles = [...meld.querySelectorAll('.tile')];
  const D = fx.t(1500);
  const slam = delay + D * 0.78;
  tiles.forEach((t, i) =>
    fx.animate(
      t,
      [
        { transform: 'none', filter: 'none', easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        { transform: `translateY(-14px) rotate(${(i - 1.5) * 3}deg)`, filter: 'drop-shadow(0 0 8px rgb(246 220 138 / 95%))', offset: 0.2 },
        { transform: `translateY(-17px) rotate(${(i - 1.5) * -2}deg)`, filter: 'drop-shadow(0 0 12px rgb(246 220 138 / 95%))', offset: 0.74, easing: 'cubic-bezier(0.6, 0, 1, 1)' },
        { transform: 'translateY(2px)', filter: 'drop-shadow(0 0 4px rgb(246 220 138 / 60%))', offset: 0.82 },
        { transform: 'none', filter: 'none' },
      ],
      // No backwards fill: a claimed tile may still be flying in until `delay`.
      { duration: D * 0.95, delay: delay + i * 30 },
    ),
  );
  // Gold energy pooling underneath.
  const at = centre(meld);
  const glow = fx.node('fx-energy', { x: at.x, y: at.y + meld.getBoundingClientRect().height * 0.4 });
  glow.style.width = `${Math.max(140, meld.getBoundingClientRect().width * 1.8)}px`;
  fx.animate(glow, [{ opacity: 0, transform: 'translate(-50%, -50%) scale(0.4)' }, { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.25 }, { opacity: 0.9, offset: 0.75 }, { opacity: 0, transform: 'translate(-50%, -50%) scale(1.3)' }], {
    duration: D,
    delay,
    fill: 'backwards',
  }).finished.finally(() => fx.drop(glow)).catch(() => {});
  coil(meld, GOLD_DRAGON, { duration: D * 0.9, turns: 1.6, delay: delay + 120 });
  // Power gathers, the dragon roars, and the slam brings the thunder.
  fx.sfx('charge', delay, { length: (slam - delay) / 1000 });
  fx.sfx('roar', delay + D * 0.25, { length: 1 });
  fx.after(slam, () => lightning(meld));
}

/** A plum blossom that opens, then drifts and fades. */
class Blossom implements Actor {
  constructor(
    private at: Point,
    private drift: Point,
    private size: number,
    private duration: number,
  ) {}

  draw(t: number, s: Stagehands): boolean {
    if (t > this.duration) return false;
    const open = ease(t / 380);
    const away = ease((t - this.duration * 0.55) / (this.duration * 0.45));
    const ctx = s.front;
    ctx.globalAlpha = 1 - away;
    ctx.translate(this.at.x + this.drift.x * away, this.at.y + this.drift.y * away);
    ctx.rotate(t / 900);
    const r = this.size * open;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.fillStyle = i % 2 ? '#ffd6e4' : '#ffe4ee';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.5, r * 0.42, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e46f9b';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f2c35a';
    ctx.lineWidth = Math.max(0.6, r * 0.05);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42);
    }
    ctx.stroke();
    return true;
  }
}

/** Your flower: blossoms open round it and petals spiral round your hand. */
export function springOfSeasons(tile: Element): void {
  const at = centre(tile);
  const size = clamp(tile.getBoundingClientRect().width * 0.42, 10, 20);
  const D = fx.t(1800);
  fx.sfx('twinkle', 100);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    const p = { x: at.x + Math.cos(a) * size * 3, y: at.y + Math.sin(a) * size * 2.4 };
    fx.theatre.add(new Blossom(p, { x: Math.cos(a) * 140, y: Math.sin(a) * 90 - 60 }, size * (0.8 + (i % 3) * 0.15), D), i * 70);
  }
  const hand = document.querySelector('.board .hand-row') ?? tile;
  const h = hand.getBoundingClientRect();
  const c = centre(hand);
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2.2 + Math.PI;
    const p = { x: c.x + Math.cos(a) * (h.width / 2 + 16), y: c.y + Math.sin(a) * (h.height / 2 + 18) };
    fx.burst(p, { count: 2, shape: 'petal', colours: BLOSSOM, speed: [10, 40], life: [0.8, 1.3], size: [3, 5], gravity: 20, drag: 0.5, sway: 20, delay: 200 + (i / steps) * D * 0.55 });
  }
}

/* ---------- Finales ---------- */

/** The banner's sounds: a gong and bells if you won, a sorry slide if you dealt in. */
export function winSounds(f: Extract<Finale, { kind: 'win' }>, ridiculous = false): void {
  if (f.youWon) {
    fx.sfx('gong');
    fx.sfx(f.limit ? 'winLimit' : 'winMine', 120);
  } else if (f.dealtIn) {
    if (!ridiculous) fx.sfx('gongSoft');
    fx.sfx('dealtIn', 250);
  } else {
    fx.sfx('gongSoft');
    fx.sfx('winOther', 150);
  }
  // A limit hand is the rare event: a choir, whoever won it.
  if (f.limit) fx.sfx('choir', 200, { length: 2.8 });
}

/** Darken the edges of the screen (beneath the creatures). */
function vignette(tone: 'dark' | 'crimson', duration: number): () => void {
  const n = fx.node(`fx-vignette ${tone}`, undefined, true);
  const a = fx.animate(n, [{ opacity: 0 }, { opacity: 1 }], { duration, easing: 'ease-out', fill: 'forwards' });
  return () => {
    if (a.playState === 'idle') return;
    fx.animate(n, [{ opacity: 1 }, { opacity: 0 }], { duration: 350 }).finished.finally(() => fx.drop(n)).catch(() => {});
  };
}

interface Board {
  rect: DOMRect;
  c: Point;
}

function board(): Board | null {
  const el = document.querySelector('.board');
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return { rect, c: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } };
}

/**
 * A big dragon circling the table, passing behind it, and roaring at
 * `target` `roarAt` ms in. Returns where its head will be when it roars.
 */
function circleTable(b: Board, target: Element, o: { palette: DragonPalette; duration: number; roarAt: number; trail: string[] | null }): Point {
  // Just inside the board's edge, so the roar at a side seat stays on screen.
  const rx = Math.min(b.rect.width * 0.47, b.c.x - 30, innerWidth - b.c.x - 30);
  const ry = Math.min(b.rect.height * 0.5, b.c.y - 20, innerHeight - b.c.y - 20);
  const w = centre(target);
  const roarAngle = Math.atan2((w.y - b.c.y) / ry, (w.x - b.c.x) / rx);
  const D = o.duration;
  const speed = (Math.PI * 2 * 1.1) / D;
  const u = clamp(Math.min(b.rect.width, b.rect.height) / 250, 1, 2.6);
  const radius = (t: number) => 1 + 1.4 * (1 - ease(t / (D * 0.22))) + 1.6 * ease((t - D * 0.82) / (D * 0.18));
  const path = orbit({ cx: b.c.x, cy: b.c.y, rx, ry, angle: roarAngle, at: o.roarAt, speed, radius });
  const open = (t: number) => ease((t - o.roarAt + 120) / 140) * (1 - ease((t - o.roarAt - 520) / 200));
  let frame = 0;
  fx.theatre.add(
    new DragonActor({
      path,
      duration: D,
      u,
      palette: o.palette,
      segments: 62,
      spacing: (7.5 * u) / (speed * (rx + ry) * 0.5),
      behind: 'canvas',
      jaw: open,
      alpha: (t) => Math.min(1, t / 200, (D - t) / 250),
      onFrame: (head) => {
        if (!o.trail || head.d < -0.15 || frame++ % 2) return;
        fx.burst(head, { count: 2, shape: 'mote', colours: o.trail, speed: [10, 50], life: [0.5, 0.9], size: [1.8, 3.2], drag: 0.3 });
      },
    }),
  );
  return path(o.roarAt);
}

/** Every tile of the winners' hands lights up in turn. */
function lightHands(winners: Element[], except: Element | null, colour: string, step: number): void {
  for (const p of winners) {
    [...p.querySelectorAll('.tile')]
      .filter((t) => t !== except)
      .forEach((t, i) =>
        fx.animate(
          t,
          [
            { transform: 'none', filter: 'brightness(1)' },
            { transform: 'translateY(-5px)', filter: `brightness(1.22) drop-shadow(0 0 6px ${colour})`, offset: 0.4 },
            { transform: 'none', filter: 'brightness(1)' },
          ],
          { duration: 460, delay: i * step, easing: 'ease-out' },
        ),
      );
  }
}

function confettiShower(): void {
  fx.burst({ x: innerWidth / 2, y: -10 }, {
    count: 110,
    shape: 'paper',
    colours: CONFETTI,
    speed: [60, 220],
    angle: Math.PI / 2,
    spread: 0.9,
    life: [2, 3],
    size: [6, 10],
    gravity: 240,
    drag: 0.5,
    sway: 40,
    area: { w: innerWidth, h: 10 },
    stagger: 600,
  });
}

/** A roar: rings of light from the dragon's mouth and a flash. */
function roar(at: Point, colours: string[], ring: string): void {
  fx.ring(at, { colour: ring, size: 260, width: 4, duration: 800 });
  fx.ring(at, { colour: ring, size: 520, width: 3, duration: 1000, delay: 120 });
  fx.burst(at, { count: 46, shape: 'spark', colours, speed: [200, 480], life: [0.4, 0.9], size: [1.6, 3], drag: 0.04 });
  const flash = fx.node('fx-flash');
  fx.animate(flash, [{ opacity: 0 }, { opacity: 0.28, offset: 0.12 }, { opacity: 0 }], { duration: 500 }).finished.finally(() => fx.drop(flash)).catch(() => {});
}

export interface FinaleContext {
  run: Run;
  names: string[];
  /** Time for the finale before the score streams, ms. */
  total: number;
}

/** The Ridiculous finales. Each resolves when done or skipped; the caller restores focus and plays the scores. */
export async function ridiculousFinale(f: Finale, ctx: FinaleContext, restore: (() => void)[]): Promise<void> {
  const b = board();
  if (!b) return;
  if (f.kind === 'exhausted') return silentKingdom(b, ctx, restore);
  if (f.selfDrawn) return phoenixRebirth(f, ctx, restore);
  if (f.dealtIn) return wrathOfTheDragon(b, f, ctx, restore);
  return dragonsAscension(b, f, ctx, restore);
}

type WinFinale = Extract<Finale, { kind: 'win' }>;

function headline(f: WinFinale, names: string[]): string {
  const who = f.winners.map((s) => names[s]).join(' & ');
  if (f.youWon) return f.selfDrawn ? 'Self-drawn win!' : 'You win!';
  if (f.dealtIn) return `${who} wins on your discard`;
  return `${who} ${f.winners.length > 1 ? 'win' : 'wins'}`;
}

async function dragonsAscension(b: Board, f: WinFinale, { run, names, total }: FinaleContext, restore: (() => void)[]): Promise<void> {
  const winners = f.winners.map(seatPanel).filter((p): p is Element => !!p);
  const first = winners[0];
  if (!first) return;
  restore.push(vignette('dark', 500));
  restore.push(fx.focus(winners, { amount: 0.4, duration: 500 }));
  restore.push(fx.camera(first, 1.035, 800));

  const tile = findTile(f.tile, first);
  if (tile) {
    fx.glow(tile, { colour: 'rgb(246 220 138 / 95%)', duration: total - 200, lift: 10, scale: 1.22 });
    fx.ring(centre(tile), { colour: 'var(--gold-300)', size: 160, duration: 800, delay: 100 });
  }
  await run.wait(fx.t(300));
  if (run.cancelled) return;
  lightHands(winners, tile, 'rgb(246 220 138 / 85%)', 40);

  await run.wait(fx.t(100));
  if (run.cancelled) return;
  const D = total - fx.t(500);
  const roarAt = D * 0.6;
  const mouth = circleTable(b, first, { palette: GOLD_DRAGON, duration: D, roarAt, trail: GOLD });
  fx.sfx('whoosh', 0, { length: 1.3, pan: -0.8, panTo: 0.8 });
  await run.wait(roarAt);
  if (run.cancelled) return;
  roar(mouth, ['#ffffff', ...GOLD], 'var(--gold-200)');
  fx.sfx('roar', 0, { length: 1.5 });
  winSounds(f, true);
  fx.banner({ zh: '食糊', en: headline(f, names), tone: 'gold', duration: D - roarAt + fx.t(100) });
  if (f.youWon) confettiShower();
  await run.wait(D - roarAt);
}

async function wrathOfTheDragon(b: Board, f: WinFinale, { run, names, total }: FinaleContext, restore: (() => void)[]): Promise<void> {
  const winners = f.winners.map(seatPanel).filter((p): p is Element => !!p);
  const first = winners[0];
  if (!first) return;
  restore.push(vignette('crimson', 600));
  fx.sfx('impact');
  fx.sfx('rumble', 0, { length: 2.4 });

  // Your discard flares red, and the view closes in on it.
  const yours = document.querySelector(`.board [data-pond="${f.from}"] [data-t="${f.tile}"]`) ?? findTile(f.tile);
  let unzoom = () => {};
  if (yours) {
    unzoom = fx.camera(yours, 1.05, 500);
    fx.glow(yours, { colour: 'rgb(240 80 60 / 95%)', duration: fx.t(1100), lift: 3, scale: 1.25 });
    fx.ring(centre(yours), { colour: 'var(--crimson-500)', size: 130, duration: 700 });
    fx.burst(centre(yours), { count: 16, shape: 'ember', colours: CRIMSON, speed: [40, 140], life: [0.4, 0.9], size: [2, 3.5], drag: 0.2 });
  }
  await run.wait(fx.t(650));
  if (run.cancelled) return;
  unzoom();
  restore.push(fx.focus(winners, { amount: 0.4, duration: 400 }));
  lightHands(winners, null, 'rgb(240 100 60 / 85%)', 35);

  const D = total - fx.t(750);
  const roarAt = D * 0.58;
  const mouth = circleTable(b, first, { palette: CRIMSON_DRAGON, duration: D, roarAt, trail: CRIMSON });
  await run.wait(roarAt);
  if (run.cancelled) return;
  roar(mouth, ['#ffe08a', ...CRIMSON], 'var(--crimson-300)');
  fx.sfx('roarCrimson', 0, { length: 1.7 });
  fx.sfx('fire', 100, { pan: panOf(mouth.x), panTo: panOf(b.c.x) });
  winSounds(f, true);
  // Fire rolls from the winner's side across the table.
  const toCentre = Math.atan2(b.c.y - mouth.y, b.c.x - mouth.x);
  fx.burst(mouth, { count: 70, shape: 'ember', colours: ['#ffe08a', '#ff9a3c', '#f0643f', '#c0272d'], speed: [260, 620], angle: toCentre, spread: 0.55, life: [0.5, 1.1], size: [3, 6], drag: 0.25, stagger: 250 });
  const fire = fx.node('fx-fire', undefined, true);
  const from = mouth.x < b.c.x ? '-60%' : '60%';
  fx.animate(fire, [{ opacity: 0, transform: `translateX(${from})` }, { opacity: 1, offset: 0.3 }, { opacity: 0, transform: `translateX(${from.startsWith('-') ? '60%' : '-60%'})` }], {
    duration: fx.t(1000),
    easing: 'ease-out',
  }).finished.finally(() => fx.drop(fire)).catch(() => {});
  fx.banner({ zh: '食糊', en: headline(f, names), tone: 'crimson', duration: D - roarAt + fx.t(100) });
  await run.wait(D - roarAt);
}

async function phoenixRebirth(f: WinFinale, { run, names, total }: FinaleContext, restore: (() => void)[]): Promise<void> {
  const winners = f.winners.map(seatPanel).filter((p): p is Element => !!p);
  const first = winners[0];
  if (!first) return;
  restore.push(vignette('dark', 500));
  restore.push(fx.focus(winners, { amount: 0.4, duration: 500 }));
  restore.push(fx.camera(first, 1.03, 800));

  // The winning tile floats up in gold; red and gold feathers gather round it.
  const tile = findTile(f.tile, first);
  const tileAt = tile ? centre(tile) : centre(first);
  if (tile) fx.glow(tile, { colour: 'rgb(246 200 90 / 95%)', duration: total - 200, lift: 18, scale: 1.3 });
  fx.burst(tileAt, { count: 18, shape: 'feather', colours: ['#c0272d', '#f0782a', '#f2c35a'], speed: [40, 120], life: [1.2, 1.9], size: [5, 8], gravity: -10, drag: 0.4, sway: 30, delay: fx.t(200) });

  // The phoenix opens its wings behind the hand, then sweeps up and away.
  // Sized to the table, not the winner's panel (side panels are narrow), and
  // kept wholly on the table: wings ~75u each side, crest ~32u up, tail ~110u down.
  const row = first.querySelector('.hand-row, .concealed-row') ?? first;
  const r = row.getBoundingClientRect();
  const tb = board()?.rect ?? r;
  const u = clamp(Math.min(tb.width / 330, tb.height / 260), 0.9, 2.1);
  const home = {
    x: clamp(r.left + r.width / 2, tb.left + 80 * u, tb.right - 80 * u),
    y: clamp(r.top - 10, tb.top + 40 * u, tb.bottom - 110 * u),
  };
  const appear = fx.t(450);
  const D = total - appear;
  const rise = D * 0.48;
  let frame = 0;
  // Strings swell to the banner; the phoenix cries as it spreads its wings.
  fx.sfx('swell', 0, { length: (appear + rise - fx.t(100)) / 1000 });
  fx.sfx('phoenix', appear + 250);
  fx.theatre.add(
    new PhoenixActor({
      duration: D,
      u,
      at: (t) => {
        const up = ease((t - rise) / (D - rise));
        return {
          x: home.x + Math.sin(up * 2.2) * 60,
          y: home.y - up * (home.y + 320),
          scale: 0.55 + 0.45 * ease(t / 600) + up * 0.25,
          tilt: Math.sin(up * 2.2) * 0.25,
        };
      },
      open: (t) => ease(t / 650),
      alpha: (t) => Math.min(1, t / 250),
      onFrame: (p, t) => {
        if (t < rise || frame++ % 2) return;
        fx.burst({ x: p.x, y: p.y + 30 }, { count: 3, shape: 'ember', colours: ['#ffe08a', '#ff9a3c', '#f0643f'], speed: [20, 80], angle: Math.PI / 2, spread: 0.6, life: [0.5, 0.9], size: [2.5, 4.5], drag: 0.3 });
        if (frame % 6 === 1) fx.burst({ x: p.x, y: p.y + 20 }, { count: 1, shape: 'feather', colours: ['#c0272d', '#f2c35a'], speed: [20, 60], life: [1.2, 1.8], size: [5, 7], gravity: 30, drag: 0.4, sway: 30 });
      },
    }),
    appear,
  );

  await run.wait(appear + rise - fx.t(100));
  if (run.cancelled) return;
  fx.banner({ zh: '自摸', en: headline(f, names), tone: 'gold', duration: total - appear - rise + fx.t(100) });
  winSounds(f, true);
  if (f.youWon) confettiShower();
  await run.wait(total - appear - rise + fx.t(100));
}

async function silentKingdom(b: Board, { run, total }: FinaleContext, restore: (() => void)[]): Promise<void> {
  restore.push(vignette('dark', 700));
  restore.push(fx.focus([], { amount: 0.45, duration: 700 }));
  fx.sfx('wind', 0, { length: total / 1000 + 0.5 });

  // Pale clouds drift across, slowly.
  for (let i = 0; i < 3; i++) {
    const y = b.rect.top + b.rect.height * (0.25 + i * 0.22);
    const w = b.rect.width * (0.22 + (i % 2) * 0.08);
    const c = cloud({ x: b.c.x, y }, w, i % 2 === 1, 'mist');
    const dir = i % 2 ? -1 : 1;
    fx.animate(c, [{ transform: `translate(-50%, -50%) translateX(${-dir * b.rect.width * 0.55}px)`, opacity: 0 }, { opacity: 0.85, offset: 0.3 }, { opacity: 0.85, offset: 0.7 }, { transform: `translate(-50%, -50%) translateX(${dir * b.rect.width * 0.35}px)`, opacity: 0 }], {
      duration: total,
      delay: i * 120,
      fill: 'backwards',
    }).finished.finally(() => fx.drop(c)).catch(() => {});
  }

  // A distant palace rises out of the mist above the table.
  const palace = fx.node('fx-palace', { x: b.c.x, y: b.rect.top + b.rect.height * 0.28 });
  palace.style.width = `${Math.min(b.rect.width * 0.8, 760)}px`;
  palace.innerHTML = `<svg viewBox="0 0 600 200" preserveAspectRatio="xMidYMax meet">
    <defs><linearGradient id="fx-palace-mist" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.35" stop-color="currentColor" stop-opacity="1"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
    </linearGradient></defs>
    <path fill="url(#fx-palace-mist)" d="${[
      pagoda(62, 196, 0.85, 5),
      hall(150, 196, 1.5),
      hall(300, 196, 3),
      hall(450, 196, 1.5),
      pagoda(538, 196, 0.85, 5),
      'M20,196 h560 v4 h-560 Z',
    ].join(' ')}"/></svg>`;
  fx.animate(palace, [{ opacity: 0, transform: 'translate(-50%, -50%) translateY(18px)' }, { opacity: 0.85, transform: 'translate(-50%, -50%)', offset: 0.45 }, { opacity: 0.85, offset: 0.8 }, { opacity: 0, transform: 'translate(-50%, -50%) translateY(-6px)' }], {
    duration: total,
    easing: 'ease-out',
  }).finished.finally(() => fx.drop(palace)).catch(() => {});

  await run.wait(fx.t(500));
  if (run.cancelled) return;
  fx.banner({ zh: '流局', en: 'Drawn hand', tone: 'quiet', duration: total - fx.t(500) });
  // A temple bell, far off.
  fx.sfx('templeBell');
  await run.wait(total - fx.t(500));
}
