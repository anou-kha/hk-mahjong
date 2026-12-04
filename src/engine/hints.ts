/**
 * Practice hints: the recommended discard with a short explanation, and a
 * verdict comparing any discard against the recommendation (used by the hand
 * review). Built on the Hard bot's policy so hints match how it plays.
 */

import { HardBot } from './bots/hard';
import { contextFromView, scoreWait, valuableHonours, type HandEval } from './bots/analysis';
import { analyseDiscards, effectiveShanten, type DiscardAnalysis, type DiscardCandidate } from './bots/policy';
import { claimOutcomes, currentEval, situation } from './bots/strategy';
import type { ClaimDecision } from './types';
import type { Threat } from './bots/analysis';
import { formatKinds, isHonor, kindName, kindOf, suitIndex, type TileId, type TileKind } from './tiles';
import type { PlayerView } from './view';

export type DangerLevel = 'safe' | 'low' | 'medium' | 'high';

/** Danger is the expected points lost by discarding a tile; bucket it for display. */
export function dangerLevel(danger: number): DangerLevel {
  if (danger < 0.03) return 'safe';
  if (danger < 0.2) return 'low';
  if (danger < 0.6) return 'medium';
  return 'high';
}

export interface DiscardOptionInfo {
  kind: TileKind;
  tile: TileId;
  /** Tiles from ready after this discard (0 = ready). A ready hand that can't reach the minimum counts as 1. */
  shanten: number;
  /** Unseen tiles that improve the hand (when ready: tiles that win). */
  accepting: number;
  acceptingKinds: TileKind[];
  /** Estimated faan if the hand completes. */
  faan: number;
  danger: number;
  dangerLevel: DangerLevel;
}

export interface DiscardHint {
  best: DiscardOptionInfo;
  /** Up to the top few options, best first. */
  options: DiscardOptionInfo[];
  fold: boolean;
  /** One-line headline and supporting sentences. */
  headline: string;
  details: string[];
}

function info(c: DiscardCandidate): DiscardOptionInfo {
  return {
    kind: c.kind,
    tile: c.action.tile,
    shanten: effectiveShanten(c.eval),
    accepting: c.eval.ukeire,
    acceptingKinds: c.eval.kinds,
    faan: c.eval.faan,
    danger: c.danger,
    dangerLevel: dangerLevel(c.danger),
  };
}

const name = (k: TileKind) => kindName(k);

export function describeShanten(s: number): string {
  if (s < 0) return 'complete';
  if (s === 0) return 'ready';
  return s === 1 ? '1 tile from ready' : `${s} tiles from ready`;
}

function describeThreat(t: Threat, view: PlayerView): string {
  const p = view.players[t.seat];
  const bits: string[] = [];
  const exposed = p.melds.filter((m) => !m.concealed).length;
  if (exposed) bits.push(`${exposed} exposed meld${exposed > 1 ? 's' : ''}`);
  if (t.flushSuit >= 0) bits.push(`collecting ${['Characters', 'Dots', 'Bamboo'][t.flushSuit]}`);
  if (t.hotHonours.size) bits.push(t.hotHonours.has(31) ? 'two dragon pungs' : 'several wind pungs');
  return `${p.name}${bits.length ? ` (${bits.join(', ')})` : ''}`;
}

function topThreat(analysis: DiscardAnalysis): Threat | null {
  return analysis.threats.reduce<Threat | null>((m, t) => (!m || t.tenpai * t.cost > m.tenpai * m.cost ? t : m), null);
}

function whySafe(c: DiscardCandidate, analysis: DiscardAnalysis): string {
  const t = topThreat(analysis);
  if (!t) return '';
  if (t.passed.has(c.kind)) return `it was discarded since their last turn and they didn't win on it`;
  if (t.ownDiscards.has(c.kind)) return `they discarded it themselves`;
  if (isHonor(c.kind) && 4 - analysis.situation.ctx.visible[c.kind] <= 1) return 'the other copies are already visible';
  if (t.flushSuit >= 0 && !isHonor(c.kind) && suitIndex(c.kind) !== t.flushSuit) return `it's outside the suit they're collecting`;
  return 'it is the least likely tile to complete their hand';
}

