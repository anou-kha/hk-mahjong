/**
 * Build a wall that deals specific hands. Used by tests, and later for practice
 * puzzles. The result is an ordinary 144-tile wall, passed to the engine via
 * `{ type: 'startHand', wall }`, so the game runs through the normal code path.
 */

import { createRng, shuffle } from './rng';
import { isBonus, kindOf, tilesFrom, TOTAL_TILES, type TileId } from './tiles';
import type { Seat } from './types';
import { DEAL_SIZE, dealSequence } from './wall';

export interface WallSpec {
  dealer?: Seat;
  /** Hands in seat order (notation). The dealer's hand has 14 tiles, others 13. */
  hands: [string, string, string, string];
  /** Tiles drawn from the front after the deal, in order. */
  draws?: string;
  /** Tiles drawn from the back (bonus / kong replacements), in order. */
  replacements?: string;
  /** Seed for shuffling the unspecified filler tiles. */
  fillerSeed?: number;
}

export function buildWall(spec: WallSpec): TileId[] {
  const dealer = spec.dealer ?? 0;
  const used = new Set<TileId>();
  const hands = spec.hands.map((h) => tilesFrom(h, used));
  hands.forEach((h, seat) => {
    const want = seat === dealer ? 14 : 13;
    if (h.length !== want) throw new Error(`Seat ${seat} hand has ${h.length} tiles, expected ${want}`);
  });
  const draws = tilesFrom(spec.draws ?? '', used);
  const replacements = tilesFrom(spec.replacements ?? '', used);
  if (DEAL_SIZE + draws.length + replacements.length > TOTAL_TILES) throw new Error('Too many specified tiles');

  const wall = new Array<TileId>(TOTAL_TILES).fill(-1);
  const next = [0, 0, 0, 0];
  dealSequence(dealer).forEach((seat, i) => (wall[i] = hands[seat][next[seat]++]));
  draws.forEach((t, i) => (wall[DEAL_SIZE + i] = t));
  replacements.forEach((t, i) => (wall[TOTAL_TILES - 1 - i] = t));

  // Remaining tiles fill the gap; bonus tiles go last so they don't surprise a
  // short scripted test by turning up early.
  const rest = shuffle(
    Array.from({ length: TOTAL_TILES }, (_, i) => i).filter((t) => !used.has(t)),
    createRng(spec.fillerSeed ?? 1),
  );
  const filler = [...rest.filter((t) => !isBonus(kindOf(t))), ...rest.filter((t) => isBonus(kindOf(t)))];
  let f = 0;
  for (let i = 0; i < TOTAL_TILES; i++) if (wall[i] === -1) wall[i] = filler[f++];
  return wall;
}
