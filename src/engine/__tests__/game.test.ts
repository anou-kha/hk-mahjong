import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createGame,
  formatKinds,
  formatTiles,
  getPlayerView,
  IllegalActionError,
  kindOf,
  kongKinds,
  legalActions,
  pendingSeats,
  replay,
  tilesLeft,
  type Action,
  type ClaimStep,
  type GameState,
  type WallSpec,
} from '..';
import { checkInvariants, concealedKinds, discardKind, k, respond, rigged } from './helpers';

// Seat 0 deals. Seat 0 discards 5p first; seat 1 can win (4-6p wait) or chow,
// seat 2 can pung, seat 3 can win (single 5p wait).
const CLAIMS: WallSpec = {
  hands: [
    '9m 19p 19s ESWNCFP 5p 4s',
    '123m 456m 789m 46p SS',
    '55p 111s 222s 345s 7s 9s',
    '123p 789p 111m 888m 5p',
  ],
  draws: 'E 8s 3m',
};

describe('dealing', () => {
  it('deals 14 tiles to the dealer and 13 to everyone else', () => {
    const s = applyAction(createGame({ seed: 5 }), { type: 'startHand' });
    const h = s.hand!;
    expect(h.players.map((p) => p.concealed.length)).toEqual([14, 13, 13, 13]);
    expect(h.front).toBe(53);
    expect(h.players.flatMap((p) => p.concealed).every((t) => kindOf(t) < 34)).toBe(true);
    expect(h.players.reduce((n, p) => n + p.bonus.length, 0)).toBe(144 - h.back);
    expect(h.step).toMatchObject({ type: 'discard', seat: 0, source: 'deal' });
    expect(s.phase).toBe('playing');
    checkInvariants(s);
  });

  it('is reproducible from the seed and differs between seeds', () => {
    const deal = (seed: number) => applyAction(createGame({ seed }), { type: 'startHand' }).hand!;
    expect(deal(77)).toEqual(deal(77));
    expect(deal(77).wall).not.toEqual(deal(78).wall);
    // A hand can be replayed on its own from its recorded seed.
    const original = deal(77);
    const again = applyAction(createGame({ seed: 0 }), { type: 'startHand', seed: original.seed });
    expect(again.hand!.wall).toEqual(original.wall);
  });

  it('replaces bonus tiles from the back of the wall, dealer first, chaining if needed', () => {
    const s = rigged({
      hands: [
        '1f 123m 456m 789m 123p E',
        '2x 456p 789p 123s 456s',
        '789s 99s 55p 66p 77p 8m N',
        'SSS WWW NNN 999m C',
      ],
      replacements: 'E 2f 7s',
    });
    const h = s.hand!;
    expect(formatTiles(h.players[0].bonus)).toBe('1f');
    expect(formatTiles(h.players[1].bonus)).toBe('2f2x');
    expect(formatKinds(concealedKinds(s, 0))).toBe('123456789m123pEE');
    expect(formatKinds(concealedKinds(s, 1))).toBe('456789p1234567s');
    expect(h.back).toBe(141);
    checkInvariants(s);
  });
});

