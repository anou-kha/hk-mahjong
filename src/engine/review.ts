/**
 * Hand review: replay a finished hand move by move and judge one player's
 * discards against the recommended discard at each point.
 */

import { applyAction } from './game';
import { judgeClaim, judgeDiscard, type ClaimVerdict, type DiscardVerdict } from './hints';
import type { Action, GameState, HandEvent, Seat } from './types';
import { getPlayerView } from './view';

export interface ReviewMove {
  /** Position within the hand's actions (0 = the deal). */
  index: number;
  action: Action;
  /** Who acted (null for the deal). */
  seat: Seat | null;
  /** Events this action produced (draws, claims, wins...). */
  events: HandEvent[];
  before: GameState;
  after: GameState;
  /** For the reviewed player's discards and claim decisions. */
  verdict?: DiscardVerdict | ClaimVerdict;
  /** This move fed the winning tile to someone (discard, or a robbed kong). */
  dealtIn?: boolean;
}

export interface HandReview {
  seat: Seat;
  moves: ReviewMove[];
  discards: number;
  /** Claim decisions (including passes) reviewed. */
  claims: number;
  mistakes: number;
  inaccuracies: number;
}

/** The game state just before a finished hand was dealt (enough to replay it). */
export function handStartState(end: GameState): GameState {
  const hand = end.hand;
  if (!hand) throw new Error('No hand to review');
  const deltas = hand.result?.deltas ?? [0, 0, 0, 0];
  return {
    ...end,
    phase: 'betweenHands',
    hand: null,
    dealer: hand.dealer,
    prevailingWind: hand.prevailingWind,
    handNumber: end.handNumber - 1,
    players: end.players.map((p, i) => ({ ...p, score: p.score - deltas[i] })),
    history: end.history.slice(0, -1),
  };
}

/**
 * Review the hand in `end` (its hand must have finished). `handActions` are the
 * actions taken after the deal, in order.
 */
export function reviewHand(end: GameState, handActions: readonly Action[], seat: Seat): HandReview {
  const hand = end.hand!;
  const deal: Action = { type: 'startHand', seed: hand.seed, wall: hand.wall };
  let s = applyAction(handStartState(end), deal);
  const moves: ReviewMove[] = [
    { index: 0, action: deal, seat: null, events: s.hand!.events.slice(), before: handStartState(end), after: s },
  ];
  let discards = 0;
  let claims = 0;
  let mistakes = 0;
  let inaccuracies = 0;

  handActions.forEach((action, i) => {
    const before = s;
    const actor = action.type === 'startHand' ? null : action.seat;
    let verdict: DiscardVerdict | ClaimVerdict | undefined;
    if (action.type === 'discard' && action.seat === seat) {
      verdict = judgeDiscard(getPlayerView(before, seat), action.tile);
      discards++;
    } else if (action.type === 'claim' && action.seat === seat) {
      verdict = judgeClaim(getPlayerView(before, seat), action.decision);
      claims++;
    }
    if (verdict?.grade === 'mistake') mistakes++;
    if (verdict?.grade === 'inaccuracy') inaccuracies++;
    s = applyAction(before, action);
    const events = s.hand ? s.hand.events.slice(before.hand!.events.length) : [];
    moves.push({ index: i + 1, action, seat: actor, events, before, after: s, ...(verdict ? { verdict } : {}) });
  });

  // Mark the move that fed the winning tile, if the reviewed player dealt in.
  const result = s.hand?.result;
  if (result?.type === 'win' && result.wins.some((w) => w.context.discarder === seat)) {
    for (let i = moves.length - 1; i >= 0; i--) {
      const a = moves[i].action;
      if ((a.type === 'discard' || a.type === 'kong') && a.seat === seat) {
        moves[i].dealtIn = true;
        break;
      }
    }
  }
  return { seat, moves, discards, claims, mistakes, inaccuracies };
}