/** The recommended discard with an explanation. Only valid when the player must discard. */
export function discardHint(view: PlayerView): DiscardHint {
  const analysis = analyseDiscards(view);
  const best = analysis.best;
  const b = info(best);
  const details: string[] = [];
  let headline: string;

  if (analysis.fold) {
    const t = topThreat(analysis)!;
    headline = `Play safe: discard ${name(b.kind)}.`;
    details.push(
      `${describeThreat(t, view)} may be close to winning, and your hand is ${describeShanten(effectiveShanten(analysis.bestOffence.eval))}, so it isn't worth the risk.`,
    );
    const why = whySafe(best, analysis);
    if (why) details.push(`${name(b.kind)} is safe because ${why}.`);
  } else if (b.shanten === 0) {
    const live = best.eval.waits.filter((w) => w.selfDrawFaan >= view.settings.minFaan && w.unseen > 0);
    const onDiscard = live.filter((w) => w.discardFaan >= view.settings.minFaan);
    headline = `Discard ${name(b.kind)} to be ready.`;
    if (live.length) {
      details.push(`You'd be waiting on ${formatWaits(live.map((w) => w.kind))} (${b.accepting} tile${b.accepting === 1 ? '' : 's'} left).`);
      const faans = [...new Set(live.map((w) => w.discardFaan >= view.settings.minFaan ? w.discardFaan : w.selfDrawFaan))].sort((x, y) => x - y);
      details.push(
        onDiscard.length === live.length
          ? `Worth ${faans.join('/')} faan; you can win on anyone's discard.`
          : onDiscard.length
            ? `Some waits only reach ${view.settings.minFaan} faan by self-draw.`
            : `Only a self-draw reaches the ${view.settings.minFaan}-faan minimum.`,
      );
    }
  } else {
    headline = `Discard ${name(b.kind)}.`;
    details.push(
      `It keeps you ${describeShanten(b.shanten)}, with ${b.accepting} unseen tile${b.accepting === 1 ? '' : 's'} that improve your hand.`,
    );
    if (best !== analysis.bestOffence && best.danger + 0.05 < analysis.bestOffence.danger) {
      details.push(`${name(analysis.bestOffence.kind)} is about as good for your hand but riskier to discard.`);
    }
    // Explain when value beat speed: a faster option exists but builds a cheaper hand.
    const faster = analysis.candidates.find(
      (c) => effectiveShanten(c.eval) === b.shanten && c.eval.ukeire > b.accepting * 1.15 && c.eval.faan + 0.75 < best.eval.faan,
    );
    if (faster) {
      details.push(
        `${name(faster.kind)} would leave more useful tiles (${faster.eval.ukeire}), but a cheaper hand: about ${Math.round(faster.eval.faan)} faan instead of ${Math.round(best.eval.faan)}.`,
      );
    }
    if (best.eval.faan >= view.settings.minFaan) details.push(`The hand is on track for about ${Math.round(best.eval.faan)} faan.`);
    else details.push(`Watch the ${view.settings.minFaan}-faan minimum: this hand is currently heading for about ${Math.max(0, Math.round(best.eval.faan))}.`);
  }
  if (!analysis.fold && b.dangerLevel !== 'safe' && b.dangerLevel !== 'low') details.push(`Danger: ${b.dangerLevel}.`);

  return {
    best: b,
    options: analysis.candidates.slice(0, 4).map(info),
    fold: analysis.fold,
    headline,
    details,
  };
}

function formatWaits(kinds: TileKind[]): string {
  return kinds.length <= 3 ? kinds.map(name).join(', ') : formatKinds(kinds);
}

// ---------------------------------------------------------------------------
// Verdicts for the hand review

export type VerdictGrade = 'best' | 'good' | 'inaccuracy' | 'mistake';

export interface DiscardVerdict {
  kind: 'discard';
  grade: VerdictGrade;
  chosen: DiscardOptionInfo;
  recommended: DiscardOptionInfo;
  /** Why the choice was worse (empty for best/good). */
  reason: string;
}

