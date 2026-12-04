import { describe, expect, it } from 'vitest';
import { createRng, deriveSeed, shuffle, shuffledWall } from '..';

describe('seeded rng', () => {
  it('is deterministic per seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const seqA = Array.from({ length: 10 }, () => a.next());
    expect(Array.from({ length: 10 }, () => b.next())).toEqual(seqA);
    expect(Array.from({ length: 10 }, () => c.next())).not.toEqual(seqA);
    for (const x of seqA) expect(x >= 0 && x < 1).toBe(true);
  });

  it('can resume from its exported state', () => {
    const a = createRng(7);
    a.next();
    a.next();
    const resumed = createRng(a.state());
    expect(resumed.next()).toBe(a.next());
  });

  it('derives distinct child seeds', () => {
    const seeds = new Set(Array.from({ length: 1000 }, (_, i) => deriveSeed(123, i)));
    expect(seeds.size).toBe(1000);
    expect(deriveSeed(123, 5)).toBe(deriveSeed(123, 5));
  });

  it('shuffles into a permutation and reproduces walls', () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const sh = shuffle(items, createRng(1));
    expect([...sh].sort((x, y) => x - y)).toEqual(items);
    expect(sh).not.toEqual(items);
    expect(shuffledWall(99)).toEqual(shuffledWall(99));
    expect(shuffledWall(99)).not.toEqual(shuffledWall(100));
  });
});
