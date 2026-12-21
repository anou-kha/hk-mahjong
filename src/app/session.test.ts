import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAction, buildWall, createGame, kindOf, pendingSeats, replay } from '../engine';
import { DEFAULT_CONFIG, type AppConfig } from './config';
import { GameSession, HUMAN_SEAT } from './session';
import type { SavedGame } from './storage';

const config: AppConfig = { ...DEFAULT_CONFIG, settings: { ...DEFAULT_CONFIG.settings, rounds: 1 } };

describe('GameSession', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Play as the human: discard the first tile when asked, never claim. */
  function playHand(session: GameSession) {
    session.nextHand();
    for (let i = 0; i < 5000 && session.getSnapshot().state.phase === 'playing'; i++) {
      const snap = session.getSnapshot();
      const step = snap.state.hand!.step;
      if (step.type === 'discard' && step.seat === HUMAN_SEAT) {
        expect(session.act({ type: 'discard', seat: HUMAN_SEAT, tile: snap.view.players[0].concealed![0] })).toBe(true);
      } else {
        vi.advanceTimersByTime(1000);
      }
    }
  }

  it('lets bots play on their own and waits for the human', () => {
    const session = GameSession.newGame(config, 123);
    session.nextHand();
    // Human is the first dealer: the game waits for a discard.
    vi.advanceTimersByTime(10_000);
    const snap = session.getSnapshot();
    expect(snap.state.hand!.step).toMatchObject({ type: 'discard', seat: HUMAN_SEAT });
    expect(snap.actionCount).toBe(1);
    // After discarding, bots take their turns until it's the human's turn again.
    session.act({ type: 'discard', seat: 0, tile: snap.view.players[0].concealed![0] });
    vi.advanceTimersByTime(10_000);
    const later = session.getSnapshot();
    expect(later.actionCount).toBeGreaterThan(3);
    expect(later.state.phase === 'playing' ? pendingSeats(later.state) : [HUMAN_SEAT]).toContain(HUMAN_SEAT);
    session.dispose();
  });

  it('plays a full hand; the saved action log replays to the same state', () => {
    let saved: SavedGame | null = null;
    const session = GameSession.newGame(config, 77, { persist: (g) => (saved = g) });
    playHand(session);
    const state = session.getSnapshot().state;
    expect(state.phase).not.toBe('playing');
    expect(saved!.state).toBe(state);
    const initial = createGame({ seed: 77, settings: config.settings, playerNames: state.players.map((p) => p.name) });
    expect(replay(initial, saved!.actions)).toEqual(state);
    session.dispose();
  });

  it('auto-passes the human claim prompt when the timer runs out', () => {
    // Find a game where the human gets a claim prompt, then let it expire.
    for (let seed = 1; seed < 200; seed++) {
      const session = GameSession.newGame(config, seed);
      session.nextHand();
      for (let i = 0; i < 3000 && session.getSnapshot().state.phase === 'playing'; i++) {
        const snap = session.getSnapshot();
        const step = snap.state.hand!.step;
        if (step.type === 'discard' && step.seat === HUMAN_SEAT) {
          session.act({ type: 'discard', seat: 0, tile: snap.view.players[0].concealed![0] });
        } else if (snap.claimDeadline !== null) {
          // The window may have opened part-way through the last timer advance.
          const remaining = snap.claimDeadline - Date.now();
          expect(remaining).toBeGreaterThan(config.claimSeconds * 1000 - 1000);
          expect(remaining).toBeLessThanOrEqual(config.claimSeconds * 1000);
          vi.advanceTimersByTime(remaining - 1);
          expect(session.getSnapshot().state.hand!.step).toEqual(step); // still waiting
          vi.advanceTimersByTime(1);
          expect(session.getSnapshot().state.hand!.step).not.toEqual(step);
          expect(session.gameActions.at(-1)).toMatchObject({ seat: 0, decision: { type: 'pass' } });
          session.dispose();
          return;
        } else {
          vi.advanceTimersByTime(1000);
        }
      }
      session.dispose();
    }
    throw new Error('no claim prompt found');
  });

  it('rejects illegal human actions', () => {
    const session = GameSession.newGame(config, 5);
    session.nextHand();
    expect(session.act({ type: 'discard', seat: 1, tile: 0 })).toBe(false);
    expect(session.act({ type: 'selfDrawWin', seat: 0 })).toBe(false);
    session.dispose();
  });
});

