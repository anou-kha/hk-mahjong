/** Building blocks for the efficiency-based bots: discard and claim outcomes. */

import { kindOf, type TileKind } from '../tiles';
import type { Action, Meld } from '../types';
import type { PlayerView } from '../view';
import {
  contextFromView,
  evaluateDiscards,
  evaluateHand,
  hypotheticalMeld,
  type DiscardOption,
  type HandContext,
  type HandEval,
} from './analysis';
import { claimKind, discardActions, kongActions, myCounts, type ClaimAction, type DiscardAction, type KongAction } from './common';

export interface Situation {
  view: PlayerView;
  ctx: HandContext;
  counts: number[];
  melds: Meld[];
}

export function situation(view: PlayerView): Situation {
  return { view, ctx: contextFromView(view), counts: myCounts(view), melds: view.players[view.seat].melds };
}

/** Each legal discard (one per kind) with the evaluation of the hand left behind. */
export function discardOptions(sit: Situation): DiscardOption<DiscardAction>[] {
  const actions = discardActions(sit.view).map((a) => ({ action: a, kind: kindOf(a.tile) }));
  return evaluateDiscards(sit.counts, sit.melds, sit.ctx, actions);
}

export interface ClaimOutcome {
  action: ClaimAction;
  /** Best discard after the claim (null for a kong, which draws a replacement first). */
  discard: TileKind | null;
  eval: HandEval;
}

/**
 * For each pung / kong / chow the player may claim, the hand it leads to,
 * choosing the discard afterwards with `better`.
 */
export function claimOutcomes(sit: Situation, better: (a: HandEval, b: HandEval, kindA: TileKind, kindB: TileKind) => boolean): ClaimOutcome[] {
  const k = claimKind(sit.view);
  if (k === null) return [];
  const out: ClaimOutcome[] = [];
  for (const action of sit.view.legal) {
    if (action.type !== 'claim') continue;
    const d = action.decision;
    if (d.type === 'pass' || d.type === 'win') continue;
    const counts = sit.counts.slice();
    let meld: Meld;
    if (d.type === 'chow') {
      for (const x of [d.low, d.low + 1, d.low + 2]) if (x !== k) counts[x]--;
      meld = hypotheticalMeld('chow', d.low);
    } else {
      counts[k] -= d.type === 'kong' ? 3 : 2;
      meld = hypotheticalMeld(d.type, k);
    }
    const melds = [...sit.melds, meld];
    if (d.type === 'kong') {
      out.push({ action, discard: null, eval: evaluateHand(counts, melds, sit.ctx) });
      continue;
    }
    let best: { kind: TileKind; eval: HandEval } | null = null;
    for (let x = 0; x < counts.length; x++) {
      if (!counts[x]) continue;
      // Discarding the claimed kind straight back is pointless.
      if (x === k && d.type !== 'chow') continue;
      const c = counts.slice();
      c[x]--;
      const e = evaluateHand(c, melds, sit.ctx);
      if (!best || better(e, best.eval, x, best.kind)) best = { kind: x, eval: e };
    }
    if (best) out.push({ action, discard: best.kind, eval: best.eval });
  }
  return out;
}

/** The hand after declaring a kong on our own turn (3n+1 tiles before the replacement). */
export function kongOutcomes(sit: Situation): { action: KongAction; eval: HandEval }[] {
  return kongActions(sit.view).map((action) => {
    const counts = sit.counts.slice();
    const promoting = sit.melds.findIndex((m) => m.type === 'pung' && m.kind === action.kind);
    let melds: Meld[];
    if (promoting >= 0) {
      counts[action.kind] -= 1;
      melds = sit.melds.map((m, i) => (i === promoting ? hypotheticalMeld('kong', m.kind) : m));
    } else {
      counts[action.kind] -= 4;
      melds = [...sit.melds, hypotheticalMeld('kong', action.kind, true)];
    }
    return { action, eval: evaluateHand(counts, melds, sit.ctx) };
  });
}

/** The hand if we pass on a claim (13-tile-equivalent, as it stands). */
export function currentEval(sit: Situation): HandEval {
  return evaluateHand(sit.counts, sit.melds, sit.ctx);
}

export function pickBest<T>(items: readonly T[], better: (a: T, b: T) => boolean): T {
  return items.reduce((best, x) => (better(x, best) ? x : best));
}

export type { Action };
