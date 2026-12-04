import type { Settings } from './settings';
import type { TileId, TileKind } from './tiles';
import type { HandScore } from './scoring';

/** Seats are fixed 0-3 for the whole game; play goes 0 -> 1 -> 2 -> 3. */
export type Seat = number;
/** 0 = East, 1 = South, 2 = West, 3 = North. */
export type Wind = number;

// ---------------------------------------------------------------------------
// Melds

export type MeldType = 'chow' | 'pung' | 'kong';

export interface Meld {
  type: MeldType;
  /** Sorted tile ids. */
  tiles: TileId[];
  /** Pung/kong kind, or the lowest kind of a chow. */
  kind: TileKind;
  /** True only for concealed kongs. */
  concealed: boolean;
  /** The discard that was claimed to make this meld, if any. */
  claimedTile?: TileId;
  claimedFrom?: Seat;
  /** Kong made by adding a fourth tile to an exposed pung. */
  promoted?: boolean;
}

// ---------------------------------------------------------------------------
// Per-hand player state

export interface DiscardRecord {
  tile: TileId;
  /** Set when another player claimed this discard (pung/kong/chow/win). */
  claimedBy?: Seat;
}

export interface HandPlayer {
  /** Concealed tiles (including a freshly drawn tile). */
  concealed: TileId[];
  melds: Meld[];
  /** Flowers and seasons set aside. */
  bonus: TileId[];
  discards: DiscardRecord[];
}

// ---------------------------------------------------------------------------
// Turn steps (the hand's state machine)

/**
 * How the active player obtained the tile that brought them to 14:
 * - deal:  dealer's opening hand
 * - wall:  normal draw from the front of the wall
 * - kong:  replacement tile after declaring a kong
 * - claim: claimed a discard for pung/chow (cannot self-draw win; must discard)
 */
export type DrawSource = 'deal' | 'wall' | 'kong' | 'claim';

export interface ClaimOptions {
  win: boolean;
  pung: boolean;
  kong: boolean;
  /** Possible chows, identified by their lowest kind. */
  chows: TileKind[];
}

export type ClaimDecision =
  | { type: 'pass' }
  | { type: 'win' }
  | { type: 'pung' }
  | { type: 'kong' }
  | { type: 'chow'; low: TileKind };

/** Active player must discard (or declare a kong / self-drawn win). */
export interface DiscardStep {
  type: 'discard';
  seat: Seat;
  /** Tile just drawn (or the dealer's 14th tile); null after a claim. */
  drawn: TileId | null;
  source: DrawSource;
  /** The drawn tile came from replacing a flower/season. */
  afterBonus: boolean;
  /** Kongs declared consecutively in this turn (for kong-replacement wins). */
  kongsThisTurn: number;
}

/** Other players may claim the last discard. */
export interface ClaimStep {
  type: 'claims';
  /** The discarder. */
  seat: Seat;
  tile: TileId;
  options: (ClaimOptions | null)[];
  responses: (ClaimDecision | null)[];
}

/** A player added to a pung; others may rob the kong (win only). */
export interface RobKongStep {
  type: 'robKong';
  /** The player declaring the kong. */
  seat: Seat;
  tile: TileId;
  meldIndex: number;
  kongsThisTurn: number;
  options: (ClaimOptions | null)[];
  responses: (ClaimDecision | null)[];
}

export interface EndedStep {
  type: 'ended';
}

export type TurnStep = DiscardStep | ClaimStep | RobKongStep | EndedStep;

// ---------------------------------------------------------------------------
// Wins and results

