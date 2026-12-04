/**
 * Easy bot: builds a loose hand. It keeps pairs and connected tiles, likes
 * scoring honour pungs, claims fairly eagerly, and picks its discard at random
 * from its few least useful tiles. No efficiency maths and no defence.
 */

import { isHonor, kindOf, type TileKind } from '../tiles';
import type { Action } from '../types';
import type { PlayerView } from '../view';
import {
  claimKind,
  discardActions,
  findClaim,
  findWin,
  isValuableHonour,
  kongActions,
  myCounts,
  passAction,
} from './common';
import type { Bot, BotContext } from './types';

/** Rough usefulness of keeping one tile of kind `k` (higher = keep). */
export function tileUsefulness(counts: readonly number[], k: TileKind, valuable: boolean): number {
  let v = (counts[k] - 1) * 4; // pairs and pungs
  if (isHonor(k)) return v + (valuable ? 2 + counts[k] : 0);
  const r = k % 9;
  if (r > 0) v += counts[k - 1] * 2;
  if (r < 8) v += counts[k + 1] * 2;
  if (r > 1) v += counts[k - 2];
  if (r < 7) v += counts[k + 2];
  if (r === 0 || r === 8) v -= 0.5; // terminals connect to fewer tiles
  return v;
}

export class EasyBot implements Bot {
  readonly difficulty = 'easy' as const;

  chooseAction(view: PlayerView, { rng }: BotContext): Action {
    const win = findWin(view);
    if (win) return win;

    const step = view.step;
    if (step?.type === 'claims' || step?.type === 'robKong') {
      const k = claimKind(view)!;
      const valuable = isHonor(k) && isValuableHonour(view, k);
      const kong = findClaim(view, 'kong')[0];
      if (kong && (valuable || rng.next() < 0.5)) return kong;
      const pung = findClaim(view, 'pung')[0];
      if (pung && (valuable || rng.next() < 0.4)) return pung;
      const chows = findClaim(view, 'chow');
      if (chows.length && rng.next() < 0.2) return chows[rng.int(chows.length)];
      return passAction(view)!;
    }

    const kongs = kongActions(view);
    if (kongs.length && rng.next() < 0.8) return kongs[0];

    const discards = discardActions(view);
    if (!discards.length) throw new Error('EasyBot: no legal action');
    const counts = myCounts(view);
    const byKind = new Map<TileKind, (typeof discards)[number]>();
    for (const d of discards) byKind.set(kindOf(d.tile), d);
    const ranked = [...byKind.entries()]
      .map(([k, a]) => ({ a, v: tileUsefulness(counts, k, isValuableHonour(view, k)) + rng.next() * 0.5 }))
      .sort((x, y) => x.v - y.v);
    // Usually the least useful tile, sometimes the second or third.
    const roll = rng.next();
    const idx = roll < 0.65 ? 0 : roll < 0.9 ? 1 : 2;
    return ranked[Math.min(idx, ranked.length - 1)].a;
  }
}
