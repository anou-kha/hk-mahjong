/**
 * What one seat is allowed to see. Bots and (later) network clients get a
 * PlayerView, never the full GameState, so they can't peek at the wall or at
 * other hands. Concealed kongs are shown (HK tables lay them with the kind
 * visible); concealed hands are revealed only once the hand has ended.
 */

import { legalActions, pendingSeats, seatWindOf, tilesLeft } from './game';
import type { Settings } from './settings';
import type { TileId } from './tiles';
import type {
  Action,
  ClaimOptions,
  DiscardRecord,
  DrawSource,
  GamePhase,
  GameState,
  HandEvent,
  HandResult,
  Meld,
  Seat,
  Wind,
} from './types';

export interface OpponentView {
  seat: Seat;
  name: string;
  score: number;
  seatWind: Wind;
  concealedCount: number;
  /** Only filled in after the hand ends. */
  concealed: TileId[] | null;
  melds: Meld[];
  bonus: TileId[];
  discards: DiscardRecord[];
}

export type StepView =
  | {
      type: 'discard';
      seat: Seat;
      /** Only visible to the active seat. */
      drawn: TileId | null;
      source: DrawSource;
    }
  | {
      type: 'claims' | 'robKong';
      seat: Seat;
      tile: TileId;
      /** This seat's options (null if it has none or already responded). */
      myOptions: ClaimOptions | null;
    }
  | { type: 'ended' };

export interface PlayerView {
  seat: Seat;
  settings: Settings;
  phase: GamePhase;
  prevailingWind: Wind;
  dealer: Seat;
  handNumber: number;
  wallRemaining: number;
  /** All four seats in seat order; `players[seat]` is this player, with concealed filled in. */
  players: OpponentView[];
  step: StepView | null;
  /** Seats the game is waiting on. */
  waitingFor: Seat[];
  result: HandResult | null;
  /** Everything this seat may do right now. */
  legal: Action[];
  /** This hand's event log; other players' drawn tiles are hidden (tile = -1) until the hand ends. */
  log: HandEvent[];
}

export function getPlayerView(state: GameState, seat: Seat): PlayerView {
  const hand = state.hand;
  const ended = !hand || hand.step.type === 'ended';
  const players: OpponentView[] = [0, 1, 2, 3].map((st) => {
    const p = hand?.players[st];
    return {
      seat: st,
      name: state.players[st].name,
      score: state.players[st].score,
      seatWind: hand ? seatWindOf(hand, st) : (st - state.dealer + 4) % 4,
      concealedCount: p?.concealed.length ?? 0,
      concealed: p && (st === seat || ended) ? [...p.concealed] : null,
      melds: p ? structuredClone(p.melds) : [],
      bonus: p ? [...p.bonus] : [],
      discards: p ? structuredClone(p.discards) : [],
    };
  });

  let step: StepView | null = null;
  if (hand) {
    const s = hand.step;
    if (s.type === 'discard') {
      step = { type: 'discard', seat: s.seat, drawn: s.seat === seat ? s.drawn : null, source: s.source };
    } else if (s.type === 'claims' || s.type === 'robKong') {
      step = {
        type: s.type,
        seat: s.seat,
        tile: s.tile,
        myOptions: s.responses[seat] ? null : structuredClone(s.options[seat]),
      };
    } else {
      step = { type: 'ended' };
    }
  }

  return {
    seat,
    settings: state.settings,
    phase: state.phase,
    prevailingWind: hand?.prevailingWind ?? state.prevailingWind,
    dealer: hand?.dealer ?? state.dealer,
    handNumber: state.handNumber,
    wallRemaining: hand ? tilesLeft(hand, state.settings) : 0,
    players,
    step,
    waitingFor: pendingSeats(state),
    result: hand?.result ? structuredClone(hand.result) : null,
    legal: legalActions(state, seat),
    log: hand
      ? hand.events.map((e) => (e.type === 'draw' && e.seat !== seat && !ended ? { ...e, tile: -1 } : { ...e }))
      : [],
  };
}
