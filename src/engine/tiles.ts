/**
 * Tile definitions.
 *
 * A *kind* is what a tile looks like (e.g. "5 of Dots"); a *tile id* identifies
 * one of the 144 physical tiles. Both are plain numbers so state stays trivially
 * serialisable and counting arrays are cheap.
 *
 * Kinds:
 *   0-8    1-9 Characters (萬, suffix "m")
 *   9-17   1-9 Dots       (筒, suffix "p")
 *   18-26  1-9 Bamboo     (索, suffix "s")
 *   27-30  East, South, West, North winds
 *   31-33  Red (中), Green (發), White (白) dragons
 *   34-37  Flowers 1-4 (plum, orchid, chrysanthemum, bamboo)
 *   38-41  Seasons 1-4 (spring, summer, autumn, winter)
 *
 * Tile ids: 0-135 are the 4 copies of the 34 playable kinds (id >> 2 = kind),
 * 136-143 are the 8 bonus tiles.
 */

export type TileKind = number;
export type TileId = number;

/** Number of playable (non-bonus) kinds. Counting arrays have this length. */
export const NUM_PLAYABLE_KINDS = 34;
export const NUM_KINDS = 42;
export const TOTAL_TILES = 144;
export const PLAYABLE_TILE_COUNT = 136;

export const EAST = 27;
export const SOUTH = 28;
export const WEST = 29;
export const NORTH = 30;
export const RED = 31;
export const GREEN = 32;
export const WHITE = 33;
export const FIRST_FLOWER = 34;
export const FIRST_SEASON = 38;

export const WIND_KINDS = [EAST, SOUTH, WEST, NORTH] as const;
export const DRAGON_KINDS = [RED, GREEN, WHITE] as const;

/** The 13 kinds used by Thirteen Orphans. */
export const ORPHAN_KINDS: readonly TileKind[] = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

export type Suit = 'm' | 'p' | 's';
export const SUITS: readonly Suit[] = ['m', 'p', 's'];

export function kindOf(id: TileId): TileKind {
  return id < PLAYABLE_TILE_COUNT ? id >> 2 : FIRST_FLOWER + (id - PLAYABLE_TILE_COUNT);
}

export const isBonus = (k: TileKind): boolean => k >= FIRST_FLOWER;
export const isFlower = (k: TileKind): boolean => k >= FIRST_FLOWER && k < FIRST_SEASON;
export const isSeason = (k: TileKind): boolean => k >= FIRST_SEASON && k < NUM_KINDS;
export const isSuited = (k: TileKind): boolean => k < 27;
export const isHonor = (k: TileKind): boolean => k >= 27 && k < FIRST_FLOWER;
export const isWind = (k: TileKind): boolean => k >= EAST && k <= NORTH;
export const isDragon = (k: TileKind): boolean => k >= RED && k <= WHITE;

/** Suit index 0-2 (m, p, s) for suited tiles, -1 otherwise. */
export function suitIndex(k: TileKind): number {
  return k < 27 ? Math.floor(k / 9) : -1;
}

export function suitOf(k: TileKind): Suit | null {
  return k < 27 ? SUITS[Math.floor(k / 9)] : null;
}

/** Rank 1-9 for suited tiles, 0 otherwise. */
export function rankOf(k: TileKind): number {
  return k < 27 ? (k % 9) + 1 : 0;
}

export const isTerminal = (k: TileKind): boolean => k < 27 && (k % 9 === 0 || k % 9 === 8);
export const isTerminalOrHonor = (k: TileKind): boolean => isTerminal(k) || isHonor(k);

/** 1-4 for bonus tiles (matches the seat wind it belongs to: 1 = East). */
export function bonusNumber(k: TileKind): number {
  if (!isBonus(k)) return 0;
  return ((k - FIRST_FLOWER) % 4) + 1;
}

export function windKind(wind: number): TileKind {
  return EAST + wind;
}

// ---------------------------------------------------------------------------
// Names

const SUIT_NAMES: Record<Suit, string> = { m: 'Characters', p: 'Dots', s: 'Bamboo' };
const HONOR_NAMES = ['East', 'South', 'West', 'North', 'Red', 'Green', 'White'];
const FLOWER_NAMES = ['Plum', 'Orchid', 'Chrysanthemum', 'Bamboo'];
const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const WIND_NAMES = ['East', 'South', 'West', 'North'];

export function kindName(k: TileKind): string {
  if (k < 27) return `${rankOf(k)} ${SUIT_NAMES[suitOf(k)!]}`;
  if (k < 31) return `${HONOR_NAMES[k - 27]} Wind`;
  if (k < FIRST_FLOWER) return `${HONOR_NAMES[k - 27]} Dragon`;
  if (isFlower(k)) return `${FLOWER_NAMES[k - FIRST_FLOWER]} (Flower ${bonusNumber(k)})`;
  return `${SEASON_NAMES[k - FIRST_SEASON]} (Season ${bonusNumber(k)})`;
}

