/**
 * Turns the hand's event log into visual cues. This is the only place that
 * looks at game events for effects: everything downstream just draws. It is
 * pure, so the mapping can be tested without a browser.
 */

import type { HandEvent, HandResult, Seat, TileId, TileKind } from '../../engine';

export type FxCue =
  | { kind: 'draw'; seat: Seat; tile: TileId }
  | { kind: 'discard'; seat: Seat; tile: TileId }
  | {
      kind: 'meld';
      seat: Seat;
      meld: 'pung' | 'chow' | 'kong';
      /** The claimed tile, or the kind of a kong made from your own tiles. */
      tile: TileId | null;
      tileKind: TileKind | null;
      from: Seat | null;
      concealed: boolean;
    }
  | { kind: 'flower'; seat: Seat; tile: TileId }
  | { kind: 'win'; seat: Seat; tile: TileId; selfDrawn: boolean; from: Seat | null };

/**
 * Cues for the events from `start` onwards in `log`. Flowers set aside while
 * the hand is dealt aren't news; only those drawn during play are.
 */
export function cuesFor(log: readonly HandEvent[], start: number): FxCue[] {
  const firstDiscard = log.findIndex((e) => e.type === 'discard');
  const cues: FxCue[] = [];
  for (let i = start; i < log.length; i++) {
    const e = log[i];
    switch (e.type) {
      case 'draw':
        cues.push({ kind: 'draw', seat: e.seat, tile: e.tile });
        break;
      case 'discard':
        cues.push({ kind: 'discard', seat: e.seat, tile: e.tile });
        break;
      case 'claim':
        cues.push({ kind: 'meld', seat: e.seat, meld: e.claim, tile: e.tile, tileKind: null, from: e.from, concealed: false });
        break;
      case 'kong':
        cues.push({ kind: 'meld', seat: e.seat, meld: 'kong', tile: null, tileKind: e.kind, from: null, concealed: e.kongType === 'concealed' });
        break;
      case 'bonus':
        if (firstDiscard >= 0 && i > firstDiscard) cues.push({ kind: 'flower', seat: e.seat, tile: e.tile });
        break;
      case 'win':
        cues.push({ kind: 'win', seat: e.seat, tile: e.tile, selfDrawn: e.selfDrawn, from: e.from });
        break;
    }
  }
  return cues;
}

/** The big moment that ends a hand, from the point of view of `viewer`. */
export type Finale =
  | {
      kind: 'win';
      winners: Seat[];
      tile: TileId;
      selfDrawn: boolean;
      from: Seat | null;
      youWon: boolean;
      dealtIn: boolean;
      /** A limit hand: the rare event, with a choir. */
      limit: boolean;
      deltas: number[];
    }
  | { kind: 'exhausted' };

export function finaleFor(result: HandResult, log: readonly HandEvent[], viewer: Seat): Finale {
  if (result.type === 'draw') return { kind: 'exhausted' };
  const winners = result.wins.map((w) => w.seat);
  const first = log.find((e): e is Extract<HandEvent, { type: 'win' }> => e.type === 'win');
  const selfDrawn = first?.selfDrawn ?? false;
  const from = first?.from ?? null;
  return {
    kind: 'win',
    winners,
    tile: first?.tile ?? -1,
    selfDrawn,
    from,
    youWon: winners.includes(viewer),
    dealtIn: !selfDrawn && from === viewer,
    limit: result.wins.some((w) => !!w.score?.limit),
    deltas: result.deltas,
  };
}

/** Extra time in Ridiculous Mode for the points to flow between seats, ms. */
export const RIDICULOUS_SCORES = 1100;

/** How long a finale plays, in ms, before the result appears. */
export function finaleDuration(f: Finale, opts: { short: boolean; ridiculous: boolean }): number {
  // Ridiculous Mode's creatures need longer: a dragon has to get round the table.
  const ms = opts.ridiculous
    ? f.kind === 'exhausted'
      ? 2200
      : f.dealtIn
        ? 3100
        : 2900
    : f.kind === 'exhausted'
      ? 1500
      : f.dealtIn
        ? 2000
        : 1800;
  // The score streams keep their pace: they show who pays whom.
  const scores = opts.ridiculous && f.kind === 'win' ? RIDICULOUS_SCORES : 0;
  return Math.round(opts.short ? ms * 0.55 : ms) + scores;
}
