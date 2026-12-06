/**
 * The order your concealed tiles are shown in. By default the hand is sorted;
 * once you drag tiles around, your arrangement is kept (tiles you lose drop
 * out, tiles you gain slot in next to their twins) until you sort again or a
 * new hand starts.
 */

import { kindOf, type TileId } from '../../engine';

/** `null` means "auto-sort"; otherwise your arrangement, left to right. */
export type HandOrder = TileId[] | null;

export interface Arrangement {
  /** The main row, left to right. */
  rest: TileId[];
  /** The freshly drawn tile, shown apart on the right (unless you've placed it). */
  drawn: TileId | null;
}

const key = (t: TileId) => kindOf(t) * 1000 + t;

export function sortTiles(tiles: readonly TileId[]): TileId[] {
  return [...tiles].sort((a, b) => key(a) - key(b));
}

/**
 * Insert a tile into an arrangement: just after the last copy of the same
 * kind, or else next to the tile it would sit beside in a sorted hand.
 */
export function insertByKind(list: readonly TileId[], tile: TileId): TileId[] {
  const out = [...list];
  const k = kindOf(tile);
  let at = -1;
  for (let i = out.length - 1; i >= 0; i--) {
    if (kindOf(out[i]) === k) {
      at = i + 1;
      break;
    }
  }
  if (at === -1) {
    // Otherwise just after its nearest smaller neighbour (in sort order), or
    // just before its nearest larger one.
    let below = -1;
    let above = -1;
    out.forEach((t, i) => {
      if (key(t) < key(tile) && (below === -1 || key(t) > key(out[below]))) below = i;
      if (key(t) > key(tile) && (above === -1 || key(t) < key(out[above]))) above = i;
    });
    at = below !== -1 ? below + 1 : above !== -1 ? above : out.length;
  }
  out.splice(at, 0, tile);
  return out;
}

/** What to show, given your arrangement and the tiles you actually hold. */
export function arrangeHand(order: HandOrder, concealed: readonly TileId[], drawn: TileId | null): Arrangement {
  const held = new Set(concealed);
  const apart = drawn !== null && held.has(drawn) && !(order ?? []).includes(drawn) ? drawn : null;
  if (order === null) return { rest: sortTiles(concealed.filter((t) => t !== apart)), drawn: apart };
  let rest = order.filter((t) => held.has(t));
  const placed = new Set(rest);
  for (const t of sortTiles(concealed)) {
    if (t !== apart && !placed.has(t)) rest = insertByKind(rest, t);
  }
  return { rest, drawn: apart };
}

/** Move `tile` to position `index` of the main row; returns the new arrangement. */
export function moveTile(arr: Arrangement, tile: TileId, index: number): TileId[] {
  const rest = arr.rest.filter((t) => t !== tile);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, tile);
  return rest;
}

/** The order tiles appear on screen (for keyboard navigation). */
export function displayOrder(arr: Arrangement): TileId[] {
  return arr.drawn === null ? arr.rest : [...arr.rest, arr.drawn];
}
