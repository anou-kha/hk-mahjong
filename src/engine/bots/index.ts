import { EasyBot } from './easy';
import { HardBot } from './hard';
import { MediumBot } from './medium';
import type { Bot, Difficulty } from './types';

export * from './types';
export * from './analysis';
export { EasyBot, tileUsefulness } from './easy';
export { MediumBot } from './medium';
export { HardBot } from './hard';
export * from './policy';

export interface DifficultyInfo {
  id: Difficulty;
  label: string;
  description: string;
  available: boolean;
}

export const DIFFICULTIES: DifficultyInfo[] = [
  { id: 'easy', label: 'Easy', description: 'Builds a loose hand with random-ish discards.', available: true },
  { id: 'medium', label: 'Medium', description: 'Efficient discards and sensible claims. No defence.', available: true },
  { id: 'hard', label: 'Hard', description: 'Efficiency, hand value and defence: reads danger and folds.', available: true },
];

export function createBot(difficulty: Difficulty): Bot {
  switch (difficulty) {
    case 'hard':
      return new HardBot();
    case 'medium':
      return new MediumBot();
    default:
      return new EasyBot();
  }
}
