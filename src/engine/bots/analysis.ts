/**
 * Hand and table analysis shared by the Medium and Hard bots (and, later, the
 * practice hints). Everything works from a PlayerView, so it only uses
 * information the player is entitled to.
 */

import { faanPoints } from '../payouts';
import { scoreHand } from '../scoring';
import type { Settings } from '../settings';
import { acceptance, shanten } from '../shanten';
import {
  bonusNumber,
  isDragon,
  isFlower,
  isHonor,
  isSeason,
  isWind,
  kindOf,
  NUM_PLAYABLE_KINDS,
  rankOf,
  suitIndex,
  windKind,
  type TileId,
  type TileKind,
} from '../tiles';
import type { Meld, Seat, WinContext } from '../types';
import type { PlayerView } from '../view';

// ---------------------------------------------------------------------------
// Context

export interface HandContext {
  seat: Seat;
  seatWind: number;
  prevailingWind: number;
  settings: Settings;
  /** Live tiles left in the wall. */
  wallRemaining: number;
  /** Copies of each kind this player can see (own hand, all melds, discards). */
  visible: number[];
  bonus: TileId[];
}

export function visibleCounts(view: PlayerView): number[] {
  const v = new Array<number>(NUM_PLAYABLE_KINDS).fill(0);
  const add = (t: TileId) => {
    const k = kindOf(t);
    if (k < NUM_PLAYABLE_KINDS) v[k]++;
  };
  (view.players[view.seat].concealed ?? []).forEach(add);
  for (const p of view.players) {
    p.melds.forEach((m) => m.tiles.forEach(add));
    p.discards.filter((d) => d.claimedBy === undefined).forEach((d) => add(d.tile));
  }
  return v;
}

export function contextFromView(view: PlayerView): HandContext {
  const me = view.players[view.seat];
  return {
    seat: view.seat,
    seatWind: me.seatWind,
    prevailingWind: view.prevailingWind,
    settings: view.settings,
    wallRemaining: view.wallRemaining,
    visible: visibleCounts(view),
    bonus: me.bonus,
  };
}

/** A meld built from kinds, for evaluating hypothetical claims. */
export function hypotheticalMeld(type: Meld['type'], kind: TileKind, concealed = false): Meld {
  const kinds = type === 'chow' ? [kind, kind + 1, kind + 2] : Array(type === 'kong' ? 4 : 3).fill(kind);
  return { type, kind, concealed, tiles: kinds.map((k, i) => k * 4 + (type === 'chow' ? 0 : i)) };
}

// ---------------------------------------------------------------------------
// Faan

/** Kinds whose pung scores for this player, with the faan each is worth. */
export function valuableHonours(seatWind: number, prevailingWind: number): Map<TileKind, number> {
  const m = new Map<TileKind, number>([
    [31, 1],
    [32, 1],
    [33, 1],
  ]);
  const seat = windKind(seatWind);
  const prev = windKind(prevailingWind);
  m.set(seat, 1);
  m.set(prev, (m.get(prev) ?? 0) + 1);
  return m;
}

export function flowerFaan(bonus: readonly TileId[], seatWind: number): number {
  if (!bonus.length) return 1;
  const kinds = bonus.map(kindOf);
  const own = seatWind + 1;
  let f = 0;
  const flowers = kinds.filter(isFlower);
  const seasons = kinds.filter(isSeason);
  f += flowers.length === 4 ? 2 : flowers.some((k) => bonusNumber(k) === own) ? 1 : 0;
  f += seasons.length === 4 ? 2 : seasons.some((k) => bonusNumber(k) === own) ? 1 : 0;
  return f;
}

/** The estimate split by plan, so hints can say what a discard keeps or gives up. */
export interface FaanParts {
  /** Flowers, concealment and the chance of a self-draw. */
  fixed: number;
  /** Scoring honour pungs (dragons, seat and prevailing wind), made or pairs. */
  honours: number;
  /** All three dragons at pair level or better. */
  dragons: number;
  /** Best one-suit plan, and its suit (-1 if none). */
  flush: number;
  flushSuit: number;
  allPungs: number;
  common: number;
}

