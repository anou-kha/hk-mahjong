import { describe, expect, it } from 'vitest';
import { applyAction, buildWall, createGame, getPlayerView, kindOf, type GameState, type HandResult } from '../../engine';
import { cuesFor } from './cues';

describe('sound cues', () => {
  const deal = (): GameState =>
    applyAction(createGame({ seed: 1 }), {
      type: 'startHand',
      wall: buildWall({
        hands: ['1f 9m 19p 19s ESWNCFP 5p', '123m 456m 789m 46p SS', '55p 111s 222s 345s 7s 9s', '123p 789p 111m 888m 5p'],
        replacements: '4s',
      }),
    });

  it('plays the shuffle for a deal, but not a flower sound for flowers set aside while dealing', () => {
    const view = getPlayerView(deal(), 0);
    expect(cuesFor({ me: 0, log: view.log, from: 0, result: null })).toEqual(['shuffle']);
  });

  it('clacks on a discard, slams on a claim, and plays one result sound', () => {
    let s = deal();
    const fivePin = s.hand!.players[0].concealed.find((t) => kindOf(t) === 13)!;
    s = applyAction(s, { type: 'discard', seat: 0, tile: fivePin });
    const before = s.hand!.events.length;
    for (const seat of [1, 2, 3]) s = applyAction(s, { type: 'claim', seat, decision: { type: seat === 2 ? 'pung' : 'pass' } });
    const view = getPlayerView(s, 0);
    expect(cuesFor({ me: 0, log: view.log, from: before - 1, result: view.result })).toEqual(['discard', 'pung']);
  });

  it('chooses the result sound from your point of view', () => {
    const win = (seat: number, discarder: number | null, limit = false) =>
      ({
        type: 'win',
        deltas: [0, 0, 0, 0],
        wins: [{ seat, context: { discarder, selfDrawn: discarder === null }, score: { limit } }],
      }) as unknown as HandResult;
    const log = [{ type: 'win', seat: 1, selfDrawn: false, tile: 0, from: 0 }] as const;
    const cue = (r: HandResult, me = 0) => cuesFor({ me, log: [...log], from: 0, result: r });
    expect(cue(win(0, 2))).toEqual(['winMine']);
    expect(cue(win(0, null, true))).toEqual(['winLimit']);
    expect(cue(win(1, 0))).toEqual(['dealtIn']);
    expect(cue(win(1, 2))).toEqual(['winOther']);
  });
});
