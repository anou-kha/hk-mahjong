/**
 * Which sound to play for what happened. Pure, so it can be tested without a
 * browser; sound.ts does the actual synthesis.
 */

import type { HandEvent, HandResult, Seat } from '../../engine';

export type Cue =
  | 'shuffle'
  | 'discard'
  | 'draw'
  | 'chow'
  | 'pung'
  | 'kong'
  | 'flower'
  | 'prompt'
  | 'winMine'
  | 'winLimit'
  | 'winOther'
  | 'dealtIn'
  | 'exhausted';

export interface CueContext {
  me: Seat;
  /** The full log, so we can tell deal-time events from in-play ones. */
  log: readonly HandEvent[];
  /** Index in `log` of the first fresh event. */
  from: number;
  result: HandResult | null;
}

/** Sounds for the events in log[from..]. */
export function cuesFor({ me, log, from, result }: CueContext): Cue[] {
  const firstDiscard = log.findIndex((e) => e.type === 'discard');
  const cues: Cue[] = [];
  for (let i = from; i < log.length; i++) {
    const e = log[i];
    const inPlay = firstDiscard >= 0 && i > firstDiscard;
    switch (e.type) {
      case 'deal':
        cues.push('shuffle');
        break;
      case 'discard':
        cues.push('discard');
        break;
      case 'draw':
        // Only your own draws: other players' draws would be constant noise.
        if (e.seat === me && (inPlay || e.from === 'front')) cues.push('draw');
        break;
      case 'claim':
        cues.push(e.claim);
        break;
      case 'kong':
        cues.push('kong');
        break;
      case 'bonus':
        if (inPlay) cues.push('flower');
        break;
      case 'win': {
        if (result?.type !== 'win') break;
        const mine = result.wins.find((w) => w.seat === me);
        if (mine) cues.push(mine.score.limit ? 'winLimit' : 'winMine');
        else if (result.wins.some((w) => w.context.discarder === me)) cues.push('dealtIn');
        else cues.push('winOther');
        break;
      }
      case 'exhausted':
        cues.push('exhausted');
        break;
    }
  }
  // One result sound per hand, even if several players won on the same tile.
  const firstResult = cues.findIndex((c) => c === 'winMine' || c === 'winLimit' || c === 'dealtIn' || c === 'winOther');
  return cues.filter((c, i) => !(i > firstResult && firstResult >= 0 && ['winMine', 'winLimit', 'dealtIn', 'winOther'].includes(c)));
}
