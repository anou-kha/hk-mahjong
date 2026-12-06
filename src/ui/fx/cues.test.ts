import { describe, expect, it } from 'vitest';
import type { HandEvent } from '../../engine';
import { cuesFor, finaleDuration, finaleFor, type Finale } from './cues';

const log: HandEvent[] = [
  { type: 'deal' },
  { type: 'bonus', seat: 1, tile: 140 },
  { type: 'discard', seat: 0, tile: 5 },
  { type: 'claim', seat: 2, claim: 'pung', tile: 5, from: 0 },
  { type: 'discard', seat: 2, tile: 9 },
  { type: 'draw', seat: 3, tile: 141, from: 'front' },
  { type: 'bonus', seat: 3, tile: 141 },
  { type: 'draw', seat: 3, tile: 30, from: 'back' },
  { type: 'kong', seat: 3, kind: 7, kongType: 'concealed' },
];

describe('cuesFor', () => {
  it('maps events to cues and skips flowers set aside during the deal', () => {
    expect(cuesFor(log, 0).map((c) => c.kind)).toEqual(['discard', 'meld', 'discard', 'draw', 'flower', 'draw', 'meld']);
  });

  it('starts from the given index', () => {
    const cues = cuesFor(log, 6);
    expect(cues[0]).toEqual({ kind: 'flower', seat: 3, tile: 141 });
    expect(cues[2]).toMatchObject({ kind: 'meld', meld: 'kong', concealed: true, tile: null, tileKind: 7 });
  });

  it('records where a claimed tile came from', () => {
    expect(cuesFor(log, 3)[0]).toEqual({ kind: 'meld', seat: 2, meld: 'pung', tile: 5, tileKind: null, from: 0, concealed: false });
  });
});

describe('finaleFor', () => {
  const win: HandEvent = { type: 'win', seat: 1, selfDrawn: false, tile: 9, from: 0 };

  it('notices when you dealt in', () => {
    const f = finaleFor({ type: 'win', wins: [{ seat: 1 } as never], deltas: [-8, 8, 0, 0] }, [...log, win], 0);
    expect(f).toMatchObject({ kind: 'win', winners: [1], dealtIn: true, youWon: false, selfDrawn: false });
  });

  it('marks limit hands, the rare event that gets a choir', () => {
    const limit = { seat: 1, score: { limit: true } } as never;
    const plain = { seat: 2, score: { limit: false } } as never;
    expect(finaleFor({ type: 'win', wins: [plain], deltas: [-8, 0, 8, 0] }, [...log, win], 0)).toMatchObject({ limit: false });
    expect(finaleFor({ type: 'win', wins: [plain, limit], deltas: [-16, 8, 8, 0] }, [...log, win], 0)).toMatchObject({ limit: true });
  });

  it('handles self-draws and drawn hands', () => {
    const self: HandEvent = { type: 'win', seat: 0, selfDrawn: true, tile: 9, from: null };
    expect(finaleFor({ type: 'win', wins: [{ seat: 0 } as never], deltas: [12, -4, -4, -4] }, [self], 0)).toMatchObject({
      youWon: true,
      dealtIn: false,
      selfDrawn: true,
    });
    expect(finaleFor({ type: 'draw', deltas: [0, 0, 0, 0] }, log, 0)).toEqual({ kind: 'exhausted' });
  });

  it('keeps finales within a few seconds, shorter on request', () => {
    const f = finaleFor({ type: 'draw', deltas: [0, 0, 0, 0] }, log, 0);
    const normal = finaleDuration(f, { short: false, ridiculous: false });
    expect(finaleDuration(f, { short: true, ridiculous: false })).toBeLessThan(normal);
    const dealtIn: Finale = { kind: 'win', winners: [1], tile: 1, selfDrawn: false, from: 0, youWon: false, dealtIn: true, limit: false, deltas: [-8, 8, 0, 0] };
    expect(finaleDuration(dealtIn, { short: false, ridiculous: true })).toBeLessThanOrEqual(4300);
    expect(finaleDuration(dealtIn, { short: true, ridiculous: true })).toBeLessThanOrEqual(3000);
    expect(finaleDuration(dealtIn, { short: false, ridiculous: true })).toBeGreaterThan(finaleDuration(dealtIn, { short: false, ridiculous: false }));
  });
});
