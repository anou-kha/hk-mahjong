import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from './config';
import { GameSession, HUMAN_SEAT } from './session';
import { handRecord, perGame, summarise, type HandRecord, type StatsStore } from './stats';

const hand = (over: Partial<HandRecord>): HandRecord => ({
  t: 0,
  game: 1,
  difficulty: 'easy',
  outcome: 'otherWin',
  faan: null,
  points: 0,
  discards: 10,
  mistakes: 0,
  inaccuracies: 0,
  ...over,
});

describe('stats aggregation', () => {
  it('summarises rates, faan and accuracy', () => {
    const hands = [
      hand({ outcome: 'selfDrawn', faan: 4, points: 24, mistakes: 1 }),
      hand({ outcome: 'wonOnDiscard', faan: 6, points: 32 }),
      hand({ outcome: 'dealtIn', points: -16, mistakes: 2 }),
      hand({ outcome: 'draw' }),
    ];
    const s = summarise(hands, []);
    expect(s).toMatchObject({ hands: 4, wins: 2, winRate: 0.5, dealInRate: 0.25, selfDrawPct: 0.5, avgFaan: 5, pointsPerHand: 10 });
    expect(s.accuracy).toBeCloseTo(1 - 3 / 40);
    expect(s.mistakesPer10).toBeCloseTo(0.75);
  });

  it('is safe with no data', () => {
    expect(summarise([], [])).toMatchObject({ hands: 0, winRate: 0, avgFaan: 0, accuracy: 1 });
  });

  it('groups hands into games in play order', () => {
    const store: StatsStore = {
      version: 1,
      hands: [hand({ game: 7, points: 8 }), hand({ game: 7, outcome: 'dealtIn', points: -8 }), hand({ game: 3, outcome: 'selfDrawn', points: 12 })],
      games: [{ t: 0, game: 7, difficulty: 'easy', score: 0, rank: 2, hands: 2 }],
    };
    expect(perGame(store).map((g) => [g.game, g.index, g.hands, g.points, g.dealInRate, g.finished, g.rank])).toEqual([
      [7, 1, 2, 0, 0.5, true, 2],
      [3, 2, 1, 12, 0, false, null],
    ]);
  });
});

describe('session hooks', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('reports each finished hand once, with a review of the human discards', () => {
    const records: HandRecord[] = [];
    const config = { ...DEFAULT_CONFIG, settings: { ...DEFAULT_CONFIG.settings, rounds: 1 as const }, difficulty: 'medium' as const };
    const session = GameSession.newGame(config, 2024, {
      onHandEnd: (state, review) => {
        expect(review).not.toBeNull();
        records.push(handRecord(state, HUMAN_SEAT, 'medium', review));
      },
    });
    for (let hands = 0; hands < 2; hands++) {
      session.nextHand();
      for (let i = 0; i < 5000 && session.getSnapshot().state.phase === 'playing'; i++) {
        const snap = session.getSnapshot();
        const step = snap.state.hand!.step;
        if (step.type === 'discard' && step.seat === HUMAN_SEAT) {
          session.act({ type: 'discard', seat: 0, tile: snap.view.players[0].concealed![0] });
        } else vi.advanceTimersByTime(1000);
      }
      if (session.getSnapshot().state.phase === 'gameOver') break;
    }
    expect(records.length).toBeGreaterThanOrEqual(1);
    const state = session.getSnapshot().state;
    // The review is cached and matches the hand the human played.
    expect(session.reviewCurrentHand()).toBe(session.reviewCurrentHand());
    expect(session.reviewCurrentHand()!.discards).toBe(records.at(-1)!.discards);
    expect(records.at(-1)!.points).toBe(state.hand!.result!.deltas[0]);
    session.dispose();
  });
});

describe('removing records after an undo', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("removes only the game's latest hand, and the game record", async () => {
    const { loadStats, recordGame, recordHand, unrecordGame, unrecordLastHand } = await import('./stats');
    recordHand(hand({ game: 1, t: 1 }));
    recordHand(hand({ game: 2, t: 2 }));
    recordHand(hand({ game: 1, t: 3 }));
    recordHand(hand({ game: 2, t: 4 }));
    recordGame({ t: 5, game: 1, difficulty: 'easy', score: 0, rank: 1, hands: 2 });
    recordGame({ t: 6, game: 2, difficulty: 'easy', score: 0, rank: 1, hands: 2 });
    unrecordLastHand(1);
    unrecordGame(1);
    const s = loadStats();
    expect(s.hands.map((h) => h.t)).toEqual([1, 2, 4]);
    expect(s.games.map((g) => g.game)).toEqual([2]);
  });
});