/** Everything about the circumstances of a win that scoring needs. */
export interface WinContext {
  seat: Seat;
  seatWind: Wind;
  prevailingWind: Wind;
  isDealer: boolean;
  selfDrawn: boolean;
  /** Discarder (or kong declarer when robbing), null when self-drawn. */
  discarder: Seat | null;
  winningTile: TileId;
  /** Self-drawn on a kong replacement tile (槓上開花). */
  kongReplacement: boolean;
  /** Won on replacement after two or more consecutive kongs (槓上槓). */
  doubleKongReplacement: boolean;
  /** The winning tile was drawn as a flower/season replacement (花上自摸). */
  bonusReplacement: boolean;
  /** Robbing the kong (搶槓). */
  robbingKong: boolean;
  /** Self-drawn with the last tile of the wall (海底撈月). */
  lastTileDraw: boolean;
  /** Won on the final discard of the hand (河底撈魚). */
  lastTileDiscard: boolean;
  /** Dealer wins with the dealt hand (天糊). */
  heavenly: boolean;
  /** Non-dealer wins on the dealer's first discard (地糊). */
  earthly: boolean;
}

export interface WinRecord {
  seat: Seat;
  context: WinContext;
  /** Final concealed tiles including the winning tile. */
  concealed: TileId[];
  melds: Meld[];
  bonus: TileId[];
  /** Faan breakdown of the best-scoring decomposition. */
  score: HandScore;
  /** Point changes by seat for this win alone. */
  payment: number[];
}

export type HandResult =
  | { type: 'win'; wins: WinRecord[]; deltas: number[] }
  | { type: 'draw'; deltas: number[] };

// ---------------------------------------------------------------------------
// Event log (for UI animation, review and debugging)

export type HandEvent =
  | { type: 'deal' }
  | { type: 'bonus'; seat: Seat; tile: TileId }
  | { type: 'draw'; seat: Seat; tile: TileId; from: 'front' | 'back' }
  | { type: 'discard'; seat: Seat; tile: TileId }
  | { type: 'claim'; seat: Seat; claim: 'pung' | 'kong' | 'chow'; tile: TileId; from: Seat }
  | { type: 'kong'; seat: Seat; kind: TileKind; kongType: 'concealed' | 'promoted' }
  | { type: 'win'; seat: Seat; selfDrawn: boolean; tile: TileId; from: Seat | null }
  | { type: 'exhausted' };

// ---------------------------------------------------------------------------
// Hand and game state

export interface HandState {
  /** Seed used to shuffle this hand's wall. */
  seed: number;
  dealer: Seat;
  prevailingWind: Wind;
  /** Shuffled wall. Live tiles are wall[front .. back). */
  wall: TileId[];
  front: number;
  back: number;
  players: HandPlayer[];
  step: TurnStep;
  discardCount: number;
  /** Any claim or kong has happened (breaks heavenly/earthly hands). */
  interrupted: boolean;
  events: HandEvent[];
  result: HandResult | null;
}

export interface PlayerInfo {
  name: string;
  score: number;
}

export interface HandSummary {
  handNumber: number;
  dealer: Seat;
  prevailingWind: Wind;
  seed: number;
  result: HandResult;
}

export type GamePhase = 'betweenHands' | 'playing' | 'gameOver';

export interface GameState {
  version: 1;
  settings: Settings;
  seed: number;
  players: PlayerInfo[];
  phase: GamePhase;
  prevailingWind: Wind;
  dealer: Seat;
  /** Consecutive hands the current dealer has kept the deal. */
  dealerStreak: number;
  /** Times the deal has passed within the current prevailing wind (0-3). */
  dealerPasses: number;
  /** Hands started so far. */
  handNumber: number;
  hand: HandState | null;
  history: HandSummary[];
}

// ---------------------------------------------------------------------------
// Actions

export type Action =
  /** Deal the next hand. `seed`/`wall` override the shuffle (replays, puzzles, tests). */
  | { type: 'startHand'; seed?: number; wall?: TileId[] }
  | { type: 'discard'; seat: Seat; tile: TileId }
  /** Concealed kong, or add a tile to an exposed pung. */
  | { type: 'kong'; seat: Seat; kind: TileKind }
  /** Declare a self-drawn win. */
  | { type: 'selfDrawWin'; seat: Seat }
  /** Respond to a discard or a promoted kong. */
  | { type: 'claim'; seat: Seat; decision: ClaimDecision };