describe('turn flow and claims', () => {
  it('moves to the next player when nobody can claim (chow only from the left)', () => {
    // Seat 2 holds 3s+5s but is not to the discarder's right, so cannot chow 4s.
    let s = rigged(CLAIMS);
    s = discardKind(s, 0, '4s');
    expect(s.hand!.step).toMatchObject({ type: 'discard', seat: 1, source: 'wall' });
    expect(kindOf((s.hand!.step as { drawn: number }).drawn)).toBe(k('E'));
    checkInvariants(s);
  });

  it('offers each seat exactly its legal claims', () => {
    const s = discardKind(rigged(CLAIMS), 0, '5p');
    const step = s.hand!.step as ClaimStep;
    expect(step.type).toBe('claims');
    expect(step.options[0]).toBeNull();
    expect(step.options[1]).toEqual({ win: true, pung: false, kong: false, chows: [k('4p')] });
    expect(step.options[2]).toEqual({ win: false, pung: true, kong: false, chows: [] });
    expect(step.options[3]).toEqual({ win: true, pung: false, kong: false, chows: [] });
    expect(pendingSeats(s)).toEqual([1, 2, 3]);
  });

  it('gives a discard to only the first winner after the discarder (head bump)', () => {
    let s = discardKind(rigged(CLAIMS), 0, '5p');
    s = respond(s, { 1: { type: 'win' }, 2: { type: 'pung' }, 3: { type: 'win' } });
    const r = s.hand!.result!;
    expect(r.type).toBe('win');
    if (r.type !== 'win') return;
    expect(r.wins.map((w) => w.seat)).toEqual([1]);
    const ctx = r.wins[0].context;
    expect(ctx).toMatchObject({ selfDrawn: false, discarder: 0, earthly: true, heavenly: false });
    expect(kindOf(ctx.winningTile)).toBe(k('5p'));
    expect(formatTiles(r.wins[0].concealed)).toBe('123456789m456pSS');
    expect(s.hand!.players[0].discards.at(-1)!.claimedBy).toBe(1);
  });

  it('lets later players win if the first passes', () => {
    let s = discardKind(rigged(CLAIMS), 0, '5p');
    s = respond(s, { 1: { type: 'pass' }, 2: { type: 'pung' }, 3: { type: 'win' } });
    const r = s.hand!.result!;
    expect(r.type === 'win' && r.wins.map((w) => w.seat)).toEqual([3]);
  });

  it('allows several winners on one discard when configured', () => {
    let s = discardKind(rigged(CLAIMS, { multipleWinners: true }), 0, '5p');
    s = respond(s, { 1: { type: 'win' }, 3: { type: 'win' } });
    const r = s.hand!.result!;
    expect(r.type === 'win' && r.wins.map((w) => w.seat)).toEqual([1, 3]);
  });

  it('gives pung priority over chow and skips the players in between', () => {
    let s = discardKind(rigged(CLAIMS), 0, '5p');
    s = respond(s, { 1: { type: 'chow', low: k('4p') }, 2: { type: 'pung' } });
    const h = s.hand!;
    expect(h.step).toMatchObject({ type: 'discard', seat: 2, source: 'claim', drawn: null });
    expect(h.players[2].melds).toHaveLength(1);
    expect(h.players[2].melds[0]).toMatchObject({ type: 'pung', kind: k('5p'), concealed: false, claimedFrom: 0 });
    expect(h.players[2].concealed).toHaveLength(11);
    expect(h.players[0].discards.at(-1)!.claimedBy).toBe(2);
    expect(h.interrupted).toBe(true);
    checkInvariants(s);
    // No self-drawn win after a claim, and the next turn goes to seat 3.
    expect(() => applyAction(s, { type: 'selfDrawWin', seat: 2 })).toThrow(IllegalActionError);
    s = discardKind(s, 2, '7s');
    expect(s.hand!.step).toMatchObject({ type: 'discard', seat: 3 });
  });

  it('forms a chow from the left player', () => {
    let s = discardKind(rigged(CLAIMS), 0, '5p');
    s = respond(s, { 1: { type: 'chow', low: k('4p') } });
    const meld = s.hand!.players[1].melds[0];
    expect(meld).toMatchObject({ type: 'chow', kind: k('4p'), claimedFrom: 0 });
    expect(formatTiles(meld.tiles)).toBe('456p');
    expect(s.hand!.step).toMatchObject({ type: 'discard', seat: 1, source: 'claim' });
    checkInvariants(s);
  });

  it('draws for the next player when everyone passes', () => {
    let s = discardKind(rigged(CLAIMS), 0, '5p');
    s = respond(s);
    expect(s.hand!.step).toMatchObject({ type: 'discard', seat: 1, source: 'wall' });
    checkInvariants(s);
  });

  it('rejects illegal actions', () => {
    const s = rigged(CLAIMS);
    const tileOf = (seat: number) => s.hand!.players[seat].concealed[0];
    const bad: Action[] = [
      { type: 'discard', seat: 1, tile: tileOf(1) },
      { type: 'discard', seat: 0, tile: tileOf(1) },
      { type: 'claim', seat: 1, decision: { type: 'pass' } },
      { type: 'selfDrawWin', seat: 0 },
      { type: 'kong', seat: 0, kind: k('E') },
      { type: 'startHand' },
    ];
    for (const a of bad) expect(() => applyAction(s, a), JSON.stringify(a)).toThrow(IllegalActionError);

    const c = discardKind(s, 0, '5p');
    expect(() => applyAction(c, { type: 'claim', seat: 2, decision: { type: 'win' } })).toThrow(IllegalActionError);
    expect(() => applyAction(c, { type: 'claim', seat: 1, decision: { type: 'chow', low: k('3p') } })).toThrow();
    expect(() => applyAction(c, { type: 'claim', seat: 0, decision: { type: 'pass' } })).toThrow();
    const once = applyAction(c, { type: 'claim', seat: 2, decision: { type: 'pass' } });
    expect(() => applyAction(once, { type: 'claim', seat: 2, decision: { type: 'pung' } })).toThrow();
  });

  it('never mutates the input state', () => {
    const s = rigged(CLAIMS);
    const before = JSON.stringify(s);
    discardKind(s, 0, '5p');
    expect(JSON.stringify(s)).toBe(before);
  });

  it('lists legal actions', () => {
    const s = discardKind(rigged(CLAIMS), 0, '5p');
    expect(legalActions(s, 0)).toEqual([]);
    expect(legalActions(s, 1).map((a) => (a.type === 'claim' ? a.decision.type : a.type))).toEqual([
      'pass',
      'win',
      'chow',
    ]);
    const d = legalActions(rigged(CLAIMS), 0);
    expect(d.filter((a) => a.type === 'discard')).toHaveLength(14);
  });
});

