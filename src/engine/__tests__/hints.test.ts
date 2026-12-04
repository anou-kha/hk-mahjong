import { describe, expect, it } from 'vitest';
import {
  applyAction,
  claimAdvice,
  createBot,
  createGame,
  createRng,
  dangerLevel,
  deriveSeed,
  discardHint,
  getPlayerView,
  judgeClaim,
  judgeDiscard,
  kindName,
  kindOf,
  pendingSeats,
  reviewHand,
  tilesFrom,
  type Action,
  type GameState,
  type PlayerView,
} from '..';
import { k, rigged } from './helpers';

const OTHERS = ['456p 789p 123s 456s F', '789s 99s 55p 66p 77p 8m 3m', '222m 333p 111p FF 7m 8m'] as const;
const tileOf = (s: GameState, seat: number, n: string) => s.hand!.players[seat].concealed.find((t) => kindOf(t) === k(n))!;

describe('discard hints', () => {
  it('recommends the tile that makes the hand ready, and explains the wait', () => {
    const s = rigged({ hands: ['123m 456p 789s 23s EE N', ...OTHERS] });
    const hint = discardHint(getPlayerView(s, 0));
    expect(hint.best.kind).toBe(k('N'));
    expect(hint.best.shanten).toBe(0);
    // 1s and 4s: four of each, none visible to this player.
    expect(hint.best.accepting).toBe(8);
  });

  it('describes a ready hand in words', () => {
    const s = rigged({ hands: ['123m 456p 789s 23s EE N', ...OTHERS] });
    const hint = discardHint(getPlayerView(s, 0));
    expect(hint.headline).toBe('Discard North Wind to be ready.');
    expect(hint.details.join(' ')).toMatch(/waiting on 1 Bamboo, 4 Bamboo/);
    expect(hint.details.join(' ')).toMatch(/win on anyone's discard/);
    expect(hint.fold).toBe(false);
    expect(hint.options[0]).toEqual(hint.best);
    expect(hint.options.length).toBeGreaterThan(1);
  });

  it('explains when it prefers a more valuable hand over a faster one', () => {
    // Bamboo + honours with a double-East pung: keeping the one-suit plan
    // beats the discard with the most useful tiles.
    const s = rigged({ hands: ['3m 8m 1s 33s 56s 9s EEE C PP', ...OTHERS] });
    const hint = discardHint(getPlayerView(s, 0));
    expect([k('3m'), k('8m')]).toContain(hint.best.kind);
    const most = Math.max(...hint.options.filter((o) => o.shanten === hint.best.shanten).map((o) => o.accepting));
    expect(most).toBeGreaterThan(hint.best.accepting);
    // It names the faster option and the plan the recommendation protects.
    expect(hint.details.join(' ')).toMatch(/would leave more useful tiles \(\d+ instead of \d+\), but it keeps your Bamboo one-suit hand alive\./);
  });

  it('buckets danger', () => {
    expect([0, 0.1, 0.4, 2].map(dangerLevel)).toEqual(['safe', 'low', 'medium', 'high']);
  });
});

describe('judging discards', () => {
  const s = rigged({ hands: ['123m 456p 789s 23s EE N', ...OTHERS] });
  const view = getPlayerView(s, 0);

  it('marks the recommended discard as best', () => {
    expect(judgeDiscard(view, tileOf(s, 0, 'N')).grade).toBe('best');
  });

  it('flags a discard that goes backwards as a mistake, with the reason', () => {
    const v = judgeDiscard(view, tileOf(s, 0, '2s'));
    expect(v.grade).toBe('mistake');
    expect(v.reason).toBe('Goes backwards: it leaves you 1 tile from ready, while North Wind kept you ready.');
  });

  it('gives every non-best discard a grade, and a reason whenever it is flagged', () => {
    const h = rigged({ hands: ['123m 456p 13s 45s EE N 9p', ...OTHERS] });
    const hv = getPlayerView(h, 0);
    const grades = new Set<string>();
    for (const t of new Set(h.hand!.players[0].concealed)) {
      const v = judgeDiscard(hv, t);
      grades.add(v.grade);
      if (v.grade === 'mistake' || v.grade === 'inaccuracy') expect(v.reason.length).toBeGreaterThan(10);
    }
    expect(grades.has('best')).toBe(true);
    expect(grades.has('mistake')).toBe(true);
  });

  it('flags a dangerous discard when folding was right', () => {
    const fold = foldView();
    const hint = discardHint(fold);
    expect(hint.fold).toBe(true);
    expect(hint.headline).toBe('Play safe: discard 9 Characters.');
    const right = fold.players[1].name;
    expect(hint.details.join(' ')).toContain(`${right} (3 exposed melds, two dragon pungs) may be close to winning`);
    expect(hint.details.join(' ')).toMatch(/they discarded it themselves/);
    const white = fold.players[0].concealed!.find((t) => kindOf(t) === k('P'))!;
    const v = judgeDiscard(fold, white);
    expect(v.grade).toBe('mistake');
    expect(v.reason.startsWith(`Too dangerous: ${fold.players[1].name}`)).toBe(true);
  });
});

/** Seat 0 holds a poor hand; Right shows two dragon pungs and a chow late in the hand. */
function foldView(): PlayerView {
  const s = rigged({ hands: ['1m 9m 4m 2p 7p 9p 1s 5s 9s ESWN P', ...OTHERS] });
  const view = getPlayerView(s, 0);
  const right = view.players[1];
  right.melds = [
    { type: 'pung', kind: k('C'), tiles: [124, 125, 126], concealed: false, claimedFrom: 2 },
    { type: 'pung', kind: k('F'), tiles: [128, 129, 130], concealed: false, claimedFrom: 2 },
    { type: 'chow', kind: k('3s'), tiles: [80, 84, 88], concealed: false, claimedFrom: 0 },
  ];
  right.concealedCount = 4;
  right.discards = tilesFrom('9m 2m 3m 6p 8p 1p 7s 8s 2s 3m 6m 5m').map((tile) => ({ tile }));
  return view;
}

describe('hand review', () => {
  const CLAIMS = {
    hands: ['9m 19p 19s ESWNCFP 5p 4s', '123m 456m 789m 46p SS', '55p 111s 222s 345s 7s 9s', '123p 789p 111m 888m 5p'] as [
      string,
      string,
      string,
      string,
    ],
  };

  it('replays the hand, judges the reviewed discards and marks the deal-in', () => {
    let s = rigged(CLAIMS);
    const actions: Action[] = [{ type: 'discard', seat: 0, tile: tileOf(s, 0, '5p') }];
    s = applyAction(s, actions[0]);
    for (const seat of pendingSeats(s)) {
      const a: Action = { type: 'claim', seat, decision: seat === 1 ? { type: 'win' } : { type: 'pass' } };
      actions.push(a);
      s = applyAction(s, a);
    }
    const review = reviewHand(s, actions, 0);
    expect(review.moves).toHaveLength(actions.length + 1);
    expect(review.moves[0].events[0]).toEqual({ type: 'deal' });
    expect(review.discards).toBe(1);
    expect(review.moves[1].verdict).toBeDefined();
    expect(review.moves[1].dealtIn).toBe(true);
    expect(review.moves.at(-1)!.after.hand!.result).toEqual(s.hand!.result);
  });

  it('reproduces a whole bot-played hand exactly', () => {
    const bots = [0, 1, 2, 3].map(() => createBot('medium'));
    let s = applyAction(createGame({ seed: 31 }), { type: 'startHand' });
    const actions: Action[] = [];
    for (let n = 0; s.phase === 'playing'; n++) {
      const seat = pendingSeats(s)[0];
      const a = bots[seat].chooseAction(getPlayerView(s, seat), { rng: createRng(deriveSeed(31, n)) });
      actions.push(a);
      s = applyAction(s, a);
    }
    const review = reviewHand(s, actions, 0);
    const last = review.moves.at(-1)!.after;
    expect(last.hand!.result).toEqual(s.hand!.result);
    expect(last.hand!.players).toEqual(s.hand!.players);
    expect(review.discards).toBe(actions.filter((a) => a.type === 'discard' && a.seat === 0).length);
    // A Medium bot's own discards should rarely be mistakes by the Hard policy.
    expect(review.mistakes).toBeLessThanOrEqual(Math.ceil(review.discards / 3));
  });

  it('reviews a hand that ended in a drawn game', () => {
    let s = rigged(CLAIMS, { reservedTiles: 91 });
    const actions: Action[] = [{ type: 'discard', seat: 0, tile: tileOf(s, 0, '4s') }];
    s = applyAction(s, actions[0]);
    expect(s.hand!.result?.type).toBe('draw');
    expect(reviewHand(s, actions, 0).moves.at(-1)!.after.hand!.result?.type).toBe('draw');
  });
});

describe('claim advice and verdicts', () => {
  const CLAIMS: [string, string, string, string] = [
    '9m 19p 19s ESWNCFP 5p 4s',
    '123m 456m 789m 46p SS',
    '55p 111s 222s 345s 7s 9s',
    '123p 789p 111m 888m 5p',
  ];

  it('recommends taking a win and flags passing on it as a mistake', () => {
    const s = applyAction(rigged({ hands: CLAIMS }), { type: 'discard', seat: 0, tile: tileOf(rigged({ hands: CLAIMS }), 0, '5p') });
    const view = getPlayerView(s, 1);
    const advice = claimAdvice(view);
    expect(advice.recommended).toEqual({ type: 'win' });
    expect(advice.headline).toBe('Win!');
    const v = judgeClaim(view, { type: 'pass' });
    expect(v.grade).toBe('mistake');
    expect(v.reason).toMatch(/^You passed on a winning tile worth about \d+ faan\.$/);
    expect(judgeClaim(view, { type: 'win' }).grade).toBe('best');
  });

  it('recommends a scoring dragon pung, and flags missing it', () => {
    const hands: [string, string, string, string] = [
      '9m 19p 19s ESWNCFP 5p 4s',
      'CC 123m 456m 789p 2s 5s',
      '55p 111s 222s 345s 7s 9s',
      '123p 789p 111m 888m 6p',
    ];
    const r = rigged({ hands });
    const s = applyAction(r, { type: 'discard', seat: 0, tile: tileOf(r, 0, 'C') });
    const view = getPlayerView(s, 1);
    const advice = claimAdvice(view);
    expect(advice.recommended).toEqual({ type: 'pung' });
    expect(advice.details.join(' ')).toMatch(/A pung of Red Dragon scores faan for you/);
    expect(advice.details.join(' ')).toMatch(/Then discard/);
    const v = judgeClaim(view, { type: 'pass' });
    expect(v.grade).toBe('inaccuracy');
    expect(v.reason).toMatch(/^Missed a scoring pung/);
    expect(v.advice.options.map((o) => o.label)).toEqual(['Pass', 'Pung']);
  });

  it('flags discarding when a self-drawn win was available', () => {
    const s = rigged({ hands: ['123m 456m 789m 123p EE', ...OTHERS] });
    const view = getPlayerView(s, 0);
    const v = judgeDiscard(view, tileOf(s, 0, 'E'));
    expect(v.grade).toBe('mistake');
    expect(v.reason).toMatch(/self-drawn win/);
  });

  it('the review grades claim decisions and counts them', () => {
    const r = rigged({ hands: CLAIMS });
    let s = applyAction(r, { type: 'discard', seat: 0, tile: tileOf(r, 0, '5p') });
    const actions: Action[] = [{ type: 'discard', seat: 0, tile: tileOf(r, 0, '5p') }];
    // Seat 1 passes on its winning tile; seat 3 then wins.
    for (const seat of pendingSeats(s)) {
      const a: Action = { type: 'claim', seat, decision: seat === 3 ? { type: 'win' } : { type: 'pass' } };
      actions.push(a);
      s = applyAction(s, a);
    }
    const review = reviewHand(s, actions, 1);
    expect(review.claims).toBe(1);
    expect(review.mistakes).toBe(1);
    const move = review.moves.find((m) => m.verdict?.kind === 'claim')!;
    expect(move.verdict!.grade).toBe('mistake');
  });
});

describe('hints agree with what actually happens', () => {
  const CLAIMS: [string, string, string, string] = [
    '9m 19p 19s ESWNCFP 5p 4s',
    '123m 456m 789m 46p SS',
    '55p 111s 222s 345s 7s 9s',
    '123p 789p 111m 888m 5p',
  ];
  /** Faan the engine actually awards seat `seat` after it claims the win and everyone else passes. */
  const actualWinFaan = (s: GameState, seat: number) => {
    for (const st of pendingSeats(s)) s = applyAction(s, { type: 'claim', seat: st, decision: { type: st === seat ? 'win' : 'pass' } });
    const r = s.hand!.result!;
    return r.type === 'win' ? r.wins.find((w) => w.seat === seat)!.score.faan : -1;
  };

  it('win estimate includes an earthly hand (limit)', () => {
    const r = rigged({ hands: CLAIMS });
    const s = applyAction(r, { type: 'discard', seat: 0, tile: tileOf(r, 0, '5p') });
    const advice = claimAdvice(getPlayerView(s, 1));
    expect(advice.options[0].faan).toBe(10);
    expect(advice.options[0].faan).toBe(actualWinFaan(s, 1));
  });

  it('win estimate includes the final discard', () => {
    // Only two tiles left after the deal: seat 1 draws E, seat 2 draws the last tile.
    let s = rigged({ hands: CLAIMS, draws: 'E 8s' }, { reservedTiles: 144 - 53 - 2 });
    s = applyAction(s, { type: 'discard', seat: 0, tile: tileOf(s, 0, '4s') });
    s = applyAction(s, { type: 'discard', seat: 1, tile: s.hand!.players[1].concealed.find((t) => kindOf(t) === k('E'))! });
    s = applyAction(s, { type: 'discard', seat: 2, tile: tileOf(s, 2, '5p') });
    const advice = claimAdvice(getPlayerView(s, 1));
    expect(advice.options[0].faan).toBe(actualWinFaan(s, 1));
    expect(advice.options[0].faan).toBe(4); // common 1 + concealed 1 + no flowers 1 + last tile 1
  });

  it('win estimate includes robbing the kong', () => {
    let s = rigged({
      hands: ['5p 19m 19s ESWNCFP 2s 3s', '555p 123m 456m 789m C', '46p 123s 456s 789s NN', '111p 999p 222m 888m S'],
      draws: '3m 4m 6s 7m',
      replacements: '8p',
    });
    s = applyAction(s, { type: 'discard', seat: 0, tile: tileOf(s, 0, '5p') });
    for (const st of pendingSeats(s)) s = applyAction(s, { type: 'claim', seat: st, decision: { type: st === 1 ? 'pung' : 'pass' } });
    for (const [seat, t] of [[1, 'C'], [2, '3m'], [3, '4m'], [0, '6s']] as const) s = applyAction(s, { type: 'discard', seat, tile: tileOf(s, seat, t) });
    s = applyAction(s, { type: 'kong', seat: 1, kind: k('5p') });
    const advice = claimAdvice(getPlayerView(s, 2));
    expect(advice.options[0].faan).toBe(actualWinFaan(s, 2));
  });

  it('the claim hint\'s "then discard" is what the discard hint says after the claim', () => {
    const hands: [string, string, string, string] = [
      '9m 19p 19s ESWNCFP 5p 4s',
      'CC 123m 456m 789p 2s 5s',
      '55p 111s 222s 345s 7s 9s',
      '123p 789p 111m 888m 6p',
    ];
    const r = rigged({ hands });
    let s = applyAction(r, { type: 'discard', seat: 0, tile: tileOf(r, 0, 'C') });
    const advice = claimAdvice(getPlayerView(s, 1));
    const pung = advice.options.find((o) => o.decision.type === 'pung')!;
    for (const st of pendingSeats(s)) s = applyAction(s, { type: 'claim', seat: st, decision: { type: st === 1 ? 'pung' : 'pass' } });
    const next = discardHint(getPlayerView(s, 1));
    expect(pung.thenDiscard).toBe(next.best.kind);
    expect(advice.details.join(' ')).toContain(`Then discard ${kindName(next.best.kind)}.`);
  });
});
