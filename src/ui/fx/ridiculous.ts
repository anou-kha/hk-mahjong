/**
 * Ridiculous Mode's everyday effects: a golden cloud bringing your tile, a
 * jade shockwave where discards land, gold lightning on kongs, a seal for each
 * new hand and gold trails between seats. Each takes points or elements, so
 * they can be tried out on their own (see the #tiles page).
 */

import { XIANGYUN } from '../art/cloud';
import { WIND_CHARS, WIND_NAMES } from '../format';
import type { Wind } from '../../engine';
import { quality } from './quality';
import { centre, fx, GOLD, JADE, type Point } from './stage';

const SVG = 'http://www.w3.org/2000/svg';

const goldCloud = (at: Point, width: number, flip = false) => cloud(at, width, flip, 'gold');

/** An auspicious cloud, `width` px wide, centred on `at`: gold, or pale mist. */
export function cloud(at: Point, width: number, flip: boolean, tone: 'gold' | 'mist'): HTMLElement {
  const n = fx.node(`fx-cloud ${tone}`, at, tone === 'mist');
  const [top, mid, bottom, line] = tone === 'gold' ? ['#fff6d6', '#f3d488', '#d9a441', '#a8742a'] : ['#f4f1ea', '#e2ddd0', '#c9c3b4', '#a39d8c'];
  n.style.width = `${width}px`;
  n.style.height = `${width * 0.45}px`;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 200 90');
  svg.innerHTML = `
    <defs><linearGradient id="fx-cloud-${tone}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${top}"/><stop offset="0.55" stop-color="${mid}"/><stop offset="1" stop-color="${bottom}"/>
    </linearGradient></defs>
    <g transform="${flip ? 'translate(200 0) scale(-1 1)' : ''}" fill="none" stroke="${line}" stroke-width="2.4" stroke-linecap="round">
      <path d="${XIANGYUN.outline}" fill="url(#fx-cloud-${tone})"/>
      <path d="${XIANGYUN.curls}"/><path d="${XIANGYUN.tail}"/><path d="${XIANGYUN.tail2}"/>
    </g>`;
  n.appendChild(svg);
  return n;
}