export function estimateFaanParts(counts: readonly number[], melds: readonly Meld[], ctx: HandContext): FaanParts {
  let fixed = flowerFaan(ctx.bonus, ctx.seatWind);
  const concealed = melds.every((m) => m.concealed);
  if (concealed) fixed += 1;
  fixed += 0.35; // chance of a self-draw

  // Honour pungs.
  let honours = 0;
  let dragonGroups = 0;
  for (const [k, w] of valuableHonours(ctx.seatWind, ctx.prevailingWind)) {
    const have = counts[k] + (melds.some((m) => m.type !== 'chow' && m.kind === k) ? 3 : 0);
    if (have >= 3) honours += w;
    else if (have === 2) {
      const unseen = 4 - ctx.visible[k];
      if (unseen > 0) honours += w * (unseen >= 2 ? 0.5 : 0.3);
    }
    if (isDragon(k) && have >= 2) dragonGroups++;
  }
  const dragons = dragonGroups === 3 ? 1.5 : 0;

  // One-suit plans.
  const suitTiles = [0, 0, 0];
  let honourTiles = 0;
  for (let k = 0; k < NUM_PLAYABLE_KINDS; k++) {
    if (isHonor(k)) honourTiles += counts[k];
    else suitTiles[suitIndex(k)] += counts[k];
  }
  const meldSuits = new Set<number>();
  let honourMelds = 0;
  for (const m of melds) {
    if (isHonor(m.kind)) {
      honourMelds++;
      honourTiles += 3;
    } else {
      meldSuits.add(suitIndex(m.kind));
      suitTiles[suitIndex(m.kind)] += 3;
    }
  }
  const pOff = (off: number) => (off === 0 ? 1 : off <= 1 ? 0.55 : off <= 3 ? 0.28 : off <= 5 ? 0.08 : 0);
  let flush = 0;
  let flushSuit = -1;
  const totalSuited = suitTiles[0] + suitTiles[1] + suitTiles[2];
  for (let su = 0; su < 3; su++) {
    if ([...meldSuits].some((x) => x !== su)) continue;
    const off = totalSuited - suitTiles[su];
    const mixed = 3 * pOff(off);
    const pure = honourMelds ? 0 : 7 * pOff(off + honourTiles) * 0.8;
    const v = Math.max(mixed, pure);
    if (v > flush) {
      flush = v;
      flushSuit = su;
    }
  }

  // All pungs / common hand.
  let allPungs = 0;
  let common = 0;
  if (!melds.some((m) => m.type === 'chow')) {
    let groups = melds.length;
    for (let k = 0; k < NUM_PLAYABLE_KINDS; k++) if (counts[k] >= 2) groups++;
    allPungs = 3 * (groups >= 5 ? 0.5 : groups === 4 ? 0.22 : groups === 3 ? 0.06 : 0);
  } else if (melds.every((m) => m.type === 'chow')) {
    common = 0.25; // common hand possible
  }
  return { fixed, honours, dragons, flush, flushSuit, allPungs, common };
}

/**
 * Rough expected faan if this hand is completed, from the plans it supports:
 * honour pungs, one-suit hands, all pungs, concealment and flowers.
 */
export function estimateFaan(counts: readonly number[], melds: readonly Meld[], ctx: HandContext): number {
  const p = estimateFaanParts(counts, melds, ctx);
  return p.fixed + p.honours + p.dragons + p.flush + p.allPungs + p.common;
}

/** Points for a (possibly fractional) faan estimate, discounted below the minimum. */
export function valueOfFaan(faan: number, settings: Settings): number {
  const f = Math.min(faan, settings.faanCap);
  const lo = Math.floor(f);
  const pts = faanPoints(lo, settings.payoutScheme) + (f - lo) * (faanPoints(lo + 1, settings.payoutScheme) - faanPoints(lo, settings.payoutScheme));
  if (faan >= settings.minFaan) return pts;
  return faanPoints(settings.minFaan, settings.payoutScheme) * 0.45 ** (settings.minFaan - faan);
}

// ---------------------------------------------------------------------------
// Hand evaluation

