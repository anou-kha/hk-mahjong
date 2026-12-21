/**
 * Long-term practice statistics, kept in localStorage. Recording happens in
 * the session (one record per finished hand and per finished game); the
 * aggregation below is pure so it can be tested and charted.
 */

import type { Difficulty, GameState, HandReview, Seat } from '../engine';

export type HandOutcome = 'selfDrawn' | 'wonOnDiscard' | 'dealtIn' | 'otherWin' | 'draw';

export interface HandRecord {
  /** Epoch ms when the hand ended. */
  t: number;
  /** Game seed (identifies the game). */
  game: number;
  difficulty: Difficulty;
  outcome: HandOutcome;
  /** Faan of your win, if you won. */
  faan: number | null;
  points: number;
  discards: number;
  /** Claim decisions reviewed (absent in records made before claims were reviewed). */
  claims?: number;
  mistakes: number;
  inaccuracies: number;
}

export interface GameRecord {
  t: number;
  game: number;
  difficulty: Difficulty;
  score: number;
  /** 1-4, ties share the better rank. */
  rank: number;
  hands: number;
}

export interface StatsStore {
  version: 1;
  hands: HandRecord[];
  games: GameRecord[];
}

const KEY = 'hk-mahjong:stats';

export const emptyStats = (): StatsStore => ({ version: 1, hands: [], games: [] });

export function loadStats(): StatsStore {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as StatsStore) : null;
    return s && s.version === 1 && Array.isArray(s.hands) && Array.isArray(s.games) ? s : emptyStats();
  } catch {
    return emptyStats();
  }
}

function save(s: StatsStore): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

export function clearStats(): void {
  save(emptyStats());
}

// ---------------------------------------------------------------------------
// Building records

export function handRecord(state: GameState, seat: Seat, difficulty: Difficulty, review: HandReview | null, now = Date.now()): HandRecord {
  const result = state.hand!.result!;
  let outcome: HandOutcome = 'draw';
  let faan: number | null = null;
  if (result.type === 'win') {
    const mine = result.wins.find((w) => w.seat === seat);
    if (mine) {
      outcome = mine.context.selfDrawn ? 'selfDrawn' : 'wonOnDiscard';
      faan = mine.score.faan;
    } else if (result.wins.some((w) => w.context.discarder === seat)) {
      outcome = 'dealtIn';
    } else {
      outcome = 'otherWin';
    }
  }
  return {
    t: now,
    game: state.seed,
    difficulty,
    outcome,
    faan,
    points: result.deltas[seat],
    discards: review?.discards ?? 0,
    claims: review?.claims ?? 0,
    mistakes: review?.mistakes ?? 0,
    inaccuracies: review?.inaccuracies ?? 0,
  };
}

export function gameRecord(state: GameState, seat: Seat, difficulty: Difficulty, now = Date.now()): GameRecord {
  const score = state.players[seat].score;
  return {
    t: now,
    game: state.seed,
    difficulty,
    score,
    rank: 1 + state.players.filter((p) => p.score > score).length,
    hands: state.history.length,
  };
}

export function recordHand(rec: HandRecord): void {
  const s = loadStats();
  s.hands.push(rec);
  save(s);
}

export function recordGame(rec: GameRecord): void {
  const s = loadStats();
  s.games = s.games.filter((g) => g.game !== rec.game);
  s.games.push(rec);
  save(s);
}

/** Remove the most recent hand recorded for a game (an undo took that hand's ending back). */
export function unrecordLastHand(game: number): void {
  const s = loadStats();
  for (let i = s.hands.length - 1; i >= 0; i--) {
    if (s.hands[i].game === game) {
      s.hands.splice(i, 1);
      save(s);
      return;
    }
  }
}

/** Remove a game's record (an undo took its ending back). */
export function unrecordGame(game: number): void {
  const s = loadStats();
  s.games = s.games.filter((g) => g.game !== game);
  save(s);
}

// ---------------------------------------------------------------------------
// Aggregation

export interface Summary {
  games: number;
  hands: number;
  wins: number;
  winRate: number;
  dealInRate: number;
  selfDrawPct: number;
  avgFaan: number;
  pointsPerHand: number;
  /** Share of your decisions (discards and claims) not flagged as mistakes. */
  accuracy: number;
  mistakesPer10: number;
}

export function summarise(hands: readonly HandRecord[], games: readonly GameRecord[]): Summary {
  const wins = hands.filter((h) => h.outcome === 'selfDrawn' || h.outcome === 'wonOnDiscard');
  const decisions = hands.reduce((n, h) => n + h.discards + (h.claims ?? 0), 0);
  const mistakes = hands.reduce((n, h) => n + h.mistakes, 0);
  const ratio = (a: number, b: number) => (b ? a / b : 0);
  return {
    games: games.length,
    hands: hands.length,
    wins: wins.length,
    winRate: ratio(wins.length, hands.length),
    dealInRate: ratio(hands.filter((h) => h.outcome === 'dealtIn').length, hands.length),
    selfDrawPct: ratio(wins.filter((h) => h.outcome === 'selfDrawn').length, wins.length),
    avgFaan: ratio(wins.reduce((n, h) => n + (h.faan ?? 0), 0), wins.length),
    pointsPerHand: ratio(hands.reduce((n, h) => n + h.points, 0), hands.length),
    accuracy: decisions ? 1 - mistakes / decisions : 1,
    mistakesPer10: ratio(mistakes * 10, decisions),
  };
}

export interface GamePoint {
  game: number;
  /** 1-based order of play. */
  index: number;
  t: number;
  difficulty: Difficulty;
  hands: number;
  winRate: number;
  dealInRate: number;
  points: number;
  mistakesPer10: number;
  finished: boolean;
  rank: number | null;
}

/** One point per game (in play order), from the hand records. */
export function perGame(store: StatsStore): GamePoint[] {
  const order: number[] = [];
  const byGame = new Map<number, HandRecord[]>();
  for (const h of store.hands) {
    if (!byGame.has(h.game)) {
      byGame.set(h.game, []);
      order.push(h.game);
    }
    byGame.get(h.game)!.push(h);
  }
  return order.map((game, i) => {
    const hs = byGame.get(game)!;
    const s = summarise(hs, []);
    const g = store.games.find((x) => x.game === game);
    return {
      game,
      index: i + 1,
      t: hs[0].t,
      difficulty: hs[0].difficulty,
      hands: hs.length,
      winRate: s.winRate,
      dealInRate: s.dealInRate,
      points: hs.reduce((n, h) => n + h.points, 0),
      mistakesPer10: s.mistakesPer10,
      finished: !!g,
      rank: g?.rank ?? null,
    };
  });
}