/** Compare the discarded tile with the recommendation at the same position. */
export function judgeDiscard(view: PlayerView, discarded: TileId): DiscardVerdict {
  const analysis = analyseDiscards(view);
  const kind = kindOf(discarded);
  const chosenC = analysis.candidates.find((c) => c.kind === kind)!;
  const bestC = analysis.best;
  const chosen = info(chosenC);
  const recommended = info(bestC);
  const verdict = (grade: VerdictGrade, reason = ''): DiscardVerdict => ({ kind: 'discard', grade, chosen, recommended, reason });
  if (view.legal.some((a) => a.type === 'selfDrawWin')) {
    return verdict('mistake', 'You could have declared a self-drawn win here instead of discarding.');
  }
  if (chosenC.kind === bestC.kind) return verdict('best');

  const rName = name(recommended.kind);
  if (analysis.fold && chosenC.danger - bestC.danger > 0.25 && (chosen.dangerLevel === 'medium' || chosen.dangerLevel === 'high')) {
    const t = topThreat(analysis)!;
    return verdict(
      'mistake',
      `Too dangerous: ${describeThreat(t, view)} looked close to winning and your hand was ${describeShanten(effectiveShanten(analysis.bestOffence.eval))}. ${rName} was safer (${recommended.dangerLevel}).`,
    );
  }
  if (chosen.shanten > recommended.shanten) {
    return verdict(
      'mistake',
      `Goes backwards: it leaves you ${describeShanten(chosen.shanten)}, while ${rName} kept you ${describeShanten(recommended.shanten)}.`,
    );
  }
  if (chosen.shanten === recommended.shanten && recommended.accepting >= 4 && chosen.accepting <= recommended.accepting * 0.7 && recommended.accepting - chosen.accepting >= 4) {
    const what = recommended.shanten === 0 ? 'winning tiles' : 'tiles that improve your hand';
    return verdict('inaccuracy', `Fewer ${what}: ${chosen.accepting} left, versus ${recommended.accepting} after discarding ${rName}.`);
  }
  if (!analysis.fold && chosen.dangerLevel === 'high' && (recommended.dangerLevel === 'safe' || recommended.dangerLevel === 'low')) {
    return verdict('inaccuracy', `Risky: this tile was a likely winning tile for an opponent, and ${rName} did as much for your hand.`);
  }
  if (chosen.shanten === recommended.shanten && chosenC.offence < bestC.offence * 0.4 && recommended.faan - chosen.faan >= 1) {
    return verdict('inaccuracy', `Gives up value: the hand drops from about ${Math.round(recommended.faan)} to ${Math.round(chosen.faan)} faan; ${rName} kept it.`);
  }
  return verdict('good');
}

// ---------------------------------------------------------------------------
// Claims: advice and verdicts

export interface ClaimOptionInfo {
  decision: ClaimDecision;
  label: string;
  /** Tiles from ready afterwards (for a win: -1). */
  shanten: number;
  accepting: number;
  /** Estimated faan of the resulting hand (for a win: the actual faan). */
  faan: number;
  /** Suggested discard after the claim, if any. */
  thenDiscard: TileKind | null;
}

export interface ClaimHint {
  recommended: ClaimDecision;
  headline: string;
  details: string[];
  options: ClaimOptionInfo[];
}

const CLAIM_LABEL: Record<ClaimDecision['type'], string> = { win: 'Win', kong: 'Kong', pung: 'Pung', chow: 'Chow', pass: 'Pass' };

function claimLabel(d: ClaimDecision): string {
  return d.type === 'chow' ? `Chow ${formatKinds([d.low, d.low + 1, d.low + 2])}` : CLAIM_LABEL[d.type];
}

const sameDecision = (a: ClaimDecision, b: ClaimDecision) =>
  a.type === b.type && (a.type !== 'chow' || (b.type === 'chow' && a.low === b.low));