// Shared opponents for the kong scenarios.
const KONG_OTHERS = ['123p 456p 789p 123s C', '456s 789s 11s 22p 33p W', '999s 88s 77s 66p C W SS'] as const;

describe('kongs', () => {
  it('declares a concealed kong and wins on the replacement tile', () => {
    let s = rigged({ hands: ['EEEE 123m 456m 789m 5p', ...KONG_OTHERS], replacements: '5p' });
    expect(kongKinds(s, 0)).toEqual([k('E')]);
    s = applyAction(s, { type: 'kong', seat: 0, kind: k('E') });
    const h = s.hand!;
    expect(h.players[0].melds[0]).toMatchObject({ type: 'kong', kind: k('E'), concealed: true });
    expect(h.step).toMatchObject({ type: 'discard', seat: 0, source: 'kong', kongsThisTurn: 1 });
    checkInvariants(s);
    s = applyAction(s, { type: 'selfDrawWin', seat: 0 });
    const r = s.hand!.result!;
    expect(r.type === 'win' && r.wins[0].context).toMatchObject({
      selfDrawn: true,
      kongReplacement: true,
      doubleKongReplacement: false,
      heavenly: false,
    });
  });

  it('flags a win after two consecutive kongs', () => {
    let s = rigged({ hands: ['EEEE NNNN 123m 456m', ...KONG_OTHERS], replacements: '5p 5p' });
    s = applyAction(s, { type: 'kong', seat: 0, kind: k('E') });
    s = applyAction(s, { type: 'kong', seat: 0, kind: k('N') });
    s = applyAction(s, { type: 'selfDrawWin', seat: 0 });
    const r = s.hand!.result!;
    expect(r.type === 'win' && r.wins[0].context.doubleKongReplacement).toBe(true);
  });

  it('claims an exposed kong from a discard and draws a replacement', () => {
    // Seat 1 holds 555p; seat 0 discards the fourth.
    let s = rigged({
      hands: ['5p 19m 19s ESWNCFP 2s 3s', '555p 123m 456m 789m C', '46p 123s 456s 789s NN', '111p 999p 222m 888m S'],
      replacements: '7m',
    });
    s = discardKind(s, 0, '5p');
    s = respond(s, { 1: { type: 'kong' } });
    const h = s.hand!;
    expect(h.players[1].melds[0]).toMatchObject({ type: 'kong', concealed: false, claimedFrom: 0 });
    expect(h.step).toMatchObject({ type: 'discard', seat: 1, source: 'kong' });
    expect(kindOf((h.step as { drawn: number }).drawn)).toBe(k('7m'));
    checkInvariants(s);
  });

  it('refuses a kong when no replacement tile is left', () => {
    const s = rigged({ hands: ['EEEE 123m 456m 789m 5p', ...KONG_OTHERS] }, { reservedTiles: 91 });
    expect(tilesLeft(s.hand!, s.settings)).toBe(0);
    expect(kongKinds(s, 0)).toEqual([]);
    expect(() => applyAction(s, { type: 'kong', seat: 0, kind: k('E') })).toThrow(IllegalActionError);
  });
});

