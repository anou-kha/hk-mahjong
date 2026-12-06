import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, normaliseConfig } from './config';

describe('normaliseConfig', () => {
  it('fills in defaults', () => {
    const c = normaliseConfig(null);
    expect(c).toEqual(DEFAULT_CONFIG);
    expect(c.ridiculous).toBe(false);
  });

  it('carries the old animations switch over to the animation level', () => {
    expect(normaliseConfig({ animations: false }).animationLevel).toBe('off');
    expect(normaliseConfig({ animations: true }).animationLevel).toBe('full');
    expect(normaliseConfig({ animations: false, animationLevel: 'subtle' }).animationLevel).toBe('subtle');
    expect('animations' in normaliseConfig({ animations: false })).toBe(false);
  });

  it('keeps saved choices', () => {
    const c = normaliseConfig({ ridiculous: true, shortAnimations: true, theme: 'dark' });
    expect(c.ridiculous).toBe(true);
    expect(c.shortAnimations).toBe(true);
    expect(c.theme).toBe('dark');
  });
});
