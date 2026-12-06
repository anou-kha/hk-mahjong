import { describe, expect, it } from 'vitest';
import { median, QualityGovernor, TOO_SLOW, WINDOW } from './quality';

/** Report `n` frames `dt` ms apart, starting after `from`. Returns the last timestamp. */
function run(g: QualityGovernor, n: number, dt: number, from = 1000): number {
  let t = from;
  for (let i = 0; i < n; i++) g.tick((t += dt));
  return t;
}

describe('effects quality', () => {
  it('takes the median of frame times', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('keeps full detail while effects run smoothly', () => {
    const g = new QualityGovernor('high');
    run(g, WINDOW * 5, 16.7);
    expect(g.level).toBe('high');
  });

  it('steps down a level after a window of slow frames, and again if still slow', () => {
    const g = new QualityGovernor('high');
    const changes: string[] = [];
    g.onChange((q) => changes.push(q));
    let t = run(g, WINDOW + 1, TOO_SLOW + 10);
    expect(g.level).toBe('medium');
    t = run(g, WINDOW, TOO_SLOW + 10, t);
    expect(g.level).toBe('low');
    run(g, WINDOW * 3, 100, t);
    expect(g.level).toBe('low');
    expect(changes).toEqual(['medium', 'low']);
  });

  it('shrugs off the odd hitch: it judges by the median', () => {
    const g = new QualityGovernor('high');
    let t = 1000;
    for (let i = 0; i < WINDOW * 3; i++) g.tick((t += i % 10 === 0 ? 120 : 16.7));
    expect(g.level).toBe('high');
  });

  it('counts a frame once when several loops report it, and starts afresh after a pause', () => {
    const g = new QualityGovernor('high');
    let t = 1000;
    for (let i = 0; i < WINDOW - 5; i++) {
      t += TOO_SLOW + 10;
      g.tick(t);
      g.tick(t);
    }
    // A pause (no effects running) throws away the half-full window.
    run(g, 10, TOO_SLOW + 10, t + 5000);
    expect(g.level).toBe('high');
  });

  it('gives each level its trade-offs', () => {
    const high = new QualityGovernor('high').detail;
    const low = new QualityGovernor('low').detail;
    expect(high).toMatchObject({ particles: 1, camera: true, backCanvas: true, finery: true });
    expect(low.particles).toBeLessThan(0.5);
    expect(low).toMatchObject({ camera: false, backCanvas: false, finery: false, turnTrail: false });
  });
});
