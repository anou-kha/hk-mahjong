import { describe, expect, it } from 'vitest';
import {
  faanPoints,
  meetsMinimum,
  parseKinds,
  scoreHand,
  settleHand,
  settleWin,
  tilesFrom,
  type HandScore,
  type Meld,
  type TileId,
  type WinContext,
} from '..';

// ---------------------------------------------------------------------------
// Helpers

interface HandOpts {
  /** e.g. 'chow 123m', 'pung EEE', 'kong CCCC' (exposed), 'ckong NNNN' (concealed). */
  melds?: readonly string[];
  bonus?: string;
  ctx?: Partial<WinContext>;
  cap?: number;
}

/**
 * Score a hand. Default circumstances: won on a discard from seat 0, winner in
 * seat 1 (South seat wind), prevailing wind East, not the dealer.
 */
function score(concealed: string, opts: HandOpts = {}): HandScore | null {
  const used = new Set<TileId>();
  const melds: Meld[] = (opts.melds ?? []).map((m) => {
    const [type, notation] = m.split(' ');
    const tiles = tilesFrom(notation, used);
    return {
      type: type === 'ckong' ? 'kong' : (type as Meld['type']),
      kind: Math.min(...parseKinds(notation)),
      tiles,
      concealed: type === 'ckong',
    };
  });
  const concealedIds = tilesFrom(concealed, used);
  const context: WinContext = {
    seat: 1,
    seatWind: 1,
    prevailingWind: 0,
    isDealer: false,
    selfDrawn: false,
    discarder: 0,
    winningTile: concealedIds[concealedIds.length - 1],
    kongReplacement: false,
    doubleKongReplacement: false,
    bonusReplacement: false,
    robbingKong: false,
    lastTileDraw: false,
    lastTileDiscard: false,
    heavenly: false,
    earthly: false,
    ...opts.ctx,
  };
  if (context.selfDrawn) context.discarder = null;
  return scoreHand(
    { concealed: concealedIds, melds, bonus: tilesFrom(opts.bonus ?? '', used), context },
    { faanCap: opts.cap ?? 10 },
  );
}

/** Faan items as { id: faan }, summing repeated items (e.g. two dragon pungs). */
function breakdown(s: HandScore | null): Record<string, number> {
  if (!s) throw new Error('not a winning hand');
  const out: Record<string, number> = {};
  for (const i of s.items) out[i.id] = (out[i.id] ?? 0) + i.faan;
  return out;
}

const SELF: Partial<WinContext> = { selfDrawn: true };
// A plain hand with an exposed pung and a non-own flower: worth 0 faan.
const CHICKEN = ['456p 789s 234s NN', { melds: ['pung 555m'], bonus: '1f' }] as const;

// ---------------------------------------------------------------------------

describe('basic hands', () => {
  it('chicken hand scores 0', () => {
    const s = score(...CHICKEN)!;
    expect(s.faan).toBe(0);
    expect(s.items).toEqual([]);
    expect(meetsMinimum(s, { minFaan: 3 })).toBe(false);
    expect(meetsMinimum(s, { minFaan: 0 })).toBe(true);
  });

  it('concealed common hand on a discard: 3', () => {
    const s = score('123m 456p 789s 234s NN');
    expect(breakdown(s)).toEqual({ commonHand: 1, concealedHand: 1, noFlowers: 1 });
    expect(s!.faan).toBe(3);
  });

  it('self-drawn adds to concealed (both count): 4', () => {
    expect(breakdown(score('123m 456p 789s 234s NN', { ctx: SELF }))).toEqual({
      commonHand: 1,
      concealedHand: 1,
      noFlowers: 1,
      selfDrawn: 1,
    });
  });

  it('exposed common hand: 1', () => {
    expect(breakdown(score('456p 789s 234s NN', { melds: ['chow 123m'], bonus: '1f' }))).toEqual({ commonHand: 1 });
  });

  it('a pair of honours does not stop a common hand', () => {
    expect(breakdown(score('123m 456p 789s 234s CC'))).toMatchObject({ commonHand: 1 });
  });

  it('all pungs: 3', () => {
    expect(breakdown(score('777p 999s 222s NN', { melds: ['pung 555m'], bonus: '1f' }))).toEqual({ allPungs: 3 });
  });

  it('mixed one suit with a prevailing-wind pung: 6', () => {
    expect(breakdown(score('123m 456m 789m EEE NN'))).toEqual({
      mixedOneSuit: 3,
      prevailingWind: 1,
      concealedHand: 1,
      noFlowers: 1,
    });
  });

  it('pure one suit with all chows: 8', () => {
    const s = score('345m 567m 789m 99m', { melds: ['chow 123m'], bonus: '1f' });
    expect(breakdown(s)).toEqual({ pureOneSuit: 7, commonHand: 1 });
  });

  it('mixed orphans stacks with all pungs: 8', () => {
    expect(breakdown(score('111m 999p EEE CCC 11s'))).toEqual({
      allPungs: 3,
      mixedOrphans: 1,
      dragonPung: 1,
      prevailingWind: 1,
      concealedHand: 1,
      noFlowers: 1,
    });
  });
});