describe('robbing the kong', () => {
  // Seat 1 pungs 5p (keeping its third 5p), later promotes the pung to a kong;
  // seat 2 is waiting on 5p (4-6p).
  const ROB: WallSpec = {
    hands: ['5p 19m 19s ESWNCFP 2s 3s', '555p 123m 456m 789m C', '46p 123s 456s 789s NN', '111p 999p 222m 888m S'],
    draws: '3m 4m 6s 7m',
    replacements: '8p',
  };

  function upToPromotion(): GameState {
    let s = rigged(ROB);
    s = discardKind(s, 0, '5p');
    s = respond(s, { 1: { type: 'pung' } }); // seat 2 could win here but passes
    s = discardKind(s, 1, 'C');
    s = discardKind(s, 2, '3m');
    s = discardKind(s, 3, '4m');
    s = discardKind(s, 0, '6s');
    expect(s.hand!.step).toMatchObject({ type: 'discard', seat: 1, source: 'wall' });
    expect(kongKinds(s, 1)).toEqual([k('5p')]);
    return applyAction(s, { type: 'kong', seat: 1, kind: k('5p') });
  }

  it('opens a win-only window when a pung is promoted', () => {
    const s = upToPromotion();
    expect(s.hand!.step).toMatchObject({ type: 'robKong', seat: 1 });
    expect(pendingSeats(s)).toEqual([2]);
    expect(legalActions(s, 2).map((a) => a.type === 'claim' && a.decision.type)).toEqual(['pass', 'win']);
    checkInvariants(s);
  });

  it('lets a waiting player rob the kong', () => {
    const s = respond(upToPromotion(), { 2: { type: 'win' } });
    const r = s.hand!.result!;
    expect(r.type).toBe('win');
    if (r.type !== 'win') return;
    expect(r.wins[0]).toMatchObject({ seat: 2 });
    expect(r.wins[0].context).toMatchObject({ robbingKong: true, discarder: 1, selfDrawn: false });
    expect(s.hand!.players[1].melds[0].type).toBe('pung');
  });

  it('completes the kong if nobody robs it', () => {
    const s = respond(upToPromotion());
    const h = s.hand!;
    expect(h.players[1].melds[0]).toMatchObject({ type: 'kong', promoted: true });
    expect(h.players[1].melds[0].tiles).toHaveLength(4);
    expect(h.step).toMatchObject({ type: 'discard', seat: 1, source: 'kong' });
    expect(kindOf((h.step as { drawn: number }).drawn)).toBe(k('8p'));
    checkInvariants(s);
  });
});

