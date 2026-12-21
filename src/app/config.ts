import { DEFAULT_SETTINGS, type Difficulty, type Settings } from '../engine';

/** Everything the player can configure: table rules plus app preferences. */
export interface AppConfig {
  settings: Settings;
  difficulty: Difficulty;
  /** Seconds to answer a claim prompt before it auto-passes (0 = no timer). */
  claimSeconds: number;
  botSpeed: BotSpeed;
  /** Small index labels (1-9, E/S/W/N) in tile corners. */
  showLabels: boolean;
  /** Hints are available at all: the Hint button and tab, H, and the suggested-tile outlines. */
  hints: boolean;
  /** Show the discard hint automatically on every turn (only when hints are on). */
  autoHint: boolean;
  /** Ask before you pass up a win (claim or discard something else when you could win). */
  confirmSkipWin: boolean;
  /** An Undo button that takes back your last decision. Hands where you use it don't count in stats. */
  undo: boolean;
  /** Hovering a tile highlights every visible copy of it. */
  highlightMatches: boolean;
  /** Colour theme: follow the system, or force light/dark. */
  theme: 'system' | 'light' | 'dark';
  /** Decorative animations (always off if the system asks for reduced motion). */
  animations: boolean;
  /** Sound effects, and their volume (0-1). */
  sound: boolean;
  volume: number;
  playerName: string;
}

export type BotSpeed = 'slow' | 'normal' | 'fast';

export const BOT_DELAYS: Record<BotSpeed, { discard: number; claim: number }> = {
  slow: { discard: 1200, claim: 500 },
  normal: { discard: 650, claim: 250 },
  fast: { discard: 200, claim: 80 },
};

export const DEFAULT_CONFIG: AppConfig = {
  settings: DEFAULT_SETTINGS,
  difficulty: 'easy',
  claimSeconds: 8,
  botSpeed: 'normal',
  showLabels: true,
  hints: true,
  autoHint: false,
  confirmSkipWin: true,
  undo: false,
  highlightMatches: true,
  theme: 'system',
  animations: true,
  sound: true,
  volume: 0.6,
  playerName: 'You',
};

/** Fill in fields missing from an older saved config. */
export function normaliseConfig(partial: Partial<AppConfig> | null | undefined): AppConfig {
  return {
    ...DEFAULT_CONFIG,
    ...partial,
    settings: { ...DEFAULT_SETTINGS, ...partial?.settings },
  };
}
