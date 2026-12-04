/**
 * Bot-vs-bot matches for measuring strength. One "test" bot plays against three
 * "baseline" bots; the test seat rotates across games so seat/dealer luck
 * evens out. Deterministic for a given seed range.
 */

import { applyAction, createGame, pendingSeats } from '../game';
import { createRng, deriveSeed } from '../rng';
import type { Settings } from '../settings';
import type { GameState } from '../types';
import { getPlayerView } from '../view';
import { createBot } from './index';
import type { Bot, Difficulty } from './types';

/** A difficulty, or a factory for a custom bot (e.g. a variant under test). */
export type BotSpec = Difficulty | (() => Bot);
const make = (spec: BotSpec): Bot => (typeof spec === 'function' ? spec() : createBot(spec));

export interface SeatStats {
  hands: number;
  points: number;
  wins: number;
  selfDrawn: number;
  dealIns: number;
  faanTotal: number;
  decisions: number;
  decisionMs: number;
}

export interface MatchResult {
  test: SeatStats;
  baseline: SeatStats;
  games: number;
}

const empty = (): SeatStats => ({ hands: 0, points: 0, wins: 0, selfDrawn: 0, dealIns: 0, faanTotal: 0, decisions: 0, decisionMs: 0 });

export function runMatch(
  test: BotSpec,
  baseline: BotSpec,
  games: number,
  opts: { seed?: number; settings?: Partial<Settings> } = {},
): MatchResult {
  const result: MatchResult = { test: empty(), baseline: empty(), games };
  for (let g = 0; g < games; g++) {
    const testSeat = g % 4;
    const seed = deriveSeed(opts.seed ?? 1, g);
    const bots = [0, 1, 2, 3].map((s) => make(s === testSeat ? test : baseline));
    let s: GameState = createGame({ seed, settings: { rounds: 1, ...opts.settings } });
    for (let n = 0; s.phase !== 'gameOver' && n < 100000; n++) {
      if (s.phase === 'betweenHands') {
        s = applyAction(s, { type: 'startHand' });
        continue;
      }
      const seat = pendingSeats(s)[0];
      const t0 = performance.now();
      const action = bots[seat].chooseAction(getPlayerView(s, seat), { rng: createRng(deriveSeed(seed, n)) });
      const stats = seat === testSeat ? result.test : result.baseline;
      stats.decisionMs += performance.now() - t0;
      stats.decisions++;
      s = applyAction(s, action);
    }
    for (const h of s.history) {
      for (let seat = 0; seat < 4; seat++) {
        const st = seat === testSeat ? result.test : result.baseline;
        st.hands++;
        st.points += h.result.deltas[seat];
        if (h.result.type !== 'win') continue;
        const w = h.result.wins.find((x) => x.seat === seat);
        if (w) {
          st.wins++;
          st.faanTotal += w.score.faan;
          if (w.context.selfDrawn) st.selfDrawn++;
        }
        if (h.result.wins.some((x) => x.context.discarder === seat)) st.dealIns++;
      }
    }
  }
  return result;
}

export function summarise(s: SeatStats) {
  return {
    pointsPerHand: s.points / s.hands,
    winRate: s.wins / s.hands,
    dealInRate: s.dealIns / s.hands,
    avgFaan: s.wins ? s.faanTotal / s.wins : 0,
    selfDrawPct: s.wins ? s.selfDrawn / s.wins : 0,
    msPerDecision: s.decisionMs / Math.max(1, s.decisions),
  };
}