describe('special wins', () => {
  const HEAVENLY: WallSpec = {
    hands: ['123m 456m 789m 123p EE', '456p 789p 123s 456s C', '789s 99s 55p 66p 77p 8m N', 'SSS WWW NNN 999m C'],
  };

  it('heavenly hand: the dealer wins with the dealt tiles', () => {
    const s = applyAction(rigged(HEAVENLY), { type: 'selfDrawWin', seat: 0 });
    const r = s.hand!.result!;
    expect(r.type === 'win' && r.wins[0].context).toMatchObject({ heavenly: true, selfDrawn: true, isDealer: true });
  });

  it('earthly hand only on the dealer’s first discard', () => {
    // (The earthly case itself is covered by the head-bump test above.)
    // The same win on the dealer's second discard is not earthly.
    let s = rigged({ ...CLAIMS, draws: 'E 8s 3m 2m' });
    s = discardKind(s, 0, '4s');
    s = discardKind(s, 1, 'E');
    s = discardKind(s, 2, '7s');
    s = discardKind(s, 3, '3m');
    s = discardKind(s, 0, '5p');
    s = respond(s, { 1: { type: 'win' } });
    const r = s.hand!.result!;
    expect(r.type === 'win' && r.wins[0].context.earthly).toBe(false);
  });

  // Reserve all but two tiles so the end of the wall arrives quickly:
  // seat 1 draws E, seat 2 draws 8s (the last tile).
  const SHORT = { reservedTiles: 144 - 53 - 2 };

  function toLastTile(): GameState {
    let s = rigged(CLAIMS, SHORT);
    s = discardKind(s, 0, '4s');
    s = discardKind(s, 1, 'E');
    expect(tilesLeft(s.hand!, s.settings)).toBe(0);
    return s;
  }

  it('last tile of the wall (self-drawn)', () => {
    const s = applyAction(toLastTile(), { type: 'selfDrawWin', seat: 2 });
    const r = s.hand!.result!;
    expect(r.type === 'win' && r.wins[0].context).toMatchObject({ lastTileDraw: true, selfDrawn: true });
  });

  it('the final discard can only be claimed for a win', () => {
    const s = discardKind(toLastTile(), 2, '5p');
    const step = s.hand!.step as ClaimStep;
    expect(step.options[1]).toEqual({ win: true, pung: false, kong: false, chows: [] });
    const won = respond(s, { 1: { type: 'win' } });
    const r = won.hand!.result!;
    expect(r.type === 'win' && r.wins[0].context.lastTileDiscard).toBe(true);
  });

  it('exhaustive draw when the wall runs out', () => {
    const s = discardKind(toLastTile(), 2, '7s');
    expect(s.hand!.result).toEqual({ type: 'draw', deltas: [0, 0, 0, 0] });
    expect(s.hand!.events.at(-1)).toEqual({ type: 'exhausted' });
  });
});

describe('dealer rotation and game length', () => {
  /** Play a hand that ends in an immediate exhaustive draw. */
  function drawnHand(s: GameState): GameState {
    s = applyAction(s, { type: 'startHand' });
    const dealer = s.hand!.dealer;
    s = applyAction(s, { type: 'discard', seat: dealer, tile: s.hand!.players[dealer].concealed[0] });
    const step = s.hand!.step;
    if (step.type === 'claims') s = respond(s);
    expect(s.hand!.result?.type).toBe('draw');
    return s;
  }

  it('dealer keeps the deal on a draw by default', () => {
    const s = drawnHand(createGame({ seed: 3, settings: { reservedTiles: 91 } }));
    expect(s).toMatchObject({ dealer: 0, dealerStreak: 1, dealerPasses: 0, phase: 'betweenHands' });
  });

  it('dealer keeps the deal after winning', () => {
    const s = applyAction(
      rigged({
        hands: ['123m 456m 789m 123p EE', '456p 789p 123s 456s C', '789s 99s 55p 66p 77p 8m N', 'SSS WWW NNN 999m C'],
      }),
      { type: 'selfDrawWin', seat: 0 },
    );
    expect(s).toMatchObject({ dealer: 0, dealerStreak: 1, phase: 'betweenHands' });
  });

  it('deal passes when another player wins', () => {
    const s = respond(discardKind(rigged(CLAIMS), 0, '5p'), { 1: { type: 'win' } });
    expect(s).toMatchObject({ dealer: 1, dealerStreak: 0, dealerPasses: 1, prevailingWind: 0 });
  });

  it('advances the prevailing wind after four dealers and ends after the configured rounds', () => {
    let s = createGame({ seed: 9, settings: { reservedTiles: 91, dealerKeepsOnDraw: false, rounds: 2 } });
    const dealers: number[] = [];
    const winds: number[] = [];
    while (s.phase !== 'gameOver') {
      s = drawnHand(s);
      dealers.push(s.hand!.dealer);
      winds.push(s.hand!.prevailingWind);
    }
    expect(dealers).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    expect(winds).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(s.history).toHaveLength(8);
    expect(() => applyAction(s, { type: 'startHand' })).toThrow(IllegalActionError);
  });

  it('seat winds follow the dealer', () => {
    const s = respond(discardKind(rigged(CLAIMS), 0, '5p'), { 1: { type: 'win' } });
    const next = applyAction(s, { type: 'startHand' });
    expect(getPlayerView(next, 1).players.map((p) => p.seatWind)).toEqual([3, 0, 1, 2]);
  });
});

