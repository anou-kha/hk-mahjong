import { DEFAULT_SETTINGS, type Difficulty, type Settings } from '../engine';

/** How much decorative motion to show (always none if the system asks for reduced motion). */
export type AnimationLevel = 'off' | 'subtle' | 'full';

/** Everything the player can configure: table rules plus app preferences. */
export interface AppConfig {
  settings: Settings;
  difficulty: Difficulty;
  /** Seconds to answer a claim prompt before it auto-passes (0 = no timer). */
  claimSeconds: number;
  botSpeed: BotSpeed;
  /** Small index labels (1-9, E/S/W/N) in tile corners. */
  showLabels: boolean;
  /** Show the discard hint automatically on every turn. */
  autoHint: boolean;
  /** Hovering a tile highlights every visible copy of it. */
  highlightMatches: boolean;
  /** Colour theme: follow the system, or force Day/Night. */
  theme: 'system' | 'light' | 'dark';
  /** Decorative animations: off, the essentials, or everything. */
  animationLevel: AnimationLevel;
  /**
   * Ridiculous Mode: big events summon dragons, phoenixes and gold lightning.
   * Purely visual: it never changes rules, turns or outcomes.
   */
  ridiculous: boolean;
  /** Play the big sequences at a brisker pace. */
  shortAnimations: boolean;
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
  autoHint: false,
  highlightMatches: true,
  theme: 'system',
  animationLevel: 'full',
  ridiculous: false,
  shortAnimations: false,
  sound: true,
  volume: 0.6,
  playerName: 'You',
};

/** An older saved config: before animation levels there was an on/off switch. */
type StoredConfig = Partial<AppConfig> & { animations?: boolean };

/** Fill in fields missing from an older saved config. */
export function normaliseConfig(partial: StoredConfig | null | undefined): AppConfig {
  const { animations, ...rest } = partial ?? {};
  const level: AnimationLevel = rest.animationLevel ?? (animations === false ? 'off' : DEFAULT_CONFIG.animationLevel);
  return {
    ...DEFAULT_CONFIG,
    ...rest,
    animationLevel: level,
    settings: { ...DEFAULT_SETTINGS, ...rest.settings },
  };
}
