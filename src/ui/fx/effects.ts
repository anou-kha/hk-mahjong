/**
 * What each cue looks like. Small cues play alongside the game; finales play
 * once a hand is over and only hold back the result window, never the game.
 * Ridiculous Mode adds to these in later stages through the same entry points.
 */

import type { Seat, Wind } from '../../engine';
import { WIND_CHARS, WIND_NAMES } from '../format';
import { currentMotion } from '../motion/motion';
import { RIDICULOUS_SCORES, type Finale, type FxCue } from './cues';
import { loadRidiculous, ridiculousNow, type RidiculousPack } from './lazyRidiculous';
import { BLOSSOM, centre, CONFETTI, CRIMSON, findTile, fx, GOLD, seatPanel } from './stage';
import { winSounds } from './winSounds';

/** Play a small cue. Runs after the DOM shows the event. */
export function playCue(cue: FxCue): void {
  const m = currentMotion();
  if (m.level === 'off') return;
  const r = m.ridiculous ? ridiculousNow() : null;
  switch (cue.kind) {
    case 'draw': {
      // Only your own draws can be seen.
      const tile = r && document.querySelector(`.board .hand-row .drawn-gap [data-t="${cue.tile}"]`);
      if (tile) r.cloudArrival(tile);
      break;
    }
    case 'discard': {
      const tile = r && document.querySelector(`.board [data-pond="${cue.seat}"] [data-t="${cue.tile}"]`);
      if (tile) r.jadeImpact(tile);
      break;
    }
    case 'meld':
      meldTogether(cue, m.level === 'full', r);
      break;
    case 'flower':
      if (m.level === 'full') flowerGlow(cue.seat, cue.tile, r);
      break;
    default:
      break;
  }
}

