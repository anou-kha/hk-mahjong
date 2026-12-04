import { createRng, shuffle } from './rng';
import { TOTAL_TILES, type TileId } from './tiles';
import type { Seat } from './types';

/** A freshly shuffled 144-tile wall. */
export function shuffledWall(seed: number): TileId[] {
  const ids = Array.from({ length: TOTAL_TILES }, (_, i) => i);
  return shuffle(ids, createRng(seed));
}

/** Number of tiles taken from the front of the wall by the deal. */
export const DEAL_SIZE = 53;

/**
 * Which seat receives each of the first 53 wall tiles. Mirrors the real deal:
 * three rounds of 4 tiles to each player starting with the dealer, then 1 each,
 * then the dealer takes one more (14 for the dealer, 13 for everyone else).
 */
export function dealSequence(dealer: Seat): Seat[] {
  const seq: Seat[] = [];
  for (let round = 0; round < 3; round++) {
    for (let o = 0; o < 4; o++) for (let j = 0; j < 4; j++) seq.push((dealer + o) % 4);
  }
  for (let o = 0; o < 4; o++) seq.push((dealer + o) % 4);
  seq.push(dealer);
  return seq;
}

export function isValidWall(wall: readonly TileId[]): boolean {
  if (wall.length !== TOTAL_TILES) return false;
  const seen = new Set(wall);
  return seen.size === TOTAL_TILES && wall.every((t) => Number.isInteger(t) && t >= 0 && t < TOTAL_TILES);
}
