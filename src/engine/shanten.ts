/**
 * Shanten: how many tile changes a hand is from being ready (tenpai).
 *   -1 = complete winning hand, 0 = ready, 1 = one away from ready, ...
 *
 * Standard shape: shanten = 8 - 2*sets - partials - pair, where partials
 * (pairs not used as the head, two-sided/edge/closed chow shapes) are capped so
 * that sets + partials <= 4. Declared melds count as sets. Thirteen Orphans is
 * considered for fully concealed hands.
 *
 * Each suit (and the honours) is solved independently and memoised, then the
 * per-group options are combined, so this is fast enough to call hundreds of
 * times per bot decision.
 */

import { NUM_PLAYABLE_KINDS, ORPHAN_KINDS, type TileKind } from './tiles';

/** [sets, partials, hasHead] options for one group, Pareto-pruned. */
type GroupOption = [number, number, number];

// Separate caches: a suit's 9-digit key and the honours' 7-digit key would collide.
const suitCache = new Map<number, GroupOption[]>();
const honourCache = new Map<number, GroupOption[]>();

function groupOptions(c: number[], start: number, len: number, honours: boolean): GroupOption[] {
  const cache = honours ? honourCache : suitCache;
  let key = 0;
  for (let i = 0; i < len; i++) key = key * 5 + c[start + i];
  const hit = cache.get(key);
  if (hit) return hit;

  const v = c.slice(start, start + len);
  const found: GroupOption[] = [];
  const dfs = (i: number, sets: number, partials: number, head: number) => {
    while (i < len && v[i] === 0) i++;
    if (i === len) {
      found.push([sets, partials, head]);
      return;
    }
    if (v[i] >= 3) {
      v[i] -= 3;
      dfs(i, sets + 1, partials, head);
      v[i] += 3;
    }
    if (!honours && i + 2 < len && v[i + 1] && v[i + 2]) {
      v[i]--, v[i + 1]--, v[i + 2]--;
      dfs(i, sets + 1, partials, head);
      v[i]++, v[i + 1]++, v[i + 2]++;
    }
    if (v[i] >= 2) {
      v[i] -= 2;
      if (!head) dfs(i, sets, partials, 1);
      dfs(i, sets, partials + 1, head);
      v[i] += 2;
    }
    if (!honours && i + 1 < len && v[i + 1]) {
      v[i]--, v[i + 1]--;
      dfs(i, sets, partials + 1, head);
      v[i]++, v[i + 1]++;
    }
    if (!honours && i + 2 < len && v[i + 2]) {
      v[i]--, v[i + 2]--;
      dfs(i, sets, partials + 1, head);
      v[i]++, v[i + 2]++;
    }
    // Leave one tile of this kind unused.
    v[i]--;
    dfs(i, sets, partials, head);
    v[i]++;
  };
  dfs(0, 0, 0, 0);

  // Keep only options not dominated in every component.
  const pruned = found.filter(
    (a, idx) =>
      !found.some(
        (b, j) =>
          j !== idx &&
          b[0] >= a[0] &&
          b[1] >= a[1] &&
          b[2] >= a[2] &&
          (b[0] > a[0] || b[1] > a[1] || b[2] > a[2] || j < idx),
      ),
  );
  cache.set(key, pruned);
  return pruned;
}

export function standardShanten(counts: readonly number[], meldCount: number): number {
  const c = counts as number[];
  const groups = [groupOptions(c, 0, 9, false), groupOptions(c, 9, 9, false), groupOptions(c, 18, 9, false), groupOptions(c, 27, 7, true)];
  const maxSets = 4 - meldCount;
  let best = 8;
  for (const a of groups[0])
    for (const b of groups[1])
      for (const d of groups[2])
        for (const e of groups[3]) {
          const head = a[2] + b[2] + d[2] + e[2];
          if (head > 1) continue;
          const sets = Math.min(a[0] + b[0] + d[0] + e[0], maxSets);
          const partials = Math.min(a[1] + b[1] + d[1] + e[1], maxSets - sets);
          const s = 8 - 2 * (sets + meldCount) - partials - head;
          if (s < best) best = s;
        }
  return best;
}

export function thirteenOrphansShanten(counts: readonly number[]): number {
  let distinct = 0;
  let pair = 0;
  for (const k of ORPHAN_KINDS) {
    if (counts[k] > 0) distinct++;
    if (counts[k] > 1) pair = 1;
  }
  return 13 - distinct - pair;
}

/** Shanten of the concealed tiles given the number of declared melds. */
export function shanten(counts: readonly number[], meldCount: number): number {
  const s = standardShanten(counts, meldCount);
  return meldCount === 0 ? Math.min(s, thirteenOrphansShanten(counts)) : s;
}

export interface Acceptance {
  /** Kinds that would lower shanten if drawn. */
  kinds: TileKind[];
  /** Copies of those kinds still unseen (not in `visible`). */
  count: number;
}

/**
 * Tiles that improve a 13-tile-equivalent hand (3n+1 tiles). `visible[k]` is
 * how many copies of k the player can see (own hand included); unseen copies
 * are 4 - visible[k].
 */
export function acceptance(counts: readonly number[], meldCount: number, visible: readonly number[]): Acceptance {
  const work = counts.slice(0, NUM_PLAYABLE_KINDS);
  const base = shanten(work, meldCount);
  const kinds: TileKind[] = [];
  let count = 0;
  for (let k = 0; k < NUM_PLAYABLE_KINDS; k++) {
    const unseen = 4 - visible[k];
    if (unseen <= 0) continue;
    work[k]++;
    if (shanten(work, meldCount) < base) {
      kinds.push(k);
      count += unseen;
    }
    work[k]--;
  }
  return { kinds, count };
}