describe('honour pungs', () => {
  it('each dragon pung or kong is 1', () => {
    expect(breakdown(score('123m 456p 789s EE', { melds: ['pung CCC'], bonus: '1f' }))).toEqual({ dragonPung: 1 });
    expect(breakdown(score('123m 456p EE', { melds: ['pung CCC', 'kong FFFF'], bonus: '1f' }))).toEqual({
      dragonPung: 2,
    });
  });

  it('a dragon pair scores nothing on its own', () => {
    expect(breakdown(score('456p 789s 234s PP', { melds: ['pung 555m'], bonus: '1f' }))).toEqual({});
  });

  it('small dragons is 5 including its two dragon pungs', () => {
    const s = score('123m 456p PP', { melds: ['pung CCC', 'pung FFF'], bonus: '1f' });
    expect(breakdown(s)).toEqual({ smallDragons: 5 });
  });

  it('seat wind and prevailing wind', () => {
    // Seat South: SSS is the seat wind, EEE the prevailing wind, WWW nothing.
    expect(breakdown(score('123m 456p 789s NN', { melds: ['pung SSS'], bonus: '1f' }))).toEqual({ seatWind: 1 });
    expect(breakdown(score('123m 456p 789s NN', { melds: ['pung EEE'], bonus: '1f' }))).toEqual({ prevailingWind: 1 });
    expect(breakdown(score('123m 456p 789s NN', { melds: ['pung WWW'], bonus: '1f' }))).toEqual({});
  });

  it('double wind (seat = prevailing) is 2', () => {
    const s = score('123m 456p 789s NN', { melds: ['pung EEE'], bonus: '3f', ctx: { seatWind: 0, prevailingWind: 0 } });
    expect(breakdown(s)).toEqual({ seatWind: 1, prevailingWind: 1 });
  });

  it('a pair of the seat or prevailing wind scores nothing', () => {
    expect(breakdown(score('456p 789s 234s EE', { melds: ['pung 555m'], bonus: '1f' }))).toEqual({});
  });
});

describe('flowers and seasons (winner in seat South = number 2)', () => {
  const hand = (bonus: string) => breakdown(score('456p 789s 234s NN', { melds: ['pung 555m'], bonus }));

  it.each([
    ['', { noFlowers: 1 }],
    ['1f 3x', {}],
    ['2f', { ownFlower: 1 }],
    ['2x', { ownSeason: 1 }],
    ['2f 2x', { ownFlower: 1, ownSeason: 1 }],
    ['1234f', { allFlowers: 2 }],
    ['1234f 2x', { allFlowers: 2, ownSeason: 1 }],
    ['1234f 1234x', { allFlowers: 2, allSeasons: 2 }],
    ['134f 2f 4x', { allFlowers: 2 }],
  ])('bonus "%s"', (bonus, expected) => {
    expect(hand(bonus)).toEqual(expected);
  });

  it('own flower depends on the seat wind', () => {
    // 1f is not South's flower, but it is East's.
    const east = score('456p 789s 234s NN', { melds: ['pung 555m'], bonus: '1f', ctx: { seatWind: 0 } });
    expect(breakdown(east)).toEqual({ ownFlower: 1 });
  });
});