/** The new meld's tiles slide together; a claimed tile flies over from its pond. */
function meldTogether(cue: Extract<FxCue, { kind: 'meld' }>, full: boolean, r: RidiculousPack | null): void {
  const panel = seatPanel(cue.seat);
  if (!panel) return;
  const melds = [...panel.querySelectorAll('.meld')];
  const meld =
    cue.tile !== null
      ? melds.find((m) => m.querySelector(`[data-t="${cue.tile}"]`))
      : (melds.find((m) => m.querySelector(`[data-k="${cue.tileKind}"]`) && m.children.length === 4) ?? melds[melds.length - 1]);
  if (!meld) return;
  const tiles = [...meld.querySelectorAll('.tile')];
  const mid = (tiles.length - 1) / 2;

  // The claimed tile, still showing (faded) in the discarder's pond.
  const claimed = cue.tile !== null ? meld.querySelector(`[data-t="${cue.tile}"]`) : null;
  const source = cue.tile !== null && cue.from !== null ? document.querySelector(`.board [data-pond="${cue.from}"] [data-t="${cue.tile}"]`) : null;

  tiles.forEach((t, i) => {
    if (t === claimed && source) {
      const a = source.getBoundingClientRect();
      const b = t.getBoundingClientRect();
      const dx = a.left + a.width / 2 - (b.left + b.width / 2);
      const dy = a.top + a.height / 2 - (b.top + b.height / 2);
      const s = Math.max(0.6, Math.min(1.8, a.width / Math.max(1, b.width)));
      fx.animate(
        t,
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0.7 },
          { transform: 'translate(0, -6px) scale(1.08)', opacity: 1, offset: 0.75 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      );
      return;
    }
    const spread = (i - mid) * 9;
    fx.animate(
      t,
      [
        { transform: `translate(${spread}px, -7px) rotate(${(i - mid) * 3}deg)`, opacity: 0.4 },
        { transform: 'translate(0, 1px)', opacity: 1, offset: 0.8 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 300, delay: 60 + i * 25, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)', fill: 'backwards' },
    );
  });

  if (r) {
    // Wait for a claimed tile to finish flying in before the big moves.
    if (cue.meld === 'kong') r.kongWrath(meld, claimed && source ? 420 : 200);
    else if (cue.meld === 'pung') r.pungDragon(meld);
    else r.jadeResonance(meld);
  } else if (full && cue.meld === 'kong') {
    const at = centre(meld);
    fx.ring(at, { colour: 'var(--gold-300)', size: Math.max(90, meld.getBoundingClientRect().width * 1.6), duration: 700, delay: 280 });
    fx.burst(at, { count: 14, shape: 'spark', colours: GOLD, speed: [120, 260], life: [0.35, 0.7], size: [1.5, 2.5], drag: 0.05 });
  }
}

/** A flower drawn during play glows, and a few petals drift off it. */
function flowerGlow(seat: Seat, tile: number, r: RidiculousPack | null): void {
  const panel = seatPanel(seat);
  const el = findTile(tile, panel);
  if (!el) return;
  fx.glow(el, { colour: 'rgb(247 168 196 / 90%)', duration: 1100, lift: 3, scale: 1.12 });
  // Your own flowers get the full Spring of the Four Seasons.
  if (r && panel?.classList.contains('me')) {
    r.springOfSeasons(el);
    return;
  }
  fx.burst(centre(el), {
    count: r ? 28 : 9,
    shape: 'petal',
    colours: BLOSSOM,
    speed: [30, 80],
    angle: -Math.PI / 2,
    spread: Math.PI * 0.8,
    life: [1.2, 1.8],
    size: [3, 5],
    gravity: 30,
    drag: 0.6,
    sway: 25,
  });
}

/** A quiet card at the start of each hand: the round and the hand number. */
export function handStart(o: { wind: Wind; hand: number; newRound: boolean }): void {
  const m = currentMotion();
  if (m.level !== 'full') return;
  if (m.ridiculous) {
    // The seal can wait a moment for Ridiculous Mode's effects to arrive.
    const r = ridiculousNow();
    if (r) r.sealStamp(o);
    else
      loadRidiculous().then(
        (p) => p.sealStamp(o),
        () => {},
      );
    return;
  }
  fx.banner({
    zh: `${WIND_CHARS[o.wind]}風圈`,
    en: o.newRound ? `The ${WIND_NAMES[o.wind]} round begins` : `${WIND_NAMES[o.wind]} round · Hand ${o.hand}`,
    tone: 'quiet',
    small: true,
    high: true,
    duration: fx.t(1500),
  });
}

/**
 * The end of a hand. Resolves when it's done (or skipped); the result window
 * waits for it. Normal mode stays restrained: light, focus and lettering.
 */
export async function playFinale(f: Finale, names: string[], total: number): Promise<void> {
  const run = fx.begin();
  const restore: (() => void)[] = [];
  try {
    // Ridiculous Mode's creatures (if they can be fetched; otherwise the Normal finale).
    const r = currentMotion().ridiculous ? await loadRidiculous().catch(() => null) : null;
    if (run.cancelled) return;
    if (r) {
      // The creatures, then the points flowing between seats.
      const streamTime = f.kind === 'win' ? RIDICULOUS_SCORES : 0;
      await r.ridiculousFinale(f, { run, names, total: total - streamTime }, restore);
      if (f.kind === 'win' && !run.cancelled) {
        restore.splice(0).forEach((u) => u());
        r.scoreStreams(f.deltas);
        await run.wait(streamTime);
      }
      return;
    }
    if (f.kind === 'exhausted') {
      restore.push(fx.focus([], { amount: 0.55, duration: fx.t(600) }));
      const mist = fx.node('fx-mist');
      fx.animate(
        mist,
        [
          { transform: 'translateX(-30%)', opacity: 0 },
          { opacity: 1, offset: 0.3 },
          { opacity: 1, offset: 0.7 },
          { transform: 'translateX(30%)', opacity: 0 },
        ],
        { duration: total, easing: 'linear' },
      ).finished.finally(() => fx.drop(mist)).catch(() => {});
      fx.sfx('wind', 0, { length: total / 1000 });
      await run.wait(fx.t(250));
      fx.sfx('exhausted');
      fx.banner({ zh: '流局', en: 'Drawn hand', tone: 'quiet', duration: total - fx.t(250) });
      await run.wait(total - fx.t(250));
      return;
    }

    const winners = f.winners.map(seatPanel).filter((p): p is Element => !!p);
    const first = winners[0] ?? null;
    let step = 0;

    // A self-drawn win swells up to its banner.
    if (f.selfDrawn) fx.sfx('swell', 0, { length: fx.t(550) / 1000 });

    // You dealt in: your discard flashes red before the winner lights up.
    if (f.dealtIn) {
      fx.sfx('impact');
      fx.sfx('rumble', 0, { length: Math.min(2.2, total / 1000) });
      const yours = document.querySelector(`.board [data-pond="${f.from}"] [data-t="${f.tile}"]`) ?? findTile(f.tile);
      if (yours) {
        const at = centre(yours);
        fx.glow(yours, { colour: 'rgb(240 80 60 / 95%)', duration: fx.t(900), lift: 2, scale: 1.15 });
        fx.ring(at, { colour: 'var(--crimson-500)', size: 120, duration: fx.t(700) });
        fx.burst(at, { count: 12, shape: 'ember', colours: CRIMSON, speed: [40, 120], life: [0.4, 0.8], size: [2, 3.5], drag: 0.2 });
      }
      step = fx.t(500);
      await run.wait(step);
      if (run.cancelled) return;
    }

    restore.push(fx.focus(winners, { amount: 0.45, duration: fx.t(500) }));

    // The winning tile rises and shines.
    const tile = findTile(f.tile, first);
    if (tile) {
      const at = centre(tile);
      fx.glow(tile, { colour: 'rgb(246 220 138 / 95%)', duration: total - step - fx.t(200), lift: 8, scale: 1.18 });
      fx.ring(at, { colour: 'var(--gold-300)', size: 150, duration: fx.t(800), delay: fx.t(120) });
      fx.burst(at, { count: 22, shape: 'spark', colours: GOLD, speed: [140, 320], life: [0.4, 0.9], size: [1.5, 2.8], drag: 0.04 });
    }

    // Then the rest of the winning hand lights up, tile by tile.
    await run.wait(fx.t(300));
    if (run.cancelled) return;
    for (const p of winners) {
      const tiles = [...p.querySelectorAll('.tile')].filter((t) => t !== tile);
      tiles.forEach((t, i) =>
        fx.animate(
          t,
          [
            { transform: 'none', filter: 'brightness(1)' },
            { transform: 'translateY(-4px)', filter: 'brightness(1.18) drop-shadow(0 0 5px rgb(246 220 138 / 80%))', offset: 0.4 },
            { transform: 'none', filter: 'brightness(1)' },
          ],
          { duration: fx.t(420), delay: fx.t(i * 35), easing: 'ease-out' },
        ),
      );
    }

    await run.wait(fx.t(250));
    if (run.cancelled) return;
    const who = f.winners.map((s) => names[s]).join(' & ');
    const remaining = Math.max(fx.t(700), total - step - fx.t(550));
    winSounds(f);
    fx.banner({
      zh: f.selfDrawn ? '自摸' : '食糊',
      en: f.youWon ? (f.selfDrawn ? 'Self-drawn win!' : 'You win!') : f.dealtIn ? `${who} wins on your discard` : `${who} ${f.winners.length > 1 ? 'win' : 'wins'}`,
      tone: f.dealtIn ? 'crimson' : 'gold',
      duration: remaining,
    });
    if (f.youWon) {
      fx.burst({ x: innerWidth / 2, y: -10 }, {
        count: 90,
        shape: 'paper',
        colours: CONFETTI,
        speed: [60, 220],
        angle: Math.PI / 2,
        spread: 0.9,
        life: [1.8, 2.8],
        size: [6, 10],
        gravity: 260,
        drag: 0.5,
        sway: 40,
        area: { w: innerWidth, h: 10 },
        stagger: 500,
      });
    }
    await run.wait(remaining);
  } finally {
    restore.forEach((r) => r());
    fx.end(run);
  }
}
