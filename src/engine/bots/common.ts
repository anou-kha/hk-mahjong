/** Helpers shared by bots. */

import { countTiles, isDragon, kindOf, windKind, type TileKind } from '../tiles';
import type { Action, ClaimDecision } from '../types';
import type { PlayerView } from '../view';

export type DiscardAction = Extract<Action, { type: 'discard' }>;
export type KongAction = Extract<Action, { type: 'kong' }>;
export type ClaimAction = Extract<Action, { type: 'claim' }>;

export function findWin(view: PlayerView): Action | undefined {
  return view.legal.find((a) => a.type === 'selfDrawWin' || (a.type === 'claim' && a.decision.type === 'win'));
}

export function findClaim<T extends ClaimDecision['type']>(view: PlayerView, type: T): ClaimAction[] {
  return view.legal.filter((a): a is ClaimAction => a.type === 'claim' && a.decision.type === type);
}

export function passAction(view: PlayerView): ClaimAction | undefined {
  return findClaim(view, 'pass')[0];
}

export function discardActions(view: PlayerView): DiscardAction[] {
  return view.legal.filter((a): a is DiscardAction => a.type === 'discard');
}

export function kongActions(view: PlayerView): KongAction[] {
  return view.legal.filter((a): a is KongAction => a.type === 'kong');
}

export function myConcealed(view: PlayerView): number[] {
  return view.players[view.seat].concealed ?? [];
}

export function myCounts(view: PlayerView): number[] {
  return countTiles(myConcealed(view));
}

/** Honour kinds whose pung scores faan for this player (dragons, seat wind, prevailing wind). */
export function isValuableHonour(view: PlayerView, k: TileKind): boolean {
  return isDragon(k) || k === windKind(view.players[view.seat].seatWind) || k === windKind(view.prevailingWind);
}

/** Kind of the tile under claim, if a claim window is open. */
export function claimKind(view: PlayerView): TileKind | null {
  const step = view.step;
  return step && (step.type === 'claims' || step.type === 'robKong') ? kindOf(step.tile) : null;
}