describe('winning conditions', () => {
  const chicken = (ctx: Partial<WinContext>) => breakdown(score(CHICKEN[0], { ...CHICKEN[1], ctx }));

  it.each<[string, Partial<WinContext>, Record<string, number>]>([
    ['self-drawn', { selfDrawn: true }, { selfDrawn: 1 }],
    ['kong replacement', { selfDrawn: true, kongReplacement: true }, { selfDrawn: 1, kongReplacement: 1 }],
    [
      'double kong replacement (includes self-drawn)',
      { selfDrawn: true, kongReplacement: true, doubleKongReplacement: true },
      { doubleKongReplacement: 8 },
    ],
    ['flower replacement', { selfDrawn: true, bonusReplacement: true }, { selfDrawn: 1, bonusReplacement: 1 }],
    [
      'flower replacement during a kong counts once, as the kong',
      { selfDrawn: true, kongReplacement: true, bonusReplacement: true },
      { selfDrawn: 1, kongReplacement: 1 },
    ],
    ['robbing the kong', { robbingKong: true }, { robbingKong: 1 }],
    ['last tile of the wall', { selfDrawn: true, lastTileDraw: true }, { selfDrawn: 1, lastTile: 1 }],
    ['final discard', { lastTileDiscard: true }, { lastTile: 1 }],
  ])('%s', (_name, ctx, expected) => {
    expect(chicken(ctx)).toEqual(expected);
  });

  it('a concealed kong keeps the hand concealed; an exposed kong does not', () => {
    expect(breakdown(score('123m 456p 789s NN', { melds: ['ckong 5555s'], bonus: '1f' }))).toEqual({ concealedHand: 1 });
    expect(breakdown(score('123m 456p 789s NN', { melds: ['kong 5555s'], bonus: '1f' }))).toEqual({});
  });
});

describe('limit hands', () => {
  const limitOf = (s: HandScore | null) => {
    expect(s).not.toBeNull();
    expect(s!.limit).toBe(true);
    expect(s!.items).toHaveLength(1);
    return [s!.items[0].id, s!.faan];
  };

  it.each<[string, string, HandOpts]>([
    ['thirteenOrphans', '19m 19p 19s ESWNCFP P', {}],
    ['nineGates', '1112345678999m 5m', {}],
    ['nineGates', '1112345678999m 9m', { ctx: SELF }],
    ['allKongs', '55s', { melds: ['kong 1111m', 'ckong EEEE', 'kong CCCC', 'kong 9999p'] }],
    ['greatWinds', 'EEE SSS WWW NNN 11m', {}],
    ['smallWinds', 'EEE SSS WWW NN 123m', {}],
    ['greatDragons', 'PPP 123m EE', { melds: ['pung CCC', 'pung FFF'] }],
    ['allHonours', 'EEE SSS CCC FFF PP', {}],
    ['allTerminals', '111m 999m 111p 999s 11s', {}],
    ['concealedPungs', '111m 555p 777s EEE NN', { ctx: SELF }],
    ['concealedPungs', '111m 777s EEE NN', { melds: ['ckong 5555p'], ctx: SELF }],
    ['heavenly', CHICKEN[0], { ...CHICKEN[1], ctx: { selfDrawn: true, heavenly: true, isDealer: true } }],
    ['earthly', CHICKEN[0], { ...CHICKEN[1], ctx: { earthly: true } }],
  ])('%s: %s', (id, hand, opts) => {
    expect(limitOf(score(hand, opts))).toEqual([id, 10]);
  });

  it('limit hands are worth the faan cap', () => {
    expect(score('EEE SSS WWW NNN 11m', { cap: 13 })!.faan).toBe(13);
    expect(score('EEE SSS WWW NNN 11m', { cap: 8 })!.faan).toBe(8);
  });

  it('concealed pungs needs a self-draw; on a discard it scores normally', () => {
    const s = score('111m 555p 777s EEE NN');
    expect(s!.limit).toBe(false);
    expect(breakdown(s)).toEqual({ allPungs: 3, prevailingWind: 1, concealedHand: 1, noFlowers: 1 });
  });

  it('concealed pungs is broken by an exposed pung', () => {
    expect(score('555p 777s EEE NN', { melds: ['pung 111m'], ctx: SELF })!.limit).toBe(false);
  });

  it('nine gates must be fully concealed', () => {
    // Same 14 tiles with 111m exposed: just a pure one suit hand.
    expect(breakdown(score('2345678999m 5m', { melds: ['pung 111m'], bonus: '1f' }))).toEqual({ pureOneSuit: 7 });
  });

  it('thirteen orphans cannot be made with a meld', () => {
    expect(score('19m 19p 19s ESWNCFP P', { melds: ['pung 555m'] })).toBeNull();
  });

  it('small winds needs the fourth wind as the pair', () => {
    const s = score('EEE SSS WWW CC 123m');
    expect(s!.limit).toBe(false);
  });
});

