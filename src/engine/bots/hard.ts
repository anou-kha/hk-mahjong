/**
 * Hard bot: efficiency first, then hand value, plus defence.
 *
 * Offence: like Medium it ranks discards by (effective) shanten and accepting
 * tiles, but scales the accepting tiles by the hand's estimated points, so
 * among equally fast hands it builds the more valuable one, and it will accept
 * being one step slower only for a much bigger hand (one suit, honour pungs).
 *
 * Defence: it estimates how likely each opponent is to be ready and what they
 * are collecting, rates each discard's danger, avoids dangerous tiles when
 * pushing, and folds (discards the safest tiles) when someone looks ready and
 * its own hand is too slow or too cheap to justify the risk.
 *
 * The discard policy lives in policy.ts so the practice hints use the same logic.
 */

import { isHonor } from '../tiles';
import type { Action } from '../types';
import type { PlayerView } from '../view';
import { assessThreats, discardDanger, valuableHonours, valueOfFaan, type HandEval, type Threat } from './analysis';
import { claimKind, findWin, passAction } from './common';
import { analyseDiscards, effectiveShanten, HARD_DEFAULTS, offenceScore, shouldFold, type HardOptions } from './policy';
import { claimOutcomes, currentEval, kongOutcomes, pickBest, situation } from './strategy';
import type { Bot, BotContext } from './types';

export { offenceScore, shouldFold, type HardOptions } from './policy';

export interface HardDecisionInfo {
  fold: boolean;
  threats: Threat[];
}

export class HardBot implements Bot {
  readonly difficulty = 'hard' as const;
  /** Details of the last decision (for tests and hints). */
  lastDecision: HardDecisionInfo | null = null;

  private readonly options: Required<HardOptions>;

  constructor(options: HardOptions = {}) {
    this.options = { ...HARD_DEFAULTS, ...options };
  }

  chooseAction(view: PlayerView, _ctx?: BotContext): Action {
    const win = findWin(view);
    if (win) return win;
    const opts = this.options;
    const step = view.step;

    if (step?.type === 'claims' || step?.type === 'robKong') {
      const sit = situation(view);
      const threats = opts.defence ? assessThreats(view) : [];
      const pass = passAction(view)!;
      const now = currentEval(sit);
      const fold = shouldFold(now, threats, opts);
      this.lastDecision = { fold, threats };
      if (fold) return pass;
      const k = claimKind(view)!;
      const valuable = isHonor(k) && valuableHonours(sit.ctx.seatWind, sit.ctx.prevailingWind).has(k);
      const nowShanten = effectiveShanten(now);
      const rank = (a: HandEval, b: HandEval) => {
        const best = Math.min(effectiveShanten(a), effectiveShanten(b));
        return offenceScore(a, sit.ctx, best, opts) > offenceScore(b, sit.ctx, best, opts);
      };
      const outcomes = claimOutcomes(sit, rank).filter((o) => {
        const s = effectiveShanten(o.eval);
        const pungLike = o.action.decision.type !== 'chow';
        // A scoring honour pung is worth taking if it doesn't slow the hand.
        if (valuable && pungLike) return s <= nowShanten;
        if (s >= nowShanten) return false;
        // Don't trade away too much value (e.g. the concealed-hand faan) for speed.
        return valueOfFaan(o.eval.faan, view.settings) >= opts.claimValueRatio * valueOfFaan(now.faan, view.settings);
      });
      if (!outcomes.length) return pass;
      const danger = (d: number | null) => (d === null ? 0 : discardDanger(threats, d, sit.ctx.visible));
      const best = pickBest(outcomes, (a, b) => {
        const da = danger(a.discard);
        const db = danger(b.discard);
        if (Math.abs(da - db) > 0.5) return da < db;
        return rank(a.eval, b.eval);
      });
      return best.action;
    }

    const analysis = analyseDiscards(view, opts);
    this.lastDecision = { fold: analysis.fold, threats: analysis.threats };
    if (!analysis.fold) {
      const shanten = effectiveShanten(analysis.bestOffence.eval);
      for (const k of kongOutcomes(analysis.situation)) if (effectiveShanten(k.eval) <= shanten) return k.action;
    }
    return analysis.best.action;
  }
}
