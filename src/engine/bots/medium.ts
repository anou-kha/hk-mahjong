/**
 * Medium bot: tile efficiency. Discards to minimise shanten and maximise the
 * number of accepting tiles. A ready hand whose waits can't reach the minimum
 * faan counts as one step worse. Claims only when a claim gets the hand closer
 * to ready without wrecking its faan (or the pung itself scores). No defence.
 */

import { isHonor, type TileKind } from '../tiles';
import type { Action } from '../types';
import type { PlayerView } from '../view';
import { valuableHonours, type HandEval } from './analysis';
import { claimKind, findWin, passAction } from './common';
import { claimOutcomes, currentEval, discardOptions, kongOutcomes, pickBest, situation } from './strategy';
import type { Bot, BotContext } from './types';

/** Shanten, treating a ready hand that can't win as not ready. */
function effectiveShanten(e: HandEval): number {
  return e.shanten === 0 && e.equity === 0 ? 1 : e.shanten;
}

function better(a: HandEval, b: HandEval): boolean {
  const sa = effectiveShanten(a);
  const sb = effectiveShanten(b);
  if (sa !== sb) return sa < sb;
  if (a.ukeire !== b.ukeire) return a.ukeire > b.ukeire;
  return a.faan > b.faan;
}

export class MediumBot implements Bot {
  readonly difficulty = 'medium' as const;

  chooseAction(view: PlayerView, _ctx?: BotContext): Action {
    const win = findWin(view);
    if (win) return win;
    const sit = situation(view);
    const step = view.step;

    if (step?.type === 'claims' || step?.type === 'robKong') {
      const pass = passAction(view)!;
      const k = claimKind(view)!;
      const now = currentEval(sit);
      const valuable = isHonor(k) && valuableHonours(sit.ctx.seatWind, sit.ctx.prevailingWind).has(k);
      const outcomes = claimOutcomes(sit, (a, b) => better(a, b)).filter((o) => {
        const s = effectiveShanten(o.eval);
        const isPung = o.action.decision.type === 'pung' || o.action.decision.type === 'kong';
        if (valuable && isPung) return s <= effectiveShanten(now);
        return s < effectiveShanten(now) && o.eval.faan >= view.settings.minFaan - 0.5;
      });
      if (!outcomes.length) return pass;
      return pickBest(outcomes, (a, b) => better(a.eval, b.eval) || (!better(b.eval, a.eval) && a.action.decision.type === 'kong')).action;
    }

    const discards = discardOptions(sit);
    const bestDiscard = pickBest(discards, (a, b) => {
      if (better(a.eval, b.eval)) return true;
      if (better(b.eval, a.eval)) return false;
      return discardPreference(a.kind, sit.counts) > discardPreference(b.kind, sit.counts);
    });

    // Declare a kong if it doesn't set the hand back.
    for (const k of kongOutcomes(sit)) {
      if (effectiveShanten(k.eval) <= effectiveShanten(bestDiscard.eval)) return k.action;
    }
    return bestDiscard.action;
  }
}

/** Tie-break: prefer throwing lone honours, then terminals. */
function discardPreference(k: TileKind, counts: readonly number[]): number {
  if (isHonor(k)) return counts[k] === 1 ? 3 : 0;
  const r = (k % 9) + 1;
  return r === 1 || r === 9 ? 2 : r === 2 || r === 8 ? 1 : 0;
}

