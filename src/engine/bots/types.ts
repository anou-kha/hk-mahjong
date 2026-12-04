import type { Rng } from '../rng';
import type { Action } from '../types';
import type { PlayerView } from '../view';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface BotContext {
  /** Randomness for this decision (seeded by the caller, so games stay reproducible). */
  rng: Rng;
}

/**
 * Every bot implements this. A bot sees only its own PlayerView and must return
 * one of `view.legal`. Bots are stateless between calls: anything they need
 * (visible tiles, discard history) can be derived from the view.
 */
export interface Bot {
  readonly difficulty: Difficulty;
  chooseAction(view: PlayerView, ctx: BotContext): Action;
}