// ---------------------------------------------------------------------------
// Compact notation, used heavily in tests and debugging.
//
//   suited:  digits followed by m / p / s          "123m 55p 789s"
//   honors:  E S W N (winds), C F P (中 Red, 發 Green, 白 White)
//            or digits + z, 1z-7z = E S W N C F P
//   bonus:   digits + f for flowers (1f-4f), digits + x for seasons (1x-4x)
//
// Whitespace is ignored.

const HONOR_LETTERS = 'ESWNCFP';

export function parseKinds(notation: string): TileKind[] {
  const out: TileKind[] = [];
  let pending: number[] = [];
  for (const ch of notation) {
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === ',') continue;
    if (ch >= '0' && ch <= '9') {
      pending.push(Number(ch));
      continue;
    }
    const honor = HONOR_LETTERS.indexOf(ch);
    if (honor >= 0) {
      if (pending.length) throw new Error(`Digits before honor letter '${ch}' in "${notation}"`);
      out.push(27 + honor);
      continue;
    }
    if (!pending.length) throw new Error(`Suffix '${ch}' without digits in "${notation}"`);
    for (const n of pending) out.push(digitToKind(n, ch, notation));
    pending = [];
  }
  if (pending.length) throw new Error(`Trailing digits without suffix in "${notation}"`);
  return out;
}

function digitToKind(n: number, suffix: string, notation: string): TileKind {
  const bad = () => new Error(`Invalid tile ${n}${suffix} in "${notation}"`);
  switch (suffix) {
    case 'm':
    case 'p':
    case 's':
      if (n < 1 || n > 9) throw bad();
      return SUITS.indexOf(suffix) * 9 + (n - 1);
    case 'z':
      if (n < 1 || n > 7) throw bad();
      return 27 + (n - 1);
    case 'f':
      if (n < 1 || n > 4) throw bad();
      return FIRST_FLOWER + (n - 1);
    case 'x':
      if (n < 1 || n > 4) throw bad();
      return FIRST_SEASON + (n - 1);
    default:
      throw new Error(`Unknown suffix '${suffix}' in "${notation}"`);
  }
}

/** Format kinds in compact notation, grouped and sorted: "123m55p789sEEEC". */
export function formatKinds(kinds: readonly TileKind[]): string {
  const sorted = [...kinds].sort((a, b) => a - b);
  let out = '';
  for (const [suit, lo] of [['m', 0], ['p', 9], ['s', 18]] as const) {
    const digits = sorted.filter((k) => k >= lo && k < lo + 9).map((k) => k - lo + 1);
    if (digits.length) out += digits.join('') + suit;
  }
  for (const k of sorted) if (isHonor(k)) out += HONOR_LETTERS[k - 27];
  const flowers = sorted.filter(isFlower).map(bonusNumber);
  if (flowers.length) out += flowers.join('') + 'f';
  const seasons = sorted.filter(isSeason).map(bonusNumber);
  if (seasons.length) out += seasons.join('') + 'x';
  return out;
}

export function formatTiles(ids: readonly TileId[]): string {
  return formatKinds(ids.map(kindOf));
}

/** All tile ids of a given kind. */
export function idsOfKind(k: TileKind): TileId[] {
  if (isBonus(k)) return [PLAYABLE_TILE_COUNT + (k - FIRST_FLOWER)];
  return [k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 3];
}

/**
 * Allocate distinct physical tile ids for a list of kinds, skipping ids in `used`
 * (which is updated). Throws if more copies are requested than exist.
 */
export function allocateIds(kinds: readonly TileKind[], used: Set<TileId> = new Set()): TileId[] {
  return kinds.map((k) => {
    const id = idsOfKind(k).find((i) => !used.has(i));
    if (id === undefined) throw new Error(`No copies of ${kindName(k)} left to allocate`);
    used.add(id);
    return id;
  });
}

/** Convenience: notation -> tile ids (distinct copies). */
export function tilesFrom(notation: string, used?: Set<TileId>): TileId[] {
  return allocateIds(parseKinds(notation), used);
}

// ---------------------------------------------------------------------------
// Counting

/** Count array (length 34) of playable kinds. Bonus kinds are ignored. */
export function countKinds(kinds: Iterable<TileKind>): number[] {
  const counts = new Array<number>(NUM_PLAYABLE_KINDS).fill(0);
  for (const k of kinds) if (k < NUM_PLAYABLE_KINDS) counts[k]++;
  return counts;
}

export function countTiles(ids: Iterable<TileId>): number[] {
  const counts = new Array<number>(NUM_PLAYABLE_KINDS).fill(0);
  for (const id of ids) {
    const k = kindOf(id);
    if (k < NUM_PLAYABLE_KINDS) counts[k]++;
  }
  return counts;
}

export function sortTiles(ids: readonly TileId[]): TileId[] {
  return [...ids].sort((a, b) => a - b);
}