describe('choosing the best decomposition', () => {
  // 111222333m can be three pungs or three chows.
  it('on a discard, all pungs (9) beats all chows-plus-pung (6)', () => {
    const s = score('111222333m EEE NN');
    expect(breakdown(s)).toEqual({ mixedOneSuit: 3, allPungs: 3, prevailingWind: 1, concealedHand: 1, noFlowers: 1 });
    expect(s!.shape.type === 'standard' && s!.shape.sets.filter((x) => x.type === 'pung')).toHaveLength(4);
  });

  it('self-drawn, the same tiles are a concealed-pungs limit hand', () => {
    expect(score('111222333m EEE NN', { ctx: SELF })!.items[0].id).toBe('concealedPungs');
  });

  it('prefers chows when that gives a common hand', () => {
    // 111222333m 456m 99m: chows give common + pure one suit; pungs give nothing extra.
    expect(breakdown(score('111222333m 456m 99m'))).toEqual({
      commonHand: 1,
      pureOneSuit: 7,
      concealedHand: 1,
      noFlowers: 1,
    });
  });

  it('returns null for a non-winning hand', () => {
    expect(score('123m 456p 789s 234s NE')).toBeNull();
  });
});

describe('faan cap', () => {
  it('caps a big hand and marks it as limit', () => {
    // pure one suit 7 + all pungs 3 + self-drawn 1 + no flowers 1 = 12
    const s = score('555m 777m 99m', { melds: ['pung 111m', 'pung 333m'], ctx: SELF })!;
    expect(s.uncapped).toBe(12);
    expect(s.faan).toBe(10);
    expect(s.limit).toBe(true);
    const higher = score('555m 777m 99m', { melds: ['pung 111m', 'pung 333m'], ctx: SELF, cap: 13 })!;
    expect([higher.faan, higher.limit]).toEqual([12, false]);
  });

  it('exactly reaching the cap counts as limit', () => {
    const s = score('555m 777m 99m', { melds: ['pung 111m', 'pung 333m'], bonus: '1f' })!;
    expect([s.uncapped, s.faan, s.limit]).toEqual([10, 10, true]);
  });
});

describe('payouts', () => {
  it('full spicy doubles every faan', () => {
    expect([0, 1, 2, 3, 4, 5, 8, 10, 13].map((f) => faanPoints(f, 'fullSpicy'))).toEqual([
      1, 2, 4, 8, 16, 32, 256, 1024, 8192,
    ]);
  });

  it('half spicy doubles every two faan after 4', () => {
    expect(Array.from({ length: 14 }, (_, f) => faanPoints(f, 'halfSpicy'))).toEqual([
      1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384,
    ]);
  });

  const all = { payoutScheme: 'halfSpicy', discardPayment: 'discarderPaysAll' } as const;
  const half = { payoutScheme: 'halfSpicy', discardPayment: 'discarderPaysHalf' } as const;

  it('discard win, discarder pays all', () => {
    expect(settleWin({ faan: 3, context: { seat: 1, selfDrawn: false, discarder: 0 } }, all)).toEqual([-8, 8, 0, 0]);
  });

  it('self-draw: everyone pays half the table value', () => {
    expect(settleWin({ faan: 3, context: { seat: 2, selfDrawn: true, discarder: null } }, all)).toEqual([-4, -4, 12, -4]);
  });

  it('discard win, discarder pays half and the others a quarter', () => {
    expect(settleWin({ faan: 3, context: { seat: 1, selfDrawn: false, discarder: 3 } }, half)).toEqual([-2, 8, -2, -4]);
  });

  it('self-draw is the same under either discard rule', () => {
    const w = { faan: 5, context: { seat: 0, selfDrawn: true, discarder: null } };
    expect(settleWin(w, half)).toEqual(settleWin(w, all));
    expect(settleWin(w, all)).toEqual([36, -12, -12, -12]);
  });

  it('pays the limit at the cap value', () => {
    expect(settleWin({ faan: 10, context: { seat: 1, selfDrawn: false, discarder: 0 } }, all)).toEqual([-128, 128, 0, 0]);
    const full = { ...all, payoutScheme: 'fullSpicy' } as const;
    expect(settleWin({ faan: 10, context: { seat: 1, selfDrawn: false, discarder: 0 } }, full)).toEqual([-1024, 1024, 0, 0]);
  });

  it('the discarder pays each winner separately on a multiple win', () => {
    const d = settleHand(
      [
        { faan: 3, context: { seat: 1, selfDrawn: false, discarder: 0 } },
        { faan: 4, context: { seat: 3, selfDrawn: false, discarder: 0 } },
      ],
      all,
    );
    expect(d).toEqual([-24, 8, 0, 16]);
  });
});
