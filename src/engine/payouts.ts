/**
 * Converting faan to points and settling a hand.
 *
 *   Full spicy: points = 2^faan.
 *   Half spicy: 2^faan up to 4 faan, then doubling every two faan with the odd
 *               faan in between worth 1.5x (5 -> 24, 6 -> 32, 7 -> 48, ...).
 *
 * Who pays (`table value` = points for the winner's faan):
 *   - Self-drawn: each of the other three pays half the table value
 *     (the winner collects 1.5x).
 *   - Discard win, `discarderPaysAll`: the discarder pays the full table value.
 *   - Discard win, `discarderPaysHalf`: the discarder pays half, the other two
 *     players a quarter each.
 * Robbing a kong is settled like a discard by the kong declarer.
 */

import type { Settings } from './settings';
import type { WinContext } from './types';

export function faanPoints(faan: number, scheme: Settings['payoutScheme']): number {
  if (scheme === 'fullSpicy' || faan <= 4) return 2 ** faan;
  const base = 2 ** (4 + Math.floor((faan - 4) / 2));
  return (faan - 4) % 2 === 0 ? base : base * 1.5;
}

export interface Settleable {
  faan: number;
  context: Pick<WinContext, 'seat' | 'selfDrawn' | 'discarder'>;
}

/** Point changes for one win, indexed by seat. Always sums to zero. */
export function settleWin(win: Settleable, settings: Pick<Settings, 'payoutScheme' | 'discardPayment'>): number[] {
  const deltas = [0, 0, 0, 0];
  const value = faanPoints(win.faan, settings.payoutScheme);
  const winner = win.context.seat;
  const charge = (seat: number, amount: number) => {
    deltas[seat] -= amount;
    deltas[winner] += amount;
  };
  if (win.context.selfDrawn || win.context.discarder === null) {
    for (let s = 0; s < 4; s++) if (s !== winner) charge(s, value / 2);
    return deltas;
  }
  const discarder = win.context.discarder;
  if (settings.discardPayment === 'discarderPaysAll') {
    charge(discarder, value);
  } else {
    charge(discarder, value / 2);
    for (let s = 0; s < 4; s++) if (s !== winner && s !== discarder) charge(s, value / 4);
  }
  return deltas;
}

/** Sum of the settlements for every winner of a hand. */
export function settleHand(wins: readonly Settleable[], settings: Pick<Settings, 'payoutScheme' | 'discardPayment'>): number[] {
  const total = [0, 0, 0, 0];
  for (const w of wins) settleWin(w, settings).forEach((d, i) => (total[i] += d));
  return total;
}