export interface WaitInfo {
  kind: TileKind;
  unseen: number;
  /** Faan if won on a discard / by self-draw (null = not a win at all). */
  discardFaan: number;
  selfDrawFaan: number;
}

export interface HandEval {
  shanten: number;
  /** Unseen improving tiles (at tenpai: only tiles that can actually win). */
  ukeire: number;
  kinds: TileKind[];
  faan: number;
  waits: WaitInfo[];
  /** At tenpai: sum over winnable waits of (chances x points); 0 otherwise. */
  waitValue: number;
  /** Rough expected points from this hand. */
  equity: number;
}

/** Chance the hand is still going after each of my draws (someone else may win). */
const SURVIVAL = 0.94;
/** Typical chance per draw that a ready hand wins (own draw plus others' discards). */
const TYPICAL_HIT = 0.07;

/** P(win) if ready after `toReady` draws, then hitting with chance q per draw, `draws` draws in total. */
function winChance(q: number, toReady: number, draws: number): number {
  const rest = draws - toReady;
  if (rest <= 0) return 0.01;
  const keep = (1 - q) * SURVIVAL;
  return SURVIVAL ** toReady * ((q * SURVIVAL) / (1 - keep)) * (1 - keep ** rest);
}

function idsFromCounts(counts: readonly number[]): TileId[] {
  const ids: TileId[] = [];
  for (let k = 0; k < NUM_PLAYABLE_KINDS; k++) for (let j = 0; j < counts[k]; j++) ids.push(k * 4 + j);
  return ids;
}

/** Faan of completing this hand with kind `w` (-1 if it doesn't win). */
export function scoreWait(counts: readonly number[], melds: readonly Meld[], ctx: HandContext, w: TileKind, selfDrawn: boolean): number {
  const c = counts.slice();
  c[w]++;
  const concealed = idsFromCounts(c);
  const context: WinContext = {
    seat: ctx.seat,
    seatWind: ctx.seatWind,
    prevailingWind: ctx.prevailingWind,
    isDealer: false,
    selfDrawn,
    discarder: selfDrawn ? null : (ctx.seat + 1) % 4,
    winningTile: w * 4,
    kongReplacement: false,
    doubleKongReplacement: false,
    bonusReplacement: false,
    robbingKong: false,
    lastTileDraw: false,
    lastTileDiscard: false,
    heavenly: false,
    earthly: false,
  };
  return scoreHand({ concealed, melds, bonus: ctx.bonus, context }, ctx.settings)?.faan ?? -1;
}

/**
 * Evaluate a hand of 3n+1 concealed tiles (i.e. after discarding) plus melds.
 */
export function evaluateHand(counts: readonly number[], melds: readonly Meld[], ctx: HandContext): HandEval {
  const s = shanten(counts, melds.length);
  const acc = acceptance(counts, melds.length, ctx.visible);
  const faan = estimateFaan(counts, melds, ctx);
  const draws = Math.max(0, ctx.wallRemaining / 4);
  let unseenTotal = 0;
  for (let k = 0; k < NUM_PLAYABLE_KINDS; k++) unseenTotal += Math.max(0, 4 - ctx.visible[k]);
  unseenTotal = Math.max(unseenTotal, 1);
  const min = ctx.settings.minFaan;

  if (s === 0) {
    const waits: WaitInfo[] = acc.kinds.map((w) => ({
      kind: w,
      unseen: Math.max(0, 4 - ctx.visible[w]),
      discardFaan: scoreWait(counts, melds, ctx, w, false),
      selfDrawFaan: scoreWait(counts, melds, ctx, w, true),
    }));
    let hit = 0;
    let value = 0;
    let live = 0;
    for (const w of waits) {
      const byDiscard = w.discardFaan >= min;
      const bySelf = w.selfDrawFaan >= min;
      if (!bySelf) continue;
      // Discards from three opponents add chances, but they hold the tiles back sometimes.
      const chance = w.unseen * (byDiscard ? 2.5 : 1);
      const pts = byDiscard
        ? 0.7 * faanPoints(Math.min(w.discardFaan, ctx.settings.faanCap), ctx.settings.payoutScheme) +
          0.3 * 1.5 * faanPoints(Math.min(w.selfDrawFaan, ctx.settings.faanCap), ctx.settings.payoutScheme)
        : 1.5 * faanPoints(Math.min(w.selfDrawFaan, ctx.settings.faanCap), ctx.settings.payoutScheme);
      hit += chance;
      value += chance * pts;
      live += w.unseen;
    }
    const q = Math.min(0.95, hit / unseenTotal);
    const p = winChance(q, 0, Math.max(draws, 1));
    return { shanten: 0, ukeire: live, kinds: acc.kinds, faan, waits, waitValue: value, equity: hit ? (p * value) / hit : 0 };
  }

  if (s < 0) {
    return { shanten: s, ukeire: 0, kinds: [], faan, waits: [], waitValue: 0, equity: valueOfFaan(faan, ctx.settings) };
  }

  // Not ready: expected draws to reach tenpai (later steps have fewer good tiles), then a typical hit rate.
  const speed = Math.max(acc.count / unseenTotal, 0.004);
  const toReady = (s / speed) * (1 + 0.2 * (s - 1));
  const p = winChance(TYPICAL_HIT, toReady, draws);
  return { shanten: s, ukeire: acc.count, kinds: acc.kinds, faan, waits: [], waitValue: 0, equity: p * valueOfFaan(faan, ctx.settings) };
}