describe('claim timer and wins', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('never auto-passes a winning tile', () => {
    // Left (seat 3) deals and discards 5p, which completes your hand.
    const game = createGame({ seed: 1, settings: config.settings, playerNames: ['You', 'Right', 'Across', 'Left'] });
    game.dealer = 3;
    const wall = buildWall({
      dealer: 3,
      hands: ['123m 456m 789m 46p SS', '55p 111s 222s 345s 7s 9s', '123p 789p 111m 888m 6p', '9m 19p 19s ESWNCFP 5p 4s'],
    });
    let state = applyAction(game, { type: 'startHand', wall });
    const fivePin = state.hand!.players[3].concealed.find((t) => kindOf(t) === 13)!;
    state = applyAction(state, { type: 'discard', seat: 3, tile: fivePin });
    const session = GameSession.restore({ version: 1, config, state, actions: [] });
    const snap = session.getSnapshot();
    expect(snap.view.step).toMatchObject({ type: 'claims', myOptions: { win: true } });
    expect(snap.claimDeadline).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(session.getSnapshot().view.legal).toContainEqual({ type: 'claim', seat: 0, decision: { type: 'win' } });
    session.dispose();
  });
});

describe('undo', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const undoConfig: AppConfig = { ...config, undo: true };

  /** Play on as the human (discard the first tile, never claim) until the hand ends. */
  function finishHand(session: GameSession) {
    for (let i = 0; i < 5000 && session.getSnapshot().state.phase === 'playing'; i++) {
      const snap = session.getSnapshot();
      const step = snap.state.hand!.step;
      if (step.type === 'discard' && step.seat === HUMAN_SEAT) {
        expect(session.act({ type: 'discard', seat: HUMAN_SEAT, tile: snap.view.players[0].concealed![0] })).toBe(true);
      } else {
        vi.advanceTimersByTime(1000);
      }
    }
  }

  /** Advance until it is the human's turn to discard. */
  function untilMyTurn(session: GameSession) {
    for (let i = 0; i < 200; i++) {
      const step = session.getSnapshot().state.hand?.step;
      if (step?.type === 'discard' && step.seat === HUMAN_SEAT) return;
      vi.advanceTimersByTime(1000);
    }
    throw new Error('never my turn');
  }

  it('does nothing when undo is turned off', () => {
    const session = GameSession.newGame(config, 9);
    session.nextHand();
    const snap = session.getSnapshot();
    session.act({ type: 'discard', seat: 0, tile: snap.view.players[0].concealed![0] });
    expect(session.getSnapshot().canUndo).toBe(false);
    expect(session.undo()).toBe(false);
    session.dispose();
  });

  it('rewinds to just before your last decision, bot moves included, and replays the same way', () => {
    const session = GameSession.newGame(undoConfig, 31);
    session.nextHand();
    expect(session.getSnapshot().canUndo).toBe(false);
    untilMyTurn(session);
    const start = session.getSnapshot().state;
    const first = session.getSnapshot().view.players[0].concealed![0];
    session.act({ type: 'discard', seat: 0, tile: first });
    untilMyTurn(session);
    const before = session.getSnapshot();
    const tile = before.view.players[0].concealed![0];
    session.act({ type: 'discard', seat: 0, tile });
    vi.advanceTimersByTime(5000);
    const after = session.getSnapshot();
    expect(after.actionCount).toBeGreaterThan(before.actionCount + 1);

    expect(session.undo()).toBe(true);
    const undone = session.getSnapshot();
    expect(undone.state).toEqual(before.state);
    expect(undone.actionCount).toBe(before.actionCount);
    expect(session.undoUsedThisHand).toBe(true);

    // Same move again: the bots answer exactly as before.
    session.act({ type: 'discard', seat: 0, tile });
    vi.advanceTimersByTime(5000);
    expect(session.getSnapshot().state).toEqual(after.state);

    // Undo is repeatable (claim passes count as decisions too), back to the
    // first decision of the hand, but no further.
    let undos = 0;
    while (session.getSnapshot().canUndo && undos < 50) {
      expect(session.undo()).toBe(true);
      undos++;
    }
    expect(undos).toBeGreaterThanOrEqual(2);
    expect(session.getSnapshot().state).toEqual(start);
    expect(session.getSnapshot().canUndo).toBe(false);
    expect(session.undo()).toBe(false);
    session.dispose();
  });

  it('takes back a finished hand, removes its stats record, and does not record it again', () => {
    const ended: number[] = [];
    const unrecorded: { hand: boolean; game: boolean }[] = [];
    const session = GameSession.newGame(undoConfig, 77, {
      onHandEnd: (s) => ended.push(s.handNumber),
      onUnrecord: (_s, what) => unrecorded.push(what),
    });
    session.nextHand();
    finishHand(session);
    const end = session.getSnapshot().state;
    expect(end.hand!.result).not.toBeNull();
    expect(ended).toEqual([1]);

    expect(session.getSnapshot().canUndo).toBe(true);
    expect(session.undo()).toBe(true);
    expect(session.getSnapshot().state.hand!.result).toBeNull();
    expect(session.getSnapshot().state.phase).toBe('playing');
    expect(unrecorded).toEqual([{ hand: true, game: false }]);

    // Playing the same moves reaches the same end, which is not recorded again.
    finishHand(session);
    expect(session.getSnapshot().state).toEqual(end);
    expect(ended).toEqual([1]);

    // Undoing it a second time doesn't try to remove a record that isn't there.
    session.undo();
    expect(unrecorded).toHaveLength(1);
    session.dispose();
  });

  it('does not reach back into the previous hand', () => {
    const session = GameSession.newGame(undoConfig, 77);
    session.nextHand();
    finishHand(session);
    session.nextHand();
    // Nothing of yours to take back yet in the new hand.
    const step = session.getSnapshot().state.hand!.step;
    if (!(step.type === 'discard' && step.seat === HUMAN_SEAT)) {
      expect(session.getSnapshot().canUndo).toBe(false);
      expect(session.undo()).toBe(false);
    }
    expect(session.getSnapshot().state.handNumber).toBe(2);
    session.dispose();
  });

  it('remembers undone hands across a reload, and can still undo after one', () => {
    let saved: SavedGame | null = null;
    const ended: number[] = [];
    const session = GameSession.newGame(undoConfig, 31, { persist: (g) => (saved = g) });
    session.nextHand();
    untilMyTurn(session);
    session.act({ type: 'discard', seat: 0, tile: session.getSnapshot().view.players[0].concealed![0] });
    vi.advanceTimersByTime(3000);
    session.undo();
    expect(saved!.undoneHands).toEqual([1]);
    const before = session.getSnapshot().state;
    session.dispose();

    const restored = GameSession.restore(saved!, { onHandEnd: (s) => ended.push(s.handNumber) });
    expect(restored.undoUsedThisHand).toBe(true);
    expect(restored.getSnapshot().state).toEqual(before);
    // Undo after a reload rebuilds the hand from the action log.
    untilMyTurn(restored);
    const mid = restored.getSnapshot().state;
    restored.act({ type: 'discard', seat: 0, tile: restored.getSnapshot().view.players[0].concealed![0] });
    vi.advanceTimersByTime(3000);
    expect(restored.undo()).toBe(true);
    expect(restored.getSnapshot().state).toEqual(mid);
    finishHand(restored);
    expect(ended).toEqual([]);
    restored.dispose();
  });

  it('takes back the end of the game too, and leaves the game out of stats', () => {
    // Find a game whose last hand had a decision of yours to take back.
    for (let seed = 5; seed < 25; seed++) {
      const games: number[] = [];
      const unrecorded: { hand: boolean; game: boolean }[] = [];
      const session = GameSession.newGame(undoConfig, seed, {
        onGameEnd: (s) => games.push(s.seed),
        onUnrecord: (_s, what) => unrecorded.push(what),
      });
      for (let h = 0; h < 40 && session.getSnapshot().state.phase !== 'gameOver'; h++) {
        session.nextHand();
        finishHand(session);
      }
      expect(session.getSnapshot().state.phase).toBe('gameOver');
      expect(games).toHaveLength(1);
      if (!session.getSnapshot().canUndo) {
        session.dispose();
        continue;
      }
      session.undo();
      expect(session.getSnapshot().state.phase).toBe('playing');
      expect(unrecorded).toEqual([{ hand: true, game: true }]);
      finishHand(session);
      expect(session.getSnapshot().state.phase).toBe('gameOver');
      expect(games).toHaveLength(1);
      session.dispose();
      return;
    }
    throw new Error('no game found whose last hand you could undo');
  });
});
