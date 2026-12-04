import { describe, expect, it } from 'vitest';
import {
  allocateIds,
  bonusNumber,
  countKinds,
  EAST,
  formatKinds,
  GREEN,
  isBonus,
  isDragon,
  isHonor,
  isTerminal,
  isTerminalOrHonor,
  isWind,
  kindName,
  kindOf,
  parseKinds,
  rankOf,
  RED,
  suitOf,
  TOTAL_TILES,
  WHITE,
} from '..';

describe('tile set', () => {
  it('has 144 tiles: 4 of each of 34 playable kinds plus 8 unique bonus tiles', () => {
    const perKind = new Map<number, number>();
    for (let id = 0; id < TOTAL_TILES; id++) perKind.set(kindOf(id), (perKind.get(kindOf(id)) ?? 0) + 1);
    expect(perKind.size).toBe(42);
    for (let k = 0; k < 34; k++) expect(perKind.get(k)).toBe(4);
    for (let k = 34; k < 42; k++) expect(perKind.get(k)).toBe(1);
  });

  it('classifies kinds', () => {
    const [m1, m5, p9, s1] = parseKinds('15m9p1s');
    expect([suitOf(m1), rankOf(m1)]).toEqual(['m', 1]);
    expect([suitOf(m5), rankOf(m5)]).toEqual(['m', 5]);
    expect([suitOf(p9), rankOf(p9)]).toEqual(['p', 9]);
    expect([suitOf(s1), rankOf(s1)]).toEqual(['s', 1]);
    expect(isTerminal(m1) && isTerminal(p9) && !isTerminal(m5)).toBe(true);
    expect(isHonor(EAST) && isWind(EAST) && !isDragon(EAST)).toBe(true);
    expect(isDragon(RED) && isDragon(GREEN) && isDragon(WHITE)).toBe(true);
    expect(isTerminalOrHonor(WHITE) && !isTerminalOrHonor(m5)).toBe(true);
    expect(suitOf(EAST)).toBeNull();
  });

  it('numbers bonus tiles 1-4 to match seat winds', () => {
    const [f1, f4, x1, x3] = parseKinds('14f13x');
    expect([f1, f4, x1, x3].every(isBonus)).toBe(true);
    expect([f1, f4, x1, x3].map(bonusNumber)).toEqual([1, 4, 1, 3]);
    expect(kindName(f1)).toMatch(/Plum/);
    expect(kindName(x3)).toMatch(/Autumn/);
  });
});

describe('notation', () => {
  it('parses suits, honor letters, z-notation and bonus tiles', () => {
    expect(parseKinds('123m')).toEqual([0, 1, 2]);
    expect(parseKinds('9p 1s')).toEqual([17, 18]);
    expect(parseKinds('ESWNCFP')).toEqual([27, 28, 29, 30, 31, 32, 33]);
    expect(parseKinds('1234567z')).toEqual([27, 28, 29, 30, 31, 32, 33]);
    expect(parseKinds('1f4x')).toEqual([34, 41]);
  });

  it('round-trips through formatKinds', () => {
    const s = '1199m234p789sEESCCC2f3x';
    expect(formatKinds(parseKinds(s))).toBe(s);
  });

  it('rejects malformed notation', () => {
    expect(() => parseKinds('0m')).toThrow();
    expect(() => parseKinds('123')).toThrow();
    expect(() => parseKinds('m')).toThrow();
    expect(() => parseKinds('8z')).toThrow();
    expect(() => parseKinds('5f')).toThrow();
    expect(() => parseKinds('1q')).toThrow();
  });

  it('allocates distinct physical tiles and refuses a fifth copy', () => {
    const ids = allocateIds(parseKinds('1111m'));
    expect(new Set(ids).size).toBe(4);
    expect(() => allocateIds(parseKinds('11111m'))).toThrow();
    expect(() => allocateIds(parseKinds('1f1f'))).toThrow();
  });

  it('counts kinds, ignoring bonus tiles', () => {
    const c = countKinds(parseKinds('113mE1f'));
    expect(c.length).toBe(34);
    expect(c[0]).toBe(2);
    expect(c[2]).toBe(1);
    expect(c[EAST]).toBe(1);
    expect(c.reduce((a, b) => a + b)).toBe(4);
  });
});