export interface DiscardOption<T> {
  action: T;
  kind: TileKind;
  eval: HandEval;
}

/** Evaluate discarding each distinct kind from a hand of 3n+2 concealed tiles. */
export function evaluateDiscards<T>(
  counts: readonly number[],
  melds: readonly Meld[],
  ctx: HandContext,
  actions: { action: T; kind: TileKind }[],
): DiscardOption<T>[] {
  const seen = new Set<TileKind>();
  const out: DiscardOption<T>[] = [];
  for (const { action, kind } of actions) {
    if (seen.has(kind)) continue;
    seen.add(kind);
    const c = counts.slice();
    c[kind]--;
    out.push({ action, kind, eval: evaluateHand(c, melds, ctx) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Defence

export interface Threat {
  seat: Seat;
  /**
   * Probability the player is ready AND their hand reaches the minimum faan on
   * a discard (i.e. could win off us). Calibrated from self-play.
   */
  tenpai: number;
  /** Points I'd pay if I dealt into them. */
  cost: number;
  /** Suit they seem to be collecting for a one-suit hand (-1 if none). */
  flushSuit: number;
  /** Honour kinds that would complete a big honour hand for them. */
  hotHonours: Set<TileKind>;
  /** Kinds discarded since their last turn that they didn't win on. */
  passed: Set<TileKind>;
  /** Kinds they discarded themselves. */
  ownDiscards: Set<TileKind>;
}

/**
 * P(ready and able to win on a discard) by exposed melds (rows) and the
 * player's discard count (columns: 0-2, 3-5, 6-8, 9-11, 12-14, 15+).
 * Measured from self-play between Medium/Hard bots (scripts/calibrate.test.ts)
 * and smoothed. With a 3-faan minimum, many ready hands can't win off a discard,
 * which keeps these numbers low.
 */
const READY_TABLE = [
  [0.002, 0.007, 0.03, 0.07, 0.1, 0.1],
  [0.01, 0.012, 0.015, 0.03, 0.05, 0.07],
  [0.01, 0.02, 0.04, 0.1, 0.14, 0.27],
  [0.3, 0.3, 0.35, 0.32, 0.25, 0.25],
  [0.7, 0.7, 0.7, 0.7, 0.7, 0.7],
];

export function assessThreats(view: PlayerView): Threat[] {
  const settings = view.settings;
  const threats: Threat[] = [];
  for (const p of view.players) {
    if (p.seat === view.seat) continue;
    const exposed = p.melds.filter((m) => !m.concealed).length;
    const base = READY_TABLE[Math.min(exposed, 4)][Math.min(5, Math.floor(p.discards.length / 3))];

    // What are they building?
    const suitedMelds = p.melds.filter((m) => !isHonor(m.kind));
    const meldSuits = new Set(suitedMelds.map((m) => suitIndex(m.kind)));
    let flushSuit = -1;
    if (meldSuits.size === 1) {
      const s = [...meldSuits][0];
      const discardedInSuit = p.discards.filter((d) => suitIndex(kindOf(d.tile)) === s).length;
      if (suitedMelds.length >= 2 || (p.discards.length >= 8 && discardedInSuit <= 1)) flushSuit = s;
    }
    const hotHonours = new Set<TileKind>();
    const dragonPungs = p.melds.filter((m) => isDragon(m.kind)).length;
    if (dragonPungs >= 2) [31, 32, 33].forEach((k) => hotHonours.add(k));
    const windPungs = p.melds.filter((m) => isWind(m.kind)).length;
    if (windPungs >= 2) [27, 28, 29, 30].forEach((k) => hotHonours.add(k));

    // Their likely faan on a discard win from what's visible, plus a little for hidden tiles.
    let faan = flowerFaan(p.bonus, p.seatWind) + 0.8;
    for (const [k, w] of valuableHonours(p.seatWind, view.prevailingWind)) {
      if (p.melds.some((m) => m.kind === k && m.type !== 'chow')) faan += w;
    }
    if (flushSuit >= 0) faan += 3;
    const exposedMelds = p.melds.filter((m) => !m.concealed);
    if (exposedMelds.length >= 2 && exposedMelds.every((m) => m.type !== 'chow')) faan += 1.5;
    if (dragonPungs >= 2 || windPungs >= 3) faan = settings.faanCap;
    if (exposed === 0) faan += 1;
    // Visible value shifts the odds that a ready hand can actually win off a discard.
    const short = settings.minFaan - faan;
    const canWin = short <= 0 ? 0.9 : short <= 1 ? 0.45 : short <= 2 ? 0.2 : 0.08;
    const tenpai = Math.min(0.95, base * (0.6 + canWin));
    faan = Math.max(faan, settings.minFaan);
    const pts = faanPoints(Math.min(Math.round(faan), settings.faanCap), settings.payoutScheme);
    const cost = settings.discardPayment === 'discarderPaysAll' ? pts : pts / 2;

    // Safety from the log: tiles others discarded since this player's last action.
    const passed = new Set<TileKind>();
    for (let i = view.log.length - 1; i >= 0; i--) {
      const e = view.log[i];
      if ((e.type === 'discard' || e.type === 'claim') && e.seat === p.seat) break;
      if (e.type === 'discard') passed.add(kindOf(e.tile));
    }
    const ownDiscards = new Set(p.discards.map((d) => kindOf(d.tile)));
    threats.push({ seat: p.seat, tenpai, cost, flushSuit, hotHonours, passed, ownDiscards });
  }
  return threats;
}

/**
 * Probability that kind k is among a ready player's winning tiles (calibrated
 * from self-play: middle tiles 8%, 2/8 6%, terminals 3.6%, honours 8.6% with
 * three copies unseen but under 2% once two are visible).
 */
export function waitChance(t: Threat, k: TileKind, visible: readonly number[]): number {
  const unseen = 4 - visible[k];
  // They'd have won on it, unless it wasn't worth the minimum to them.
  if (t.passed.has(k)) return 0.002;
  let p: number;
  if (isHonor(k)) {
    p = unseen >= 3 ? 0.086 : unseen === 2 ? 0.016 : 0.002;
    if (t.hotHonours.has(k)) p = Math.max(p * 4, 0.1);
  } else {
    const r = rankOf(k);
    p = r === 1 || r === 9 ? 0.036 : r === 2 || r === 8 ? 0.06 : 0.08;
  }
  if (t.flushSuit >= 0) p *= isHonor(k) || suitIndex(k) === t.flushSuit ? 1.5 : 0.35;
  // No furiten in HK, but players rarely end up waiting on a tile they threw away.
  if (t.ownDiscards.has(k)) p *= 0.1;
  return Math.min(p, 0.6);
}

/** Expected points lost by discarding kind k. */
export function discardDanger(threats: readonly Threat[], k: TileKind, visible: readonly number[]): number {
  let d = 0;
  for (const t of threats) d += t.tenpai * waitChance(t, k, visible) * t.cost;
  return d;
}
