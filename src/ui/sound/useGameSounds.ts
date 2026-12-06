import { useEffect, useRef } from 'react';
import type { PlayerView } from '../../engine';
import { currentMotion } from '../motion/motion';
import { cuesFor, type Cue } from './cues';
import { sound } from './sound';

const RESULT = new Set<Cue>(['winMine', 'winLimit', 'winOther', 'dealtIn', 'exhausted']);

/** Play sounds for whatever happened since the last render (never replays history on load). */
export function useGameSounds(view: PlayerView): void {
  const seen = useRef({ hand: view.handNumber, count: view.log.length });

  useEffect(() => {
    if (seen.current.hand !== view.handNumber) seen.current = { hand: view.handNumber, count: 0 };
    const from = seen.current.count;
    seen.current.count = view.log.length;
    if (from >= view.log.length) return;
    // With full animations the finale plays the result sounds, in time with it.
    const finale = currentMotion().level === 'full';
    cuesFor({ me: view.seat, log: view.log, from, result: view.result })
      .filter((cue) => !(finale && RESULT.has(cue)))
      .forEach((cue, i) => sound.play(cue, i * 0.06));
  }, [view.log, view.handNumber, view.result, view.seat]);

  // A chime when you can claim the tile just discarded.
  const step = view.step;
  const promptKey =
    step && (step.type === 'claims' || step.type === 'robKong') && step.myOptions ? `${view.handNumber}:${step.tile}` : null;
  useEffect(() => {
    if (promptKey) sound.play('prompt', 0.12);
  }, [promptKey]);
}
