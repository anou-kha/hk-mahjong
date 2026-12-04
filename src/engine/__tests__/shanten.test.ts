import { describe, expect, it } from 'vitest';
import {
  acceptance,
  countKinds,
  createRng,
  formatKinds,
  isWinningShape,
  parseKinds,
  shanten,
  shuffle,
  thirteenOrphansShanten,
} from '..';

const counts = (n: string) => countKinds(parseKinds(n));
const sh = (n: string, melds = 0) => shanten(counts(n), melds);

/**
 * Independent reference: shanten by definition, via search over tile swaps.
 * shanten = minimum number of tiles to replace to reach a ready hand (13 tiles)
 * or a complete hand (14 tiles). Only usable for small depths, so it is
 * compared on hands whose answer is at most 2.
 */
function referenceShanten(c: number[], melds: number, maxDepth: number): number {
  const total = c.reduce((a, b) => a + b, 0);
  const goal = (h: number[]) => {
    if (total % 3 === 2) return isWinningShape(h, melds);
    for (let k = 0; k < 34; k++) {
      if (h[k] >= 4) continue;
      h[k]++;
      const ok = isWinningShape(h, melds);
      h[k]--;
      if (ok) return true;
    }
    return false;
  };
  const search = (h: number[], depth: number): boolean => {
    if (goal(h)) return true;
    if (depth === 0) return false;
    for (let out = 0; out < 34; out++) {
      if (!h[out]) continue;
      h[out]--;
      for (let inn = 0; inn < 34; inn++) {
        if (inn === out || h[inn] >= 4) continue;
        h[inn]++;
        const ok = search(h, depth - 1);
        h[inn]--;
        if (ok) {
          h[out]++;
          return true;
        }
      }
      h[out]++;
    }
    return false;
  };
  for (let d = 0; d <= maxDepth; d++) if (search([...c], d)) return total % 3 === 2 ? d - 1 : d;
  return Infinity;
}

describe('shanten', () => {
  it.each([
    ['complete hand', '123m 456p 789s 123s EE', 0, -1],
    ['complete all pungs', '111m 222p 333s EEE CC', 0, -1],
    ['ready, open wait', '123m 456p 789s 23s EE', 0, 0],
    ['ready, single wait', '123m 456p 789s 111s E', 0, 0],
    ['ready, nine gates', '1112345678999m', 0, 0],
    ['one away', '123m 456p 789s 2s 5s EE', 0, 1],
    ['two away', '123m 456p 79s 2s 5s E S W', 0, 3],
    // Ten different orphans: three away from Thirteen Orphans.
    ['scattered terminals and honours', '159m 159p 159s ESWN', 0, 3],
    // Partials 45m 78m 45p 78p 56s: five, but only four count.
    ['scattered middle tiles', '258m 258p 258s 47m 47p 6s', 0, 4],
    ['ready with melds', '45m EE', 3, 0],
    ['complete with melds', '345m EE', 3, -1],
    ['single tile with four melds', 'E', 4, 0],
  ])('%s: %s', (_name, hand, melds, expected) => {
    expect(sh(hand, melds)).toBe(expected);
  });

  it('thirteen orphans', () => {
    expect(sh('19m 19p 19s ESWNCFP')).toBe(0);
    expect(sh('19m 19p 19s ESWNCF 5p')).toBe(1);
    expect(sh('19m 19p 19s ESWNCFP P')).toBe(-1);
    expect(thirteenOrphansShanten(counts('19m 19p 19s ESWNC 55p'))).toBe(2);
    // Not available once a meld is declared.
    expect(sh('19m 19p 19s ESWN C', 1)).toBeGreaterThan(1);
  });

  it('matches the brute-force reference on random hands', () => {
    const rng = createRng(2024);
    const wall = Array.from({ length: 136 }, (_, i) => i >> 2);
    let checked = 0;
    for (let i = 0; checked < 250 && i < 5000; i++) {
      const melds = rng.int(3);
      const size = (rng.next() < 0.5 ? 13 : 14) - 3 * melds;
      // Bias towards one or two suits so near-ready hands are common.
      const pool = wall.filter((k) => k < 18 || k >= 27);
      const c = countKinds(shuffle(pool, rng).slice(0, size));
      const s = shanten(c, melds);
      if (s > 1) continue;
      expect(s, formatKinds(c.flatMap((n, k) => Array(n).fill(k)))).toBe(referenceShanten(c, melds, 3));
      checked++;
    }
    expect(checked).toBe(250);
  });

  it('agrees with win detection on every random 14-tile hand', () => {
    const rng = createRng(7);
    const wall = Array.from({ length: 136 }, (_, i) => i >> 2);
    for (let i = 0; i < 3000; i++) {
      const pool = rng.next() < 0.5 ? wall.filter((k) => k < 9 || k >= 27) : wall;
      const c = countKinds(shuffle(pool, rng).slice(0, 14));
      expect(shanten(c, 0) === -1).toBe(isWinningShape(c, 0));
    }
  });
});

describe('acceptance (ukeire)', () => {
  const none = new Array(34).fill(0);
  const visibleOf = (n: string) => countKinds(parseKinds(n));

  it('counts unseen copies of improving tiles', () => {
    // 23s wait: 1s and 4s, 4 copies each, minus the ones in hand (none).
    const a = acceptance(counts('123m 456p 789s 23s EE'), 0, visibleOf('123m 456p 789s 23s EE'));
    expect(formatKinds(a.kinds)).toBe('14s');
    expect(a.count).toBe(8);
  });

  it('subtracts visible tiles', () => {
    const hand = '123m 456p 789s 23s EE';
    const visible = visibleOf(hand + ' 1s 1s 4s');
    expect(acceptance(counts(hand), 0, visible).count).toBe(5);
    expect(acceptance(counts(hand), 0, none).count).toBe(8); // nothing visible: 4 + 4
  });

  it('finds every improving tile for a one-away hand', () => {
    const a = acceptance(counts('123m 456p 789s 2s 5s EE'), 0, visibleOf('123m 456p 789s 2s 5s EE'));
    // Any tile that forms a partial with 2s or 5s: 1-7s; or E for a pung.
    expect(formatKinds(a.kinds)).toBe('1234567sE');
  });
});