describe('player view', () => {
  it('hides other hands and the drawn tile from opponents', () => {
    let s = rigged(CLAIMS);
    s = discardKind(s, 0, '4s'); // seat 1 draws E
    const mine = getPlayerView(s, 1);
    const theirs = getPlayerView(s, 2);
    expect(mine.players[1].concealed).toHaveLength(14);
    expect(mine.players[0].concealed).toBeNull();
    expect(mine.players[0].concealedCount).toBe(13);
    expect(mine.step).toMatchObject({ type: 'discard', seat: 1 });
    expect(mine.step?.type === 'discard' && mine.step.drawn).not.toBeNull();
    expect(theirs.step?.type === 'discard' && theirs.step.drawn).toBeNull();
    expect(JSON.stringify(theirs)).not.toContain('"wall":');
  });

  it('shows only your own claim options', () => {
    const s = discardKind(rigged(CLAIMS), 0, '5p');
    const v1 = getPlayerView(s, 1);
    const v0 = getPlayerView(s, 0);
    expect(v1.step?.type === 'claims' && v1.step.myOptions?.win).toBe(true);
    expect(v0.step?.type === 'claims' && v0.step.myOptions).toBeNull();
  });

  it('reveals all hands once the hand is over', () => {
    const s = respond(discardKind(rigged(CLAIMS), 0, '5p'), { 1: { type: 'win' } });
    expect(getPlayerView(s, 0).players.every((p) => p.concealed !== null)).toBe(true);
  });
});

describe('serialisation and replay', () => {
  it('state survives a JSON round trip and replays identically', () => {
    const actions: Action[] = [{ type: 'startHand' }];
    let s = applyAction(createGame({ seed: 2024 }), actions[0]);
    for (let i = 0; i < 12 && s.phase === 'playing'; i++) {
      const step = s.hand!.step;
      const a: Action =
        step.type === 'discard'
          ? { type: 'discard', seat: step.seat, tile: s.hand!.players[step.seat].concealed[0] }
          : { type: 'claim', seat: pendingSeats(s)[0], decision: { type: 'pass' } };
      actions.push(a);
      const viaJson = applyAction(JSON.parse(JSON.stringify(s)), a);
      s = applyAction(s, a);
      expect(viaJson).toEqual(s);
    }
    expect(replay(createGame({ seed: 2024 }), actions)).toEqual(s);
  });
});

