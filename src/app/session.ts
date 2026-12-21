/**
 * A local game session: one human seat plus bots. This is the only place with
 * timers. It feeds actions into the pure engine reducer, lets bots act after a
 * short delay, auto-passes the human's claim prompt when its timer runs out,
 * and persists after every action. React subscribes via subscribe/getSnapshot.
 */

import {
  applyAction,
  createBot,
  createGame,
  createRng,
  deriveSeed,
  getPlayerView,
  pendingSeats,
  randomSeed,
  replay,
  reviewHand,
  type Action,
  type Bot,
  type GameState,
  type HandReview,
  type PlayerView,
  type Seat,
} from '../engine';
import { BOT_DELAYS, type AppConfig } from './config';
import type { SavedGame } from './storage';

export const HUMAN_SEAT: Seat = 0;

export interface SessionSnapshot {
  state: GameState;
  /** What the human is allowed to see. Render from this, not from `state`. */
  view: PlayerView;
  config: AppConfig;
  /** When the human's claim prompt auto-passes (epoch ms), if one is open. */
  claimDeadline: number | null;
  actionCount: number;
  /** Undo is on and there is a decision of yours in this hand to take back. */
  canUndo: boolean;
}

export interface SessionOptions {
  persist?: (game: SavedGame) => void;
  /** Called once when a hand finishes, with the review of the human's play. Not called for a hand in which you used undo. */
  onHandEnd?: (state: GameState, review: HandReview | null) => void;
  /** Called once when the game finishes. Not called for a game in which you used undo. */
  onGameEnd?: (state: GameState) => void;
  /**
   * Called when an undo takes back the end of a hand (or of the game) that was
   * already reported to onHandEnd (onGameEnd), so its record can be removed.
   */
  onUnrecord?: (state: GameState, what: { hand: boolean; game: boolean }) => void;
}

type Listener = () => void;

export class GameSession {
  private state: GameState;
  private readonly actions: Action[];
  private readonly bots: (Bot | null)[];
  private readonly listeners = new Set<Listener>();
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private claimTimer: ReturnType<typeof setTimeout> | null = null;
  private claimDeadline: number | null = null;
  private snapshot: SessionSnapshot;
  private disposed = false;
  private reviewCache: { handNumber: number; review: HandReview } | null = null;
  /** Hand numbers in which you used undo: left out of stats. */
  private readonly undoneHands: Set<number>;
  /** The state just before the current hand's deal, and the index of that deal in `actions`. */
  private handBase: { index: number; state: GameState } | null = null;

  static newGame(config: AppConfig, seed: number = randomSeed(), options: SessionOptions = {}): GameSession {
    // Play passes 0 -> 1 -> 2 -> 3, so seat 1 sits on your right and seat 3
    // (whose discards you can chow) on your left.
    const names = [config.playerName || 'You', 'Right', 'Across', 'Left'];
    const state = createGame({ seed, settings: config.settings, playerNames: names });
    return new GameSession(config, state, [], options);
  }

  static restore(saved: SavedGame, options: SessionOptions = {}): GameSession {
    return new GameSession(saved.config, saved.state, saved.actions, options, saved.undoneHands);
  }

  private constructor(
    readonly config: AppConfig,
    state: GameState,
    actions: Action[],
    private readonly options: SessionOptions,
    undoneHands: readonly number[] = [],
  ) {
    this.state = state;
    this.actions = [...actions];
    this.undoneHands = new Set(undoneHands);
    this.bots = [0, 1, 2, 3].map((s) => (s === HUMAN_SEAT ? null : createBot(config.difficulty)));
    this.snapshot = this.buildSnapshot();
    this.schedule();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): SessionSnapshot => this.snapshot;

  get gameActions(): readonly Action[] {
    return this.actions;
  }

  /** Actions taken in the current hand after the deal. */
  handActions(): Action[] {
    const start = this.actions.map((a) => a.type).lastIndexOf('startHand');
    return this.actions.slice(start + 1);
  }

  /** Review of the human's play in the hand that just finished (null while a hand is in progress). */
  reviewCurrentHand(): HandReview | null {
    const s = this.state;
    if (!s.hand?.result) return null;
    if (this.reviewCache?.handNumber === s.handNumber) return this.reviewCache.review;
    try {
      const review = reviewHand(s, this.handActions(), HUMAN_SEAT);
      this.reviewCache = { handNumber: s.handNumber, review };
      return review;
    } catch {
      return null;
    }
  }

  /** Perform an action for the human seat. Returns false if it isn't legal now. */
  act(action: Action): boolean {
    if (this.disposed) return false;
    const legal = this.snapshot.view.legal.some((a) => JSON.stringify(a) === JSON.stringify(action));
    if (!legal) return false;
    this.apply(action);
    return true;
  }

  /**
   * Take back your last decision in this hand (a discard, kong, win or claim
   * response, passes included) and every bot move after it. Works after the
   * hand has ended too, but never reaches into an earlier hand. The hand is
   * then left out of stats. Returns false if there is nothing to undo.
   */
  undo(): boolean {
    if (this.disposed || !this.config.undo) return false;
    const target = this.lastDecisionIndex();
    if (target === null) return false;
    const prev = this.state;
    const base = this.currentHandBase();
    const handNumber = prev.handNumber;
    // Ends already reported to stats (a hand that used undo never was).
    const handWasRecorded = !!prev.hand?.result && !this.undoneHands.has(handNumber);
    const gameWasRecorded = prev.phase === 'gameOver' && this.undoneHands.size === 0;

    this.actions.length = target;
    this.state = replay(base.state, this.actions.slice(base.index));
    this.undoneHands.add(handNumber);
    this.reviewCache = null;
    // A claim prompt you return to gets a fresh timer.
    this.claimDeadline = null;
    this.persist();
    if (handWasRecorded || gameWasRecorded) this.options.onUnrecord?.(prev, { hand: handWasRecorded, game: gameWasRecorded });
    this.schedule();
    return true;
  }

