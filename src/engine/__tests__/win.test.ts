import { describe, expect, it } from 'vitest';
import {
  countKinds,
  formatKinds,
  isWinningShape,
  parseKinds,
  standardDecompositions,
  thirteenOrphansPair,
  waitingKinds,
  winShapes,
} from '..';

const counts = (notation: string) => countKinds(parseKinds(notation));
const wins = (notation: string, melds = 0) => isWinningShape(counts(notation), melds);
const waits = (notation: string, melds = 0) => formatKinds(waitingKinds(counts(notation), melds));
const k = (notation: string) => parseKinds(notation)[0];

describe('standard winning shapes (4 sets + pair)', () => {
  it.each([
    ['all chows', '123m 456p 789s 123s EE'],
    ['all pungs', '111m 222p 333s EEE CC'],
    ['mixed sets', '123m 555p 789s FFF 99m'],
    ['all honours', 'EEE SSS WWW NNN CC'],
    ['all terminals', '111m 999m 111p 999s 11s'],
    ['pure suit with identical chows', '112233m 456m 789m 55m'],
    ['three overlapping chows', '123m 234m 345m 789p 55s'],
    ['four copies split across pung and chow', '1111m 23m 456p 789s EE'],
    ['four copies split across pair and two chows', '22223344m 567p 789s'],
    ['nine gates shape', '1112345678999m 5m'],
    ['honour pungs with a dragon pair', 'EEE SSS WWW 123p PP'],
  ])('%s: %s', (_name, hand) => {
    expect(wins(hand)).toBe(true);
  });

  it.each([
    ['seven pairs (not a HK Old Style win)', '1122m 3344p 5566s EE'],
    ['four sets but no pair', '123m 456m 789m 123p 45p'],
    ['two pairs and a loner', '123m 456p 789s 11s 22p E'],
    ['chow wrapping 9-1', '891m 234p 567s 111s EE'],
    ['chow across suits', '89m 1p 123s 456s 789s EE'],
    ['wind "chow"', 'ESW 123m 456m 789m CC'],
    ['dragon "chow"', 'CFP 123m 456m 789m EE'],
    ['13 tiles', '123m 456p 789s 123s E'],
    ['15 tiles', '123m 456p 789s 123s EEE'],
    ['thirteen orphans missing a kind', '19m 19p 19s ESWNCF 55m'],
  ])('rejects %s', (_name, hand) => {
    expect(wins(hand)).toBe(false);
  });

  it('counts declared melds (a kong counts as one set)', () => {
    expect(wins('123m 456p 789s EE', 1)).toBe(true);
    expect(wins('123m EE', 3)).toBe(true);
    expect(wins('EE', 4)).toBe(true);
    expect(wins('E', 4)).toBe(false);
    expect(wins('123m 456p 789s EE', 2)).toBe(false);
    expect(wins('123m 456p 789s 123s EE', 1)).toBe(false);
  });

  it('enumerates every decomposition: 111222333m is three pungs or three chows', () => {
    const shapes = standardDecompositions(counts('111222333m 456p EE'), 0);
    expect(shapes).toHaveLength(2);
    const setTypes = shapes.map((s) => s.sets.filter((x) => x.kind < 9).map((x) => x.type).join(','));
    expect(setTypes.sort()).toEqual(['chow,chow,chow', 'pung,pung,pung']);
    expect(shapes.every((s) => s.pair === k('E'))).toBe(true);
  });

  it('picks the only workable pair', () => {
    // 11123m: 11m pair + 123m works; 111m pung + 23m does not.
    expect(standardDecompositions(counts('11123m 456p 789s 123s'), 0).map((s) => s.pair)).toEqual([k('1m')]);
    // Nine gates completed with 5m only decomposes as 111 234 678 999 + 55.
    const nine = standardDecompositions(counts('1112345678999m 5m'), 0);
    expect(nine.map((s) => s.pair)).toEqual([k('5m')]);
  });

  it('decomposes identical chows once, not once per ordering', () => {
    expect(standardDecompositions(counts('112233m 456p 789s EE'), 0)).toHaveLength(1);
  });

  it('returns no decompositions for the wrong tile count', () => {
    expect(standardDecompositions(counts('123m 456p 789s EE'), 0)).toEqual([]);
  });
});

describe('thirteen orphans', () => {
  const base = '19m 19p 19s ESWNCFP';

  it('wins with any of the 13 kinds as the pair', () => {
    for (const extra of parseKinds(base)) {
      const c = counts(base);
      c[extra]++;
      expect(isWinningShape(c, 0)).toBe(true);
      expect(thirteenOrphansPair(c)).toBe(extra);
    }
  });

  it('is reported as its own shape', () => {
    expect(winShapes(counts(base + ' P'), 0)).toEqual([{ type: 'thirteenOrphans', pair: k('P') }]);
  });

  it('requires a fully concealed hand', () => {
    expect(isWinningShape(counts(base + ' P'), 1)).toBe(false);
  });

  it('rejects a non-orphan extra tile, a triplicate, or two pairs', () => {
    expect(wins(base + ' 5m')).toBe(false);
    expect(wins('19m 19p 19s ESWNC FFF')).toBe(false);
    expect(thirteenOrphansPair(counts('11m 19p 19s ESWNCF PP'))).toBe(null);
  });
});

describe('waiting tiles', () => {
  it.each([
    ['open-ended wait', '123m 456p 789s 23s EE', '14s'],
    ['closed (middle) wait', '123m 456p 789s 13s EE', '2s'],
    ['edge wait', '123m 456p 789s 12s EE', '3s'],
    ['edge wait at 9', '123m 456p 789s 89s EE', '7s'],
    ['dual-pung wait', '123m 456p 789s EE CC', 'EC'],
    ['single wait on an honour', '123m 456p 789s 111s E', 'E'],
    ['single wait on a run end', '1234m 456p 789s 111s', '14m'],
    ['three-sided wait', '23456m 456p 789s 11s', '147m'],
    ['nine gates waits on all nine', '1112345678999m', '123456789m'],
    ['thirteen orphans 13-sided wait', '19m 19p 19s ESWNCFP', '19m19p19sESWNCFP'],
    ['thirteen orphans single wait', '19m 19p 19s ESWNCFF', 'P'],
    ['not ready', '159m 159p 159s ESWN', ''],
  ])('%s', (_name, hand, expected) => {
    expect(waits(hand)).toBe(expected);
  });

  it('works with declared melds', () => {
    expect(waits('5m', 4)).toBe('5m');
    expect(waits('45m EE', 3)).toBe('36m');
  });

  it('ignores a wait on a kind the hand already holds all four of', () => {
    // 1111m + three sets can only want a fifth 1m, which doesn't exist.
    expect(waits('1111m 234p 567p 789s')).toBe('');
  });
});