/** What to do with a claimable tile (only valid in a claim window where you have options). */
export function claimAdvice(view: PlayerView): ClaimHint {
  const step = view.step;
  if (!step || (step.type !== 'claims' && step.type !== 'robKong')) throw new Error('claimAdvice: no claim window');
  const tileKind = kindOf(step.tile);
  const sit = situation(view);
  const now = currentEval(sit);
  const rank = (a: HandEval, b: HandEval) =>
    effectiveShanten(a) !== effectiveShanten(b) ? effectiveShanten(a) < effectiveShanten(b) : a.ukeire > b.ukeire;
  const outcomes = claimOutcomes(sit, rank);
  const options: ClaimOptionInfo[] = [
    { decision: { type: 'pass' }, label: 'Pass', shanten: effectiveShanten(now), accepting: now.ukeire, faan: now.faan, thenDiscard: null },
    ...outcomes.map((o) => ({
      decision: o.action.decision,
      label: claimLabel(o.action.decision),
      shanten: effectiveShanten(o.eval),
      accepting: o.eval.ukeire,
      faan: o.eval.faan,
      thenDiscard: o.discard,
    })),
  ];

  const canWin = view.legal.some((a) => a.type === 'claim' && a.decision.type === 'win');
  if (canWin) {
    const faan = scoreWait(sit.counts, sit.melds, contextFromView(view), tileKind, false);
    options.unshift({ decision: { type: 'win' }, label: 'Win', shanten: -1, accepting: 0, faan, thenDiscard: null });
    return {
      recommended: { type: 'win' },
      headline: 'Win!',
      details: [`${name(tileKind)} completes your hand${faan >= 0 ? ` for about ${faan} faan` : ''}.`],
      options,
    };
  }

  const bot = new HardBot();
  const action = bot.chooseAction(view);
  const recommended: ClaimDecision = action.type === 'claim' ? action.decision : { type: 'pass' };
  const details: string[] = [];
  let headline: string;
  if (recommended.type === 'pass') {
    headline = 'Pass.';
    const improving = outcomes.filter((o) => effectiveShanten(o.eval) < effectiveShanten(now));
    if (bot.lastDecision?.fold) {
      details.push("Someone looks close to winning and your hand is far from ready, so don't open it up now.");
    } else if (!improving.length) {
      details.push(`Claiming ${name(tileKind)} wouldn't bring you closer to ready (you're ${describeShanten(effectiveShanten(now))}).`);
    } else {
      const best = improving.reduce((a, b) => (rank(a.eval, b.eval) ? a : b));
      details.push(
        `${claimLabel(best.action.decision)} would get you closer to ready, but the open hand would be worth only about ${Math.round(best.eval.faan)} faan (minimum ${view.settings.minFaan}); staying concealed keeps more value.`,
      );
    }
  } else {
    const chosen = outcomes.find((o) => sameDecision(o.action.decision, recommended));
    headline = `${claimLabel(recommended)}.`;
    if (chosen) {
      const before = effectiveShanten(now);
      const after = effectiveShanten(chosen.eval);
      details.push(
        after < before
          ? `It takes you from ${describeShanten(before)} to ${describeShanten(after)}.`
          : `It keeps you ${describeShanten(after)}${recommended.type === 'kong' ? ' and draws a replacement tile' : ''}.`,
      );
      if (recommended.type !== 'chow' && valuableHonours(sit.ctx.seatWind, sit.ctx.prevailingWind).has(tileKind)) {
        details.push(`A pung of ${name(tileKind)} scores faan for you.`);
      }
      if (chosen.discard !== null) details.push(`Then discard ${name(chosen.discard)}.`);
    }
  }
  return { recommended, headline, details, options };
}

export interface ClaimVerdict {
  kind: 'claim';
  grade: VerdictGrade;
  chosen: ClaimDecision;
  recommended: ClaimDecision;
  reason: string;
  advice: ClaimHint;
}

/** Compare a claim decision (including passing) with the recommendation. */
export function judgeClaim(view: PlayerView, decision: ClaimDecision): ClaimVerdict {
  const advice = claimAdvice(view);
  const rec = advice.recommended;
  const verdict = (grade: VerdictGrade, reason = ''): ClaimVerdict => ({ kind: 'claim', grade, chosen: decision, recommended: rec, reason, advice });
  if (sameDecision(decision, rec)) return verdict('best');
  if (rec.type === 'win') {
    const faan = advice.options[0].faan;
    return verdict('mistake', `You passed on a winning tile${faan >= 0 ? ` worth about ${faan} faan` : ''}.`);
  }
  const optionFor = (d: ClaimDecision) => advice.options.find((o) => sameDecision(o.decision, d))!;
  const passInfo = optionFor({ type: 'pass' });
  if (decision.type === 'pass') {
    const r = optionFor(rec);
    if (rec.type !== 'chow' && advice.details.some((d) => d.includes('scores faan'))) {
      return verdict('inaccuracy', `Missed a scoring pung: ${r.label.toLowerCase()} would have added faan without slowing the hand.`);
    }
    return verdict('inaccuracy', `Missed a useful claim: ${r.label} would have taken you from ${describeShanten(passInfo.shanten)} to ${describeShanten(r.shanten)}.`);
  }
  if (rec.type !== 'pass') return verdict('good'); // a different claim of similar value
  const mine = optionFor(decision);
  if (advice.details.some((d) => d.startsWith('Someone looks close'))) {
    return verdict('inaccuracy', 'Opened your hand while an opponent looked close to winning and yours was far from ready.');
  }
  if (mine.shanten >= passInfo.shanten) {
    return verdict('inaccuracy', `This claim didn't bring you closer to ready (${describeShanten(passInfo.shanten)} either way) and exposed your hand.`);
  }
  return verdict(
    'inaccuracy',
    `Faster, but it cost value: the open hand is heading for about ${Math.round(mine.faan)} faan versus ${Math.round(passInfo.faan)} concealed (minimum ${view.settings.minFaan}).`,
  );
}