describe('scoring during play', () => {
  // Seat 1 ends up waiting on 1s/4s with a hand worth only 1 faan (concealed;
  // its flower 1f is not South's). Seat 3 discards 4s on its first turn.
  const LOW: WallSpec = {
    hands: [
      '19m 19p 19s ESWCFP 5m 6m',
      '1f 555m 456p 789s 23s N',
      '234m 234p 678s 99s 7p 8p',
      '777m 888m 222s 4s 567p',
    ],
    draws: 'C F P',
    replacements: 'N',
  };

  function toSeat3Discard(settings = {}): GameState {
    let s = rigged(LOW, settings);
    s = discardKind(s, 0, '6m');
    s = discardKind(s, 1, 'C');
    s = discardKind(s, 2, 'F');
    return discardKind(s, 3, '4s');
  }

  it('does not offer a win below the minimum faan', () => {
    const s = toSeat3Discard();
    expect(s.hand!.step).toMatchObject({ type: 'discard', seat: 0 });
  });

  it('offers it once the minimum is low enough, and scores it', () => {
    let s = toSeat3Discard({ minFaan: 1 });
    expect((s.hand!.step as ClaimStep).options[1]).toMatchObject({ win: true });
    s = respond(s, { 1: { type: 'win' } });
    const r = s.hand!.result!;
    expect(r.type).toBe('win');
    if (r.type !== 'win') return;
    expect(r.wins[0].score.faan).toBe(1);
    expect(r.wins[0].score.items.map((i) => i.id)).toEqual(['concealedHand']);
    expect(r.deltas).toEqual([0, 2, 0, -2]);
    expect(s.players.map((p) => p.score)).toEqual([0, 2, 0, -2]);
  });

  it('settles a discard win: the discarder pays the limit', () => {
    // Earthly hand (limit, 10 faan = 128 half-spicy) off the dealer.
    const s = respond(discardKind(rigged(CLAIMS), 0, '5p'), { 1: { type: 'win' } });
    const r = s.hand!.result!;
    expect(r.type === 'win' && r.wins[0].score.items[0].id).toBe('earthly');
    expect(s.players.map((p) => p.score)).toEqual([-128, 128, 0, 0]);
  });

  it('settles a self-drawn win: everyone pays half', () => {
    const s = applyAction(
      rigged({
        hands: ['123m 456m 789m 123p EE', '456p 789p 123s 456s C', '789s 99s 55p 66p 77p 8m N', 'SSS WWW NNN 999m C'],
      }),
      { type: 'selfDrawWin', seat: 0 },
    );
    expect(s.players.map((p) => p.score)).toEqual([192, -64, -64, -64]);
  });

  it('records the faan breakdown for a kong-replacement win', () => {
    let s = rigged({ hands: ['EEEE 123m 456m 789m 5p', ...KONG_OTHERS], replacements: '5p' });
    s = applyAction(s, { type: 'kong', seat: 0, kind: k('E') });
    s = applyAction(s, { type: 'selfDrawWin', seat: 0 });
    const r = s.hand!.result!;
    if (r.type !== 'win') throw new Error('expected a win');
    // Dealer is East in the East round: E kong is seat + prevailing wind.
    expect(Object.fromEntries(r.wins[0].score.items.map((i) => [i.id, i.faan]))).toEqual({
      seatWind: 1,
      prevailingWind: 1,
      noFlowers: 1,
      selfDrawn: 1,
      concealedHand: 1,
      kongReplacement: 1,
    });
    expect(r.wins[0].score.faan).toBe(6);
    // 6 faan = 32 points; self-drawn, so each opponent pays half.
    expect(s.players.map((p) => p.score)).toEqual([48, -16, -16, -16]);
  });

  it('pays every winner on a multiple win', () => {
    const s = respond(discardKind(rigged(CLAIMS, { multipleWinners: true }), 0, '5p'), {
      1: { type: 'win' },
      3: { type: 'win' },
    });
    expect(s.players.map((p) => p.score)).toEqual([-256, 128, 0, 128]);
  });

  it('the dealer’s heavenly hand cannot be declared by a non-winning hand', () => {
    expect(() => applyAction(rigged(CLAIMS), { type: 'selfDrawWin', seat: 0 })).toThrow(/not a winning hand/);
  });
});
