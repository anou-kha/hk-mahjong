/**
 * Win-shape detection (no scoring).
 *
 * A Hong Kong winning hand is either
 *   - standard: 4 sets (pung / kong / chow) + 1 pair, counting exposed melds, or
 *   - Thirteen Orphans: one of each terminal and honor plus one duplicate.
 * Seven Pairs is not a winning shape in Hong Kong Old Style.
 *
 * Functions here work on count arrays (length 34) of the *concealed* tiles and
 * take the number of declared melds separately, so they're fast enough for bots.
 */

import {
  NUM_PLAYABLE_KINDS,
  ORPHAN_KINDS,
  type TileKind,
} from './tiles';

export interface ConcealedSet {
  type: 'pung' | 'chow';
  /** Pung kind, or the lowest kind of a chow. */
  kind: TileKind;
}

export interface StandardShape {
  type: 'standard';
  pair: TileKind;
  /** Sets formed from concealed tiles (declared melds are not included). */
  sets: ConcealedSet[];
}

export interface ThirteenOrphansShape {
  type: 'thirteenOrphans';
  /** The duplicated kind. */
  pair: TileKind;
}

export type WinShape = StandardShape | ThirteenOrphansShape;

function total(counts: readonly number[]): number {
  let t = 0;
  for (let i = 0; i < NUM_PLAYABLE_KINDS; i++) t += counts[i];
  return t;
}

/**
 * Every way to split the concealed tiles into sets + one pair.
 * `meldCount` is the number of declared melds (a kong counts as one meld).
 */
export function standardDecompositions(counts: readonly number[], meldCount: number): StandardShape[] {
  const setsNeeded = 4 - meldCount;
  if (setsNeeded < 0 || total(counts) !== setsNeeded * 3 + 2) return [];
  const work = counts.slice(0, NUM_PLAYABLE_KINDS);
  const results: StandardShape[] = [];
  for (let p = 0; p < NUM_PLAYABLE_KINDS; p++) {
    if (work[p] < 2) continue;
    work[p] -= 2;
    extractSets(work, 0, [], (sets) => results.push({ type: 'standard', pair: p, sets }));
    work[p] += 2;
  }
  return results;
}

/**
 * Enumerate set partitions. The lowest remaining tile must belong to either a
 * pung or a chow starting at it, so branching on just those two choices visits
 * each distinct decomposition exactly once.
 */
function extractSets(
  counts: number[],
  start: number,
  acc: ConcealedSet[],
  emit: (sets: ConcealedSet[]) => void,
): void {
  let i = start;
  while (i < NUM_PLAYABLE_KINDS && counts[i] === 0) i++;
  if (i === NUM_PLAYABLE_KINDS) {
    emit([...acc]);
    return;
  }
  if (counts[i] >= 3) {
    counts[i] -= 3;
    acc.push({ type: 'pung', kind: i });
    extractSets(counts, i, acc, emit);
    acc.pop();
    counts[i] += 3;
  }
  if (i < 27 && i % 9 <= 6 && counts[i + 1] > 0 && counts[i + 2] > 0) {
    counts[i]--;
    counts[i + 1]--;
    counts[i + 2]--;
    acc.push({ type: 'chow', kind: i });
    extractSets(counts, i, acc, emit);
    acc.pop();
    counts[i]++;
    counts[i + 1]++;
    counts[i + 2]++;
  }
}

/** Fast yes/no version of standardDecompositions. */
function hasStandardShape(counts: readonly number[], meldCount: number): boolean {
  const setsNeeded = 4 - meldCount;
  if (setsNeeded < 0 || total(counts) !== setsNeeded * 3 + 2) return false;
  const work = counts.slice(0, NUM_PLAYABLE_KINDS);
  for (let p = 0; p < NUM_PLAYABLE_KINDS; p++) {
    if (work[p] < 2) continue;
    work[p] -= 2;
    const ok = canFormSets(work, 0);
    work[p] += 2;
    if (ok) return true;
  }
  return false;
}

function canFormSets(counts: number[], start: number): boolean {
  let i = start;
  while (i < NUM_PLAYABLE_KINDS && counts[i] === 0) i++;
  if (i === NUM_PLAYABLE_KINDS) return true;
  if (counts[i] >= 3) {
    counts[i] -= 3;
    const ok = canFormSets(counts, i);
    counts[i] += 3;
    if (ok) return true;
  }
  if (i < 27 && i % 9 <= 6 && counts[i + 1] > 0 && counts[i + 2] > 0) {
    counts[i]--;
    counts[i + 1]--;
    counts[i + 2]--;
    const ok = canFormSets(counts, i);
    counts[i]++;
    counts[i + 1]++;
    counts[i + 2]++;
    if (ok) return true;
  }
  return false;
}

/** Thirteen Orphans: exactly the 13 orphan kinds with one duplicated, nothing else. */
export function thirteenOrphansPair(counts: readonly number[]): TileKind | null {
  if (total(counts) !== 14) return null;
  let pair: TileKind | null = null;
  for (const k of ORPHAN_KINDS) {
    const c = counts[k];
    if (c === 0 || c > 2) return null;
    if (c === 2) {
      if (pair !== null) return null;
      pair = k;
    }
  }
  return pair;
}

/** All winning shapes for these concealed tiles (empty array = not a win). */
export function winShapes(counts: readonly number[], meldCount: number): WinShape[] {
  const shapes: WinShape[] = standardDecompositions(counts, meldCount);
  if (meldCount === 0) {
    const pair = thirteenOrphansPair(counts);
    if (pair !== null) shapes.push({ type: 'thirteenOrphans', pair });
  }
  return shapes;
}

export function isWinningShape(counts: readonly number[], meldCount: number): boolean {
  if (hasStandardShape(counts, meldCount)) return true;
  return meldCount === 0 && thirteenOrphansPair(counts) !== null;
}

/**
 * Kinds that would complete the hand (the hand is "ready"/tenpai when this is
 * non-empty). `counts` should hold 13 - 3 * meldCount tiles. A kind is skipped
 * if the hand already holds all four copies, since it can never arrive.
 */
export function waitingKinds(counts: readonly number[], meldCount: number): TileKind[] {
  const work = counts.slice(0, NUM_PLAYABLE_KINDS);
  const waits: TileKind[] = [];
  for (let k = 0; k < NUM_PLAYABLE_KINDS; k++) {
    if (work[k] >= 4) continue;
    work[k]++;
    if (isWinningShape(work, meldCount)) waits.push(k);
    work[k]--;
  }
  return waits;
}
