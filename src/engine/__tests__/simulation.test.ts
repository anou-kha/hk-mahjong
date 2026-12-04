import { describe, expect, it } from 'vitest';
import {
  applyAction,
  countTiles,
  createGame,
  createRng,
  isWinningShape,
  kindOf,
  legalActions,
  pendingSeats,
  type Action,
  type GameState,
  type Rng,
  type Settings,
} from '..';
import { checkInvariants } from './helpers';

/**
 * A crude hand-building player, good enough to finish hands so the simulation
 * covers wins, claims and kongs (real bots arrive in milestones 3-4). It wins
 * whenever it can, often claims, and discards its least-connected tile.
 */
function chooseAction(s: GameState, rng: Rng): Action {
  const seat = pendingSeats(s)[0];
  const actions = legalActions(s, seat);
  expect(actions.length).toBeGreaterThan(0);
  const pick = (pred: (a: Action) => boolean) => actions.filter(pred);
  const isClaim = (t: string) => (a: Action) => a.type === 'claim' && a.decision.type === t;

  const win = pick((a) => a.type === 'selfDrawWin' || isClaim('win')(a));
  if (win.length) return win[0];
  const kongs = pick((a) => a.type === 'kong' || isClaim('kong')(a));
  if (kongs.length && rng.next() < 0.7) return kongs[rng.int(kongs.length)];
  const pungs = pick(isClaim('pung'));
  if (pungs.length && rng.next() < 0.7) return pungs[0];
  const chows = pick(isClaim('chow'));
  if (chows.length && rng.next() < 0.3) return chows[rng.int(chows.length)];
  const pass = pick(isClaim('pass'));
  if (pass.length) return pass[0];

  const hand = s.hand!.players[seat].concealed;
  const counts = countTiles(hand);
  const score = (k: number) => {
    let v = (counts[k] - 1) * 3;
    if (k < 27) {
      const r = k % 9;
      if (r > 0) v += counts[k - 1] * 2;
      if (r < 8) v += counts[k + 1] * 2;
      if (r > 1) v += counts[k - 2];
      if (r < 7) v += counts[k + 2];
    }
    return v + rng.next();
  };
  const discards = pick((a) => a.type === 'discard') as Extract<Action, { type: 'discard' }>[];
  return discards.reduce((best, a) => (score(kindOf(a.tile)) < score(kindOf(best.tile)) ? a : best));
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

interface PlayOptions {
  settings?: Partial<Settings>;
  freeze?: boolean;
}

function playGame(seed: number, opts: PlayOptions = {}): { state: GameState; actions: Action[] } {
  const rng = createRng(seed ^ 0xabcdef);
  let s = createGame({ seed, settings: { rounds: 1, ...opts.settings } });
  const actions: Action[] = [];
  for (let n = 0; n < 50000 && s.phase !== 'gameOver'; n++) {
    const a: Action = s.phase === 'betweenHands' ? { type: 'startHand' } : chooseAction(s, rng);
    actions.push(a);
    s = applyAction(opts.freeze ? deepFreeze(s) : s, a);
    checkInvariants(s);
  }
  expect(s.phase).toBe('gameOver');
  // Points are only ever transferred: the total never changes.
  expect(s.players.reduce((n, p) => n + p.score, 0)).toBeCloseTo(4 * s.settings.startingPoints);
  for (const h of s.history) expect(h.result.deltas.reduce((x, y) => x + y)).toBeCloseTo(0);
  return { state: s, actions };
}

describe('random-play simulation', () => {
  it('plays complete games with every invariant holding after every action', () => {
    const tally = { hands: 0, wins: 0, selfDrawn: 0, draws: 0, claimedMelds: 0, kongs: 0, kongReplacement: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      const { state } = playGame(seed);
      for (const h of state.history) {
        tally.hands++;
        if (h.result.type === 'draw') {
          tally.draws++;
          continue;
        }
        expect(h.result.wins).toHaveLength(1);
        for (const w of h.result.wins) {
          tally.wins++;
          if (w.context.selfDrawn) tally.selfDrawn++;
          if (w.context.kongReplacement) tally.kongReplacement++;
          tally.claimedMelds += w.melds.filter((m) => m.claimedTile !== undefined).length;
          tally.kongs += w.melds.filter((m) => m.type === 'kong').length;
          // Every recorded win really is a 14-tile winning hand.
          expect(w.concealed.length + 3 * w.melds.length).toBe(14);
          expect(isWinningShape(countTiles(w.concealed), w.melds.length)).toBe(true);
          expect(w.score.faan).toBeGreaterThanOrEqual(state.settings.minFaan);
          expect(w.score.faan).toBeLessThanOrEqual(state.settings.faanCap);
          expect(w.payment.reduce((x, y) => x + y)).toBe(0);
          expect(w.payment[w.seat]).toBeGreaterThan(0);
        }
      }
    }
    // The simulation should exercise a healthy mix of outcomes.
    expect(tally.wins).toBeGreaterThan(30);
    expect(tally.draws).toBeGreaterThan(0);
    expect(tally.selfDrawn).toBeGreaterThan(0);
    expect(tally.claimedMelds).toBeGreaterThan(0);
    expect(tally.kongs).toBeGreaterThan(0);
  });

  it('is fully deterministic: same seed and same choices give the same game', () => {
    const a = playGame(4242);
    const b = playGame(4242);
    expect(b.actions).toEqual(a.actions);
    expect(JSON.stringify(b.state)).toBe(JSON.stringify(a.state));
  });

  it('never mutates its input (every state deep-frozen before the next action)', () => {
    playGame(77, { freeze: true });
  });

  it('holds with multiple winners, a reserved dead wall, and no dealer retention on draws', () => {
    for (let seed = 100; seed < 106; seed++) {
      playGame(seed, { settings: { multipleWinners: true, reservedTiles: 16, dealerKeepsOnDraw: false } });
    }
  });
});
