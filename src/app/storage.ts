/**
 * localStorage persistence. Every access is wrapped: storage can be missing or
 * full (private windows, quota), and the app must keep working without it.
 */

import type { Action, GameState } from '../engine';
import { normaliseConfig, type AppConfig } from './config';

const CONFIG_KEY = 'hk-mahjong:config';
const GAME_KEY = 'hk-mahjong:game';

export interface SavedGame {
  version: 1;
  config: AppConfig;
  state: GameState;
  /** Every action since createGame, so the game can be replayed or reviewed. */
  actions: Action[];
  /** Hand numbers in which undo was used (left out of stats). Absent in older saves. */
  undoneHands?: number[];
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore: persistence is a convenience.
  }
}

export function loadConfig(): AppConfig {
  return normaliseConfig(read<Partial<AppConfig>>(CONFIG_KEY));
}

export function saveConfig(config: AppConfig): void {
  write(CONFIG_KEY, config);
}

export function loadGame(): SavedGame | null {
  const g = read<SavedGame>(GAME_KEY);
  if (!g || g.version !== 1 || !g.state || g.state.version !== 1) return null;
  return { ...g, config: normaliseConfig(g.config) };
}

export function saveGame(game: SavedGame): void {
  write(GAME_KEY, game);
}

export function clearGame(): void {
  try {
    localStorage.removeItem(GAME_KEY);
  } catch {
    // ignore
  }
}