  /** You used undo in the current hand. */
  get undoUsedThisHand(): boolean {
    return this.undoneHands.has(this.state.handNumber);
  }

  /** Deal the next hand (the UI calls this after showing the result). */
  nextHand(): void {
    if (this.state.phase === 'betweenHands') this.apply({ type: 'startHand' });
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimers();
    this.listeners.clear();
  }

  // -------------------------------------------------------------------------

  private apply(action: Action): void {
    const prev = this.state;
    this.state = applyAction(this.state, action);
    this.actions.push(action);
    if (action.type === 'startHand') this.handBase = { index: this.actions.length - 1, state: prev };
    this.persist();
    this.notifyTransitions(prev);
    this.schedule();
  }

  private persist(): void {
    this.options.persist?.({
      version: 1,
      config: this.config,
      state: this.state,
      actions: this.actions,
      undoneHands: [...this.undoneHands],
    });
  }

  private notifyTransitions(prev: GameState): void {
    const s = this.state;
    const onHandEnd = this.options.onHandEnd;
    const counts = !this.undoneHands.has(s.handNumber);
    if (onHandEnd && counts && !prev.hand?.result && s.hand?.result) onHandEnd(s, this.reviewCurrentHand());
    if (prev.phase !== 'gameOver' && s.phase === 'gameOver' && this.undoneHands.size === 0) this.options.onGameEnd?.(s);
  }

  /** Index in `actions` of your last decision in the current hand, or null (also if the log lacks this hand's deal). */
  private lastDecisionIndex(): number | null {
    let found: number | null = null;
    for (let i = this.actions.length - 1; i >= 0; i--) {
      const a = this.actions[i];
      if (a.type === 'startHand') return found;
      if (found === null && a.seat === HUMAN_SEAT) found = i;
    }
    return null;
  }

  /** The state before the current hand's deal. After a reload it is rebuilt by replaying the game. */
  private currentHandBase(): { index: number; state: GameState } {
    const index = this.actions.map((a) => a.type).lastIndexOf('startHand');
    if (this.handBase?.index === index) return this.handBase;
    const s = this.state;
    const initial = createGame({ seed: s.seed, settings: s.settings, playerNames: s.players.map((p) => p.name) });
    this.handBase = { index, state: replay(initial, this.actions.slice(0, index)) };
    return this.handBase;
  }

  private clearTimers(): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.claimTimer) clearTimeout(this.claimTimer);
    this.botTimer = this.claimTimer = null;
  }

  /** Decide what happens next: bot moves, the human's claim timer, or waiting. */
  private schedule(): void {
    this.clearTimers();
    const pending = this.state.phase === 'playing' ? pendingSeats(this.state) : [];
    const step = this.state.hand?.step;
    const inClaims = step?.type === 'claims' || step?.type === 'robKong';
    const humanClaiming = inClaims && pending.includes(HUMAN_SEAT);

    // Claim timer for the human: set once per claim window, kept while bots answer.
    // A winning tile never times out: auto-passing a win would be too harsh.
    const canWin = humanClaiming && (step as { options: ({ win: boolean } | null)[] }).options[HUMAN_SEAT]?.win;
    if (!humanClaiming || canWin) this.claimDeadline = null;
    else if (this.claimDeadline === null && this.config.claimSeconds > 0) {
      this.claimDeadline = Date.now() + this.config.claimSeconds * 1000;
    }
    if (humanClaiming && this.claimDeadline !== null) {
      this.claimTimer = setTimeout(() => this.autoPass(), Math.max(0, this.claimDeadline - Date.now()));
    }

    const botSeats = pending.filter((s) => s !== HUMAN_SEAT);
    if (botSeats.length) {
      const delays = BOT_DELAYS[this.config.botSpeed];
      this.botTimer = setTimeout(() => this.runBots(), inClaims ? delays.claim : delays.discard);
    }

    this.snapshot = this.buildSnapshot();
    for (const l of this.listeners) l();
  }

  private runBots(): void {
    this.botTimer = null;
    if (this.disposed || this.state.phase !== 'playing') return;
    const prev = this.state;
    const step = this.state.hand!.step;
    // In a claim window every waiting bot answers at once; otherwise one move.
    const seats = pendingSeats(this.state).filter((s) => s !== HUMAN_SEAT);
    const batch = step.type === 'claims' || step.type === 'robKong' ? seats : seats.slice(0, 1);
    for (const seat of batch) {
      // Answering may close the window (if this was the last response).
      if (!pendingSeats(this.state).includes(seat)) continue;
      const view = getPlayerView(this.state, seat);
      const rng = createRng(deriveSeed(this.state.seed ^ 0x5eed, this.actions.length));
      const action = this.bots[seat]!.chooseAction(view, { rng });
      this.state = applyAction(this.state, action);
      this.actions.push(action);
    }
    this.persist();
    this.notifyTransitions(prev);
    this.schedule();
  }

  private autoPass(): void {
    this.claimTimer = null;
    this.act({ type: 'claim', seat: HUMAN_SEAT, decision: { type: 'pass' } });
  }

  private buildSnapshot(): SessionSnapshot {
    return {
      state: this.state,
      view: getPlayerView(this.state, HUMAN_SEAT),
      config: this.config,
      claimDeadline: this.claimDeadline,
      actionCount: this.actions.length,
      canUndo: this.config.undo && this.lastDecisionIndex() !== null,
    };
  }
}
