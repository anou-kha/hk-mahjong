import { expect } from 'vitest';
import {
  applyAction,
  buildWall,
  createGame,
  kindOf,
  parseKinds,
  pendingSeats,
  TOTAL_TILES,
  type ClaimDecision,
  type GameState,
  type Seat,
  type Settings,
  type TileId,
  type WallSpec,
} from '..';

export const k = (notation: string) => parseKinds(notation)[0];

/** Start a game whose first hand is dealt from a rigged wall. */
export function rigged(spec: WallSpec, settings: Partial<Settings> = {}): GameState {
  const game = createGame({ seed: 1, settings });
  return applyAction(game, { type: 'startHand', wall: buildWall(spec) });
}

export function discardKind(s: GameState, seat: Seat, notation: string): GameState {
  const kind = k(notation);
  const tile = s.hand!.players[seat].concealed.find((t) => kindOf(t) === kind);
  if (tile === undefined) throw new Error(`Seat ${seat} holds no ${notation}`);
  return applyAction(s, { type: 'discard', seat, tile });
}

/**
 * Answer an open claim window: listed seats make the given decision, every other
 * seat that has options passes.
 */
export function respond(s: GameState, decisions: Partial<Record<Seat, ClaimDecision>> = {}): GameState {
  const step = s.hand!.step;
  if (step.type !== 'claims' && step.type !== 'robKong') throw new Error(`No claim window (step ${step.type})`);
  for (const seat of pendingSeats(s)) {
    s = applyAction(s, { type: 'claim', seat, decision: decisions[seat] ?? { type: 'pass' } });
  }
  return s;
}

/** If a claim window is open, everyone passes. */
export function passIfClaims(s: GameState): GameState {
  const t = s.hand?.step.type;
  return t === 'claims' || t === 'robKong' ? respond(s) : s;
}

export function concealedKinds(s: GameState, seat: Seat): number[] {
  return s.hand!.players[seat].concealed.map(kindOf).sort((a, b) => a - b);
}

/** Every one of the 144 tiles is in exactly one place, and hand sizes are right. */
export function checkInvariants(s: GameState): void {
  const h = s.hand;
  if (!h || h.step.type === 'ended') return;
  const all: TileId[] = h.wall.slice(h.front, h.back);
  for (const p of h.players) {
    all.push(...p.concealed, ...p.bonus, ...p.melds.flatMap((m) => m.tiles));
    all.push(...p.discards.filter((d) => d.claimedBy === undefined).map((d) => d.tile));
  }
  if (h.step.type === 'robKong') all.push(h.step.tile);
  expect(all.sort((a, b) => a - b)).toEqual(Array.from({ length: TOTAL_TILES }, (_, i) => i));

  h.players.forEach((p, seat) => {
    const active = h.step.type === 'discard' && h.step.seat === seat;
    const promoting = h.step.type === 'robKong' && h.step.seat === seat;
    const size = p.concealed.length + 3 * p.melds.length + (promoting ? 1 : 0);
    expect(size, `seat ${seat} hand size`).toBe(active || promoting ? 14 : 13);
    expect(p.concealed.every((t) => kindOf(t) < 34)).toBe(true);
  });
}
