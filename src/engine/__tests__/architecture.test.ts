import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The engine must stay framework- and browser-free so a server can run it too. */
describe('engine architecture', () => {
  const root = join(__dirname, '..');
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return f === '__tests__' ? [] : walk(p);
      return f.endsWith('.ts') ? [p] : [];
    });
  const files = walk(root).map((p) => relative(root, p));

  it('finds the engine sources', () => {
    expect(files).toContain('game.ts');
    expect(files.some((f) => f.startsWith('bots'))).toBe(true);
  });

  it.each(files)('%s has no React, DOM, timers or Math.random', (file) => {
    const src = readFileSync(join(root, file), 'utf8');
    expect(src).not.toMatch(/from ['"]react/);
    expect(src).not.toMatch(/\b(window|document|localStorage)\./);
    expect(src).not.toMatch(/\bset(Timeout|Interval)\(/);
    if (file !== 'rng.ts') expect(src).not.toMatch(/Math\.random/);
  });
});
