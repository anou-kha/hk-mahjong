/**
 * The Hard bot's discard policy, shared with the practice hints and the hand
 * review so the advice matches how the strongest bot actually plays.
 */

import type { TileKind } from '../tiles';
import type { PlayerView } from '../view';
import { assessThreats, discardDanger, valueOfFaan, type HandContext, type HandEval, type Threat } from './analysis';
import type { DiscardAction } from './common';
import { discardOptions, pickBest, situation, type Situation } from './strategy';

export interface HardOptions {
  /** Read danger and fold (default true). */
  defence?: boolean;
  /** Each step further from ready must be worth this many times more to be preferred. */
  stepPenalty?: number;
  /** How strongly hand value counts against accepting tiles (0 = pure efficiency). */
  valueExponent?: number;
  /** A claim may not drop the hand's value below this fraction of its current value. */
  claimValueRatio?: number;
  /** Only consider folding when some opponent is at least this likely to be ready and able to win. */
  foldThreshold?: number;
  /** Multiplier on the threat when deciding to fold (higher = folds more readily). */
  foldScale?: number;
  /** How much a discard's danger counts against it while still pushing. */
  dangerWeight?: number;
}

/**
 * Tuned with scripts/sweep.test.ts (128-game matches against Easy and Medium):
 * a high step penalty keeps the bot fast, and folding is reserved for
 * opponents who are fairly likely to be ready and able to win.
 */
export const HARD_DEFAULTS: Required<HardOptions> = {
  defence: true,
  stepPenalty: 16,
  valueExponent: 1,
  claimValueRatio: 0.6,
  foldThreshold: 0.3,
  foldScale: 0.5,
  dangerWeight: 1.5,
};

/** Shanten, treating a ready hand that can't reach the minimum faan as not ready. */
export function effectiveShanten(e: HandEval): number {
  return e.shanten === 0 && e.waitValue === 0 ? 1 : e.shanten;
}

/** Offensive score: accepting tiles x hand value, discounted per extra shanten step. */
export function offenceScore(e: HandEval, ctx: HandContext, bestShanten: number, opts: Required<HardOptions> = HARD_DEFAULTS): number {
  const s = effectiveShanten(e);
  const raw =
    s === 0
      ? e.waitValue ** opts.valueExponent * (e.ukeire || 1) ** (1 - opts.valueExponent)
      : 2 * Math.max(e.ukeire, 1) * valueOfFaan(e.faan, ctx.settings) ** opts.valueExponent;
  return raw / opts.stepPenalty ** Math.max(0, s - bestShanten);
}

/**
 * Fold when someone looks ready and our hand isn't worth the risk. The further
 * we are from ready, the more dangerous discards we'd have to make to get there.
 */
export function shouldFold(
  mine: HandEval,
  threats: readonly Threat[],
  opts: Pick<Required<HardOptions>, 'foldThreshold' | 'foldScale'> = HARD_DEFAULTS,
): boolean {
  // Only players who could actually win off our discard count.
  const maxTenpai = threats.reduce((m, t) => Math.max(m, t.tenpai), 0);
  if (maxTenpai < opts.foldThreshold) return false;
  const threat = threats.reduce((sum, t) => sum + t.tenpai * t.cost, 0);
  const s = effectiveShanten(mine);
  const factor = s >= 2 ? 0.6 : s === 1 ? 0.3 : 0.1;
  return mine.equity < threat * factor * opts.foldScale;
}

export interface DiscardCandidate {
  action: DiscardAction;
  kind: TileKind;
  eval: HandEval;
  offence: number;
  /** Expected points lost by discarding this tile. */
  danger: number;
  /** The policy's overall score (higher is better). */
  score: number;
}

export interface DiscardAnalysis {
  situation: Situation;
  /** All candidate discards (one per kind), best first. */
  candidates: DiscardCandidate[];
  best: DiscardCandidate;
  /** The fastest/most valuable discard, ignoring danger. */
  bestOffence: DiscardCandidate;
  fold: boolean;
  threats: Threat[];
}

/** Evaluate every discard the way the Hard bot does. Requires a discard step. */
export function analyseDiscards(view: PlayerView, options: HardOptions = {}): DiscardAnalysis {
  const opts = { ...HARD_DEFAULTS, ...options };
  const sit = situation(view);
  const threats = opts.defence ? assessThreats(view) : [];
  const options_ = discardOptions(sit);
  if (!options_.length) throw new Error('analyseDiscards: no discard is legal');
  const bestShanten = Math.min(...options_.map((o) => effectiveShanten(o.eval)));
  const partial = options_.map((o) => ({
    ...o,
    offence: offenceScore(o.eval, sit.ctx, bestShanten, opts),
    danger: discardDanger(threats, o.kind, sit.ctx.visible),
  }));
  const bestOffenceRaw = pickBest(partial, (a, b) => a.offence > b.offence);
  const fold = shouldFold(bestOffenceRaw.eval, threats, opts);
  // Folding: safest first. Pushing: offence discounted by danger relative to our equity.
  const scale = Math.max(bestOffenceRaw.eval.equity, 0.5);
  const candidates: DiscardCandidate[] = partial.map((o) => ({
    ...o,
    score: fold ? -o.danger + o.offence * 1e-9 : o.offence * Math.exp((-opts.dangerWeight * o.danger) / scale),
  }));
  const better = fold
    ? (a: DiscardCandidate, b: DiscardCandidate) => (Math.abs(a.danger - b.danger) > 1e-9 ? a.danger < b.danger : a.offence > b.offence)
    : (a: DiscardCandidate, b: DiscardCandidate) => a.score > b.score;
  const best = pickBest(candidates, better);
  const sorted = [best, ...candidates.filter((c) => c !== best).sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0))];
  return {
    situation: sit,
    candidates: sorted,
    best,
    bestOffence: candidates[partial.indexOf(bestOffenceRaw)],
    fold,
    threats,
  };
}
