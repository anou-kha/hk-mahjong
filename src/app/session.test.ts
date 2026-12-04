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