/** Your drawn tile arrives on a golden cloud (the tile's own entrance is CSS). */
export function cloudArrival(tile: Element): void {
  // Measure the slot, not the tile: the tile is mid-entrance (transformed).
  const r = (tile.parentElement?.classList.contains('drawn-gap') ? tile.parentElement : tile).getBoundingClientRect();
  const at = { x: r.left + r.width / 2, y: r.top + r.height * 0.22 };
  const w = Math.max(80, r.width * 3);
  const cloud = goldCloud(at, w);
  fx.sfx('chime', 150);
  fx.animate(
    cloud,
    [
      { transform: 'translate(-50%, -50%) translate(90px, -70px) scale(0.6)', opacity: 0, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
      { transform: 'translate(-50%, -50%) translate(0, -6px) scale(1)', opacity: 1, offset: 0.35 },
      { transform: 'translate(-50%, -50%) translate(0, -2px) scale(1)', opacity: 0.95, offset: 0.6 },
      { transform: 'translate(-50%, -50%) translate(-50px, -46px) scale(1.15)', opacity: 0 },
    ],
    { duration: 950 },
  ).finished.finally(() => fx.drop(cloud)).catch(() => {});
  fx.burst(
    { x: at.x, y: r.bottom },
    { count: 12, shape: 'mote', colours: GOLD, speed: [30, 110], angle: -Math.PI / 2, spread: 1.2, life: [0.5, 0.9], size: [1.5, 2.6], drag: 0.2, delay: 480 },
  );
}

/** A jade shockwave where a discard lands (after its flight). */
export function jadeImpact(tile: Element, delay = 300): void {
  // Measure on landing: until then the tile is still flying in.
  fx.after(delay, () => {
    const at = centre(tile);
    const size = Math.max(90, tile.getBoundingClientRect().width * 3.2);
    fx.ring(at, { colour: '#5fd3a4', size, width: 2.5, duration: 650 });
    fx.ring(at, { colour: '#c9f2df', size: size * 0.55, width: 1.5, duration: 500, delay: 60 });
    fx.burst(at, { count: 10, shape: 'spark', colours: JADE, speed: [90, 210], life: [0.3, 0.6], size: [1.2, 2], drag: 0.05 });
  });
}

/** A jade burst around a new pung or chow. */
export function jadeResonance(meld: Element): void {
  const at = centre(meld);
  const size = Math.max(120, meld.getBoundingClientRect().width * 1.9);
  fx.ring(at, { colour: '#5fd3a4', size, width: 3, duration: 750, delay: 220 });
  fx.sfx('jade', 220);
  fx.burst(at, { count: 22, shape: 'spark', colours: JADE, speed: [120, 280], life: [0.4, 0.8], size: [1.5, 2.5], drag: 0.05, delay: 220 });
}

/** Jagged lightning from `from` to `to`, by midpoint displacement. */
function boltPath(from: Point, to: Point, roughness: number): string {
  let pts: Point[] = [from, to];
  for (let level = 0; level < 5; level++) {
    const next: Point[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const off = (Math.random() - 0.5) * len * roughness;
      // Push the midpoint sideways, perpendicular to the segment.
      next.push({ x: (a.x + b.x) / 2 + (-(b.y - a.y) / len) * off, y: (a.y + b.y) / 2 + ((b.x - a.x) / len) * off }, b);
    }
    pts = next;
  }
  return 'M' + pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L');
}

/** Gold lightning strikes `target`: two forks, a flash and a jolt of the table. */
export function lightning(target: Element): void {
  fx.sfx('thunder');
  const to = centre(target);
  const n = fx.node('fx-bolt');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`);
  const sky = (dx: number) => ({ x: to.x + dx, y: Math.max(0, to.y - innerHeight * 0.75) });
  svg.innerHTML = [boltPath(sky(-40), to, 0.35), boltPath(sky(70), to, 0.4)]
    .map((d, i) => `<path d="${d}" class="${i ? 'fork' : ''}"/>`)
    .join('');
  n.appendChild(svg);
  fx.animate(n, [{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0.25, offset: 0.25 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], {
    duration: 420,
    easing: 'linear',
  }).finished.finally(() => fx.drop(n)).catch(() => {});

  const flash = fx.node('fx-flash');
  fx.animate(flash, [{ opacity: 0 }, { opacity: 0.32, offset: 0.1 }, { opacity: 0 }], { duration: 380 })
    .finished.finally(() => fx.drop(flash))
    .catch(() => {});

  const table = document.querySelector('.board .table');
  if (table)
    fx.animate(
      table,
      [
        { transform: 'none' },
        { transform: 'translate(3px, -2px)' },
        { transform: 'translate(-3px, 2px)' },
        { transform: 'translate(2px, 1px)' },
        { transform: 'none' },
      ],
      { duration: 260, delay: 60 },
    );
  fx.ring(to, { colour: 'var(--gold-200)', size: 200, width: 3, duration: 700, delay: 60 });
  fx.burst(to, { count: 30, shape: 'spark', colours: ['#ffffff', ...GOLD], speed: [160, 380], life: [0.35, 0.8], size: [1.5, 3], drag: 0.04, delay: 40 });
}

/** A stream of gold motes from one point to another, like a comet's tail. */
export function trail(
  from: Point,
  to: Point,
  o: { count?: number; duration?: number; delay?: number; colours?: string[]; size?: [number, number]; per?: number } = {},
): void {
  const steps = o.count ?? 12;
  const duration = o.duration ?? 320;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // A gentle arc rather than a straight line.
    const lift = Math.sin(t * Math.PI) * Math.min(60, Math.hypot(to.x - from.x, to.y - from.y) * 0.18);
    const p = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - lift };
    fx.burst(p, {
      count: o.per ?? 2,
      shape: 'mote',
      colours: o.colours ?? GOLD,
      speed: [5, 30],
      life: [0.35, 0.6],
      size: o.size ?? [1.6, 2.8],
      drag: 0.2,
      delay: (o.delay ?? 0) + t * duration,
    });
  }
}

/** The turn passes: a small gold trail from the centre to the new player's side. */
export function turnTrail(seat: number): void {
  // Every turn: the first thing to go on a struggling device.
  if (!quality.detail.turnTrail) return;
  const dial = document.querySelector('.board .turn-dial');
  const pond = document.querySelector(`.board [data-pond="${seat}"]`);
  if (!dial || !pond) return;
  const a = centre(dial);
  const r = pond.getBoundingClientRect();
  // Aim at the near edge of their discard area, not its middle.
  const b = { x: Math.min(Math.max(a.x, r.left + 20), r.right - 20), y: Math.min(Math.max(a.y, r.top + 20), r.bottom - 20) };
  trail(a, b, { count: 8, duration: 220 });
}

/** A new hand: a crimson seal stamps down, golden clouds part around it. */
export function sealStamp(o: { wind: Wind; hand: number; newRound: boolean }): void {
  const table = document.querySelector('.board .table');
  const r = table?.getBoundingClientRect();
  const at = r ? { x: r.left + r.width / 2, y: r.top + r.height * 0.2 } : { x: innerWidth / 2, y: innerHeight * 0.3 };
  const size = Math.min(96, Math.max(60, (r?.width ?? 400) * 0.1));
  const total = fx.t(1900);

  for (const side of [-1, 1]) {
    const c = goldCloud(at, size * 1.7, side < 0);
    fx.animate(
      c,
      [
        { transform: 'translate(-50%, -50%) scale(0.5)', opacity: 0, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        { transform: `translate(-50%, -50%) translate(${side * size * 0.95}px, ${size * 0.15}px) scale(1)`, opacity: 1, offset: 0.3 },
        { transform: `translate(-50%, -50%) translate(${side * size * 1.15}px, ${size * 0.1}px) scale(1)`, opacity: 0.95, offset: 0.78 },
        { transform: `translate(-50%, -50%) translate(${side * size * 1.6}px, 0) scale(1.1)`, opacity: 0 },
      ],
      { duration: total, delay: fx.t(150), fill: 'backwards' },
    ).finished.finally(() => fx.drop(c)).catch(() => {});
  }

  const seal = fx.node('fx-seal', at);
  seal.style.width = seal.style.height = `${size}px`;
  seal.style.fontSize = `${size * 0.62}px`;
  const ch = document.createElement('span');
  ch.lang = 'zh-Hant';
  ch.textContent = WIND_CHARS[o.wind];
  const caption = document.createElement('span');
  caption.className = 'fx-seal-caption';
  caption.textContent = o.newRound ? `The ${WIND_NAMES[o.wind]} round begins` : `${WIND_NAMES[o.wind]} round · Hand ${o.hand}`;
  seal.append(ch, caption);
  fx.animate(
    seal,
    [
      { transform: 'translate(-50%, -50%) scale(2.6) rotate(-16deg)', opacity: 0, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
      { transform: 'translate(-50%, -50%) scale(0.93) rotate(-5deg)', opacity: 1, offset: 0.16, easing: 'ease-out' },
      { transform: 'translate(-50%, -50%) scale(1) rotate(-5deg)', opacity: 1, offset: 0.24 },
      { transform: 'translate(-50%, -50%) scale(1) rotate(-5deg)', opacity: 1, offset: 0.85, easing: 'ease-in' },
      { transform: 'translate(-50%, -50%) scale(1.05) rotate(-5deg)', opacity: 0 },
    ],
    { duration: total },
  ).finished.finally(() => fx.drop(seal)).catch(() => {});
  const impact = Math.round(total * 0.16);
  fx.sfx('stamp', fx.t(150) + impact);
  fx.ring(at, { colour: 'var(--gold-300)', size: size * 2.6, width: 3, duration: 650, delay: impact });
  fx.burst(at, { count: 18, shape: 'mote', colours: GOLD, speed: [60, 200], life: [0.5, 1], size: [1.5, 3], drag: 0.1, delay: impact });
}

/**
 * The points change hands: gold flows from each payer's score to each
 * winner's, and the winners' totals flare. Returns how long it takes.
 */
export function scoreStreams(deltas: number[], delay = 0): number {
  const score = (s: number) => document.querySelector(`.board [data-seat="${s}"] .seat-score`);
  const payers = deltas.map((d, s) => (d < 0 ? s : -1)).filter((s) => s >= 0);
  const gainers = deltas.map((d, s) => (d > 0 ? s : -1)).filter((s) => s >= 0);
  if (!payers.length || !gainers.length) return 0;
  const flight = 520;
  for (const g of gainers) {
    const to = score(g);
    if (!to) continue;
    payers.forEach((p, i) => {
      const from = score(p);
      if (from) trail(centre(from), centre(to), { count: 20, per: 3, size: [2, 3.4], duration: flight, delay: delay + i * 90 });
    });
    const land = delay + flight + (payers.length - 1) * 90;
    fx.sfx('twinkle', land);
    fx.animate(
      to,
      [
        { transform: 'none', textShadow: '0 0 0 transparent' },
        { transform: 'scale(1.45)', textShadow: '0 0 14px rgb(246 220 138 / 95%)', offset: 0.3 },
        { transform: 'none', textShadow: '0 0 0 transparent' },
      ],
      { duration: 600, delay: land },
    );
    fx.burst(centre(to), { count: 16, shape: 'spark', colours: GOLD, speed: [80, 200], life: [0.3, 0.6], size: [1.2, 2.2], drag: 0.05, delay: land });
  }
  return flight + (payers.length - 1) * 90 + 400;
}
