import { describe, expect, it } from 'vitest';
import { applyAction, buildWall, createGame, getPlayerView, kindOf, type Action } from '../../engine';
import { skipsWin, winAvailable } from './ConfirmSkipWin';

describe('passing up a win', () => {
  // Left (seat 3) deals and discards 5p, which completes your hand.
  const game = createGame({ seed: 1, playerNames: ['You', 'Right', 'Across', 'Left'] });
  game.dealer = 3;
  const wall = buildWall({
    dealer: 3,
    hands: ['123m 456m 789m 46p SS', '55p 111s 222s 345s 7s 9s', '123p 789p 111m 888m 6p', '9m 19p 19s ESWNCFP 5p 4s'],
  });
  const dealt = applyAction(game, { type: 'startHand', wall });
  const fivePin = dealt.hand!.players[3].concealed.find((t) => kindOf(t) === 13)!;
  const state = applyAction(dealt, { type: 'discard', seat: 3, tile: fivePin });
  const view = getPlayerView(state, 0);
  const claim = (type: 'win' | 'pass' | 'chow' | 'pung' | 'kong'): Action | undefined =>
    view.legal.find((a) => a.type === 'claim' && a.decision.type === type);

  it('sees the win and flags every other choice', () => {
    expect(winAvailable(view)).toEqual(claim('win'));
    expect(skipsWin(view, claim('win')!)).toBe(false);
    expect(skipsWin(view, claim('pass')!)).toBe(true);
    const others = view.legal.filter((a) => a.type === 'claim' && a.decision.type !== 'win');
    expect(others.length).toBeGreaterThan(0);
    for (const a of others) expect(skipsWin(view, a)).toBe(true);
  });

  it('flags nothing when there is no win', () => {
    const before = getPlayerView(dealt, 0);
    expect(winAvailable(before)).toBeUndefined();
    for (const a of before.legal) expect(skipsWin(before, a)).toBe(false);
  });
});
