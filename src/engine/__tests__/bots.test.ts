import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createBot,
  createGame,
  createRng,
  deriveSeed,
  DIFFICULTIES,
  getPlayerView,
  HardBot,
  kindOf,
  pendingSeats,
  shouldFold,
  tilesFrom,
  type Action,
  type Difficulty,
  type GameState,
} from '..';
import { checkInvariants, k, rigged } from './helpers';

/** Play a whole game where every seat is a bot that sees only its own view. */
function botGame(seed: number, difficulty: Difficulty, settings = {}) {
  const bots = [0, 1, 2, 3].map(() => createBot(difficulty));
  let s: GameState = createGame({ seed, settings: { rounds: 1, ...settings } });
  let n = 0;
  for (; n < 50000 && s.phase !== 'gameOver'; n++) {
    let a: Action;
    if (s.phase === 'betweenHands') a = { type: 'startHand' };
    else {
      const seat = pendingSeats(s)[0];
      const view = getPlayerView(s, seat);
      a = bots[seat].chooseAction(view, { rng: createRng(deriveSeed(seed, n)) });
      expect(view.legal).toContainEqual(a);
    }
    s = applyAction(s, a);
    checkInvariants(s);
  }
  expect(s.phase).toBe('gameOver');
  return s;
}

describe('bots', () => {
  it('every difficulty can be created and plays legal moves to the end of a game', () => {
    for (const d of DIFFICULTIES) botGame(11, d.id);
  });

  it('easy bots complete games and win some hands at the default 3-faan minimum', () => {
    let wins = 0;
    let hands = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = botGame(seed, 'easy');
      hands += s.history.length;
      wins += s.history.filter((h) => h.result.type === 'win').length;
    }
    expect(wins).toBeGreaterThan(hands * 0.2);
  });

  it('always takes a win', () => {
    // Seat 1 can win on the dealer's first discard (earthly hand).
    let s = rigged({
      hands: ['9m 19p 19s ESWNCFP 5p 4s', '123m 456m 789m 46p SS', '55p 111s 222s 345s 7s 9s', '123p 789p 111m 888m 5p'],
    });
    const tile = s.hand!.players[0].concealed.find((t) => t >> 2 === 13)!; // 5p
    s = applyAction(s, { type: 'discard', seat: 0, tile });
    const a = createBot('easy').chooseAction(getPlayerView(s, 1), { rng: createRng(1) });
    expect(a).toEqual({ type: 'claim', seat: 1, decision: { type: 'win' } });
  });

  it('is deterministic for a given rng seed', () => {
    const s = applyAction(createGame({ seed: 5 }), { type: 'startHand' });
    const view = getPlayerView(s, 0);
    const pick = () => createBot('easy').chooseAction(view, { rng: createRng(99) });
    expect(pick()).toEqual(pick());
  });
});

describe('medium and hard bot decisions', () => {
  // Opponent hands chosen so no tile kind exceeds four copies with any test hand.
  const OTHERS = ['456p 789p 123s 456s F', '789s 99s 55p 66p 77p 8m 3m', '222m 333p 111p FF 7m 8m'] as const;
  const discardedKind = (a: Action) => (a.type === 'discard' ? kindOf(a.tile) : null);

  it('both throw the isolated tile that leaves a ready, scoring hand', () => {
    const s = rigged({ hands: ['123m 456p 789s 23s EE N', ...OTHERS] });
    for (const d of ['medium', 'hard'] as const) {
      const a = createBot(d).chooseAction(getPlayerView(s, 0), { rng: createRng(1) });
      expect(discardedKind(a), d).toBe(k('N'));
    }
  });

  it('hard keeps a one-suit hand together; medium plays purely for speed', () => {
    // Throwing 4p or 6s keeps Mixed One Suit (3 faan) alive. Medium, which
    // ignores value, breaks the 99m pair instead for slightly better efficiency.
    const s = rigged({ hands: ['12345m 678m 99m CC 4p 6s', ...OTHERS] });
    const hard = createBot('hard').chooseAction(getPlayerView(s, 0), { rng: createRng(1) });
    expect([k('4p'), k('6s')]).toContain(discardedKind(hard));
    const medium = createBot('medium').chooseAction(getPlayerView(s, 0), { rng: createRng(1) });
    expect(discardedKind(medium)).toBe(k('9m'));
  });

  it('both claim a scoring dragon pung that does not slow the hand', () => {
    let s = rigged({
      hands: ['9m 19p 19s ESWNCFP 5p 4s', 'CC 123m 456m 789p 2s 5s', '55p 111s 222s 345s 7s 9s', '123p 789p 111m 888m 6p'],
    });
    s = applyAction(s, { type: 'discard', seat: 0, tile: s.hand!.players[0].concealed.find((t) => kindOf(t) === k('C'))! });
    for (const d of ['medium', 'hard'] as const) {
      const a = createBot(d).chooseAction(getPlayerView(s, 1), { rng: createRng(1) });
      expect(a, d).toEqual({ type: 'claim', seat: 1, decision: { type: 'pung' } });
    }
  });

  it('hard folds against a likely big hand while medium keeps pushing', () => {
    // A poor hand (ten different terminals/honours) facing Right, who shows
    // pungs of two dragons and a chow after twelve discards, including a 9m.
    const s = rigged({ hands: ['1m 9m 4m 2p 7p 9p 1s 5s 9s ESWN P', ...OTHERS] });
    const view = getPlayerView(s, 0);
    const right = view.players[1];
    right.melds = [
      { type: 'pung', kind: k('C'), tiles: [124, 125, 126], concealed: false, claimedFrom: 2 },
      { type: 'pung', kind: k('F'), tiles: [128, 129, 130], concealed: false, claimedFrom: 2 },
      { type: 'chow', kind: k('3s'), tiles: [80, 84, 88], concealed: false, claimedFrom: 0 },
    ];
    right.concealedCount = 4;
    right.discards = tilesFrom('9m 2m 3m 6p 8p 1p 7s 8s 2s 3m 6m 5m').map((tile) => ({ tile }));

    const hard = new HardBot();
    const ha = hard.chooseAction(view, { rng: createRng(1) });
    expect(hard.lastDecision?.fold).toBe(true);
    // 9m is in Right's own discards: the safest tile. White Dragon would be the worst.
    expect(discardedKind(ha)).toBe(k('9m'));

    const ma = createBot('medium').chooseAction(view, { rng: createRng(1) });
    // Medium keeps its terminals and honours (they're its fastest route: Thirteen Orphans).
    expect(discardedKind(ma)).not.toBe(k('9m'));
  });

  it('shouldFold only fires against a likely, costly threat', () => {
    const slow = { shanten: 2, ukeire: 20, kinds: [], faan: 2, waits: [], waitValue: 0, equity: 1 };
    const quiet = { seat: 1, tenpai: 0.1, cost: 8, flushSuit: -1, hotHonours: new Set<number>(), passed: new Set<number>(), ownDiscards: new Set<number>() };
    expect(shouldFold(slow, [quiet])).toBe(false);
    expect(shouldFold(slow, [{ ...quiet, tenpai: 0.5, cost: 128 }])).toBe(true);
    // A ready, valuable hand keeps pushing against a modest threat.
    const ready = { ...slow, shanten: 0, waitValue: 50, equity: 6 };
    expect(shouldFold(ready, [{ ...quiet, tenpai: 0.5, cost: 16 }])).toBe(false);
  });
});
