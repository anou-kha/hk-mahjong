/**
 * The game reducer. `applyAction(state, action)` is pure: it returns a new state
 * and never mutates its input. All randomness comes from the seeds stored in
 * state, so (initial state + action list) reproduces a game exactly.
 */

import { deriveSeed } from './rng';
import { resolveSettings, type Settings } from './settings';
import {
  countTiles,
  isBonus,
  isSuited,
  kindOf,
  kindName,
  NUM_PLAYABLE_KINDS,
  sortTiles,
  type TileId,
  type TileKind,
} from './tiles';
import type {
  Action,
  ClaimDecision,
  ClaimOptions,
  ClaimStep,
  DiscardStep,
  GameState,
  HandPlayer,
  HandResult,
  HandState,
  Meld,
  RobKongStep,
  Seat,
  WinContext,
  WinRecord,
} from './types';
import { dealSequence, isValidWall, shuffledWall } from './wall';
import { isWinningShape } from './win';
import { settleHand, settleWin } from './payouts';
import { meetsMinimum, scoreHand, type HandScore } from './scoring';

export class IllegalActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalActionError';
  }
}

export interface NewGameOptions {
  seed: number;
  settings?: Partial<Settings>;
  playerNames?: string[];
}

export function createGame(opts: NewGameOptions): GameState {
  const settings = resolveSettings(opts.settings);
  const names = opts.playerNames ?? ['You', 'Bot 1', 'Bot 2', 'Bot 3'];
  if (names.length !== 4) throw new Error('A game needs exactly 4 players');
  return {
    version: 1,
    settings,
    seed: opts.seed >>> 0,
    players: names.map((name) => ({ name, score: settings.startingPoints })),
    phase: 'betweenHands',
    prevailingWind: 0,
    dealer: 0,
    dealerStreak: 0,
    dealerPasses: 0,
    handNumber: 0,
    hand: null,
    history: [],
  };
}

export function applyAction(state: GameState, action: Action): GameState {
  // Copy everything a reducer step may mutate. `settings` and the entries of
  // `history` are never mutated, so they are shared (history is replaced, not
  // pushed to, in endHand).
  const s: GameState = {
    ...state,
    players: state.players.map((p) => ({ ...p })),
    hand: state.hand ? structuredClone(state.hand) : null,
  };
  switch (action.type) {
    case 'startHand':
      startHand(s, action.seed, action.wall);
      break;
    case 'discard':
      discard(s, action.seat, action.tile);
      break;
    case 'kong':
      declareKong(s, action.seat, action.kind);
      break;
    case 'selfDrawWin':
      selfDrawWin(s, action.seat);
      break;
    case 'claim':
      claim(s, action.seat, action.decision);
      break;
    default:
      throw new IllegalActionError(`Unknown action ${(action as { type: string }).type}`);
  }
  return s;
}

/** Apply a sequence of actions (replays). */
export function replay(initial: GameState, actions: readonly Action[]): GameState {
  return actions.reduce(applyAction, initial);
}

// ---------------------------------------------------------------------------
// Queries

export function seatWindOf(hand: Pick<HandState, 'dealer'>, seat: Seat): number {
  return (seat - hand.dealer + 4) % 4;
}

/** Live tiles that can still be drawn. */
export function tilesLeft(hand: HandState, settings: Settings): number {
  return Math.max(0, hand.back - hand.front - settings.reservedTiles);
}

/** Seats whose decision the game is currently waiting for. */
export function pendingSeats(state: GameState): Seat[] {
  const step = state.hand?.step;
  if (state.phase !== 'playing' || !step) return [];
  if (step.type === 'discard') return [step.seat];
  if (step.type === 'claims' || step.type === 'robKong') {
    return [0, 1, 2, 3].filter((st) => step.options[st] && !step.responses[st]);
  }
  return [];
}

/** Every legal action for a seat right now (startHand is not seat-specific). */
export function legalActions(state: GameState, seat: Seat): Action[] {
  const hand = state.hand;
  if (state.phase !== 'playing' || !hand) return [];
  const step = hand.step;
  const actions: Action[] = [];
  if (step.type === 'discard' && step.seat === seat) {
    const p = hand.players[seat];
    for (const tile of p.concealed) actions.push({ type: 'discard', seat, tile });
    for (const kind of kongKinds(state, seat)) actions.push({ type: 'kong', seat, kind });
    if (canSelfDrawWin(state, seat)) actions.push({ type: 'selfDrawWin', seat });
  } else if ((step.type === 'claims' || step.type === 'robKong') && !step.responses[seat]) {
    const o = step.options[seat];
    if (!o) return [];
    actions.push({ type: 'claim', seat, decision: { type: 'pass' } });
    if (o.win) actions.push({ type: 'claim', seat, decision: { type: 'win' } });
    if (o.kong) actions.push({ type: 'claim', seat, decision: { type: 'kong' } });
    if (o.pung) actions.push({ type: 'claim', seat, decision: { type: 'pung' } });
    for (const low of o.chows) actions.push({ type: 'claim', seat, decision: { type: 'chow', low } });
  }
  return actions;
}

/** Kinds the active player may declare a kong with (concealed or promoted). */
export function kongKinds(state: GameState, seat: Seat): TileKind[] {
  const hand = state.hand;
  if (!hand || hand.step.type !== 'discard' || hand.step.seat !== seat) return [];
  if (tilesLeft(hand, state.settings) <= 0) return [];
  const p = hand.players[seat];
  const counts = countTiles(p.concealed);
  const kinds: TileKind[] = [];
  for (let k = 0; k < NUM_PLAYABLE_KINDS; k++) {
    if (counts[k] === 4) kinds.push(k);
    else if (counts[k] >= 1 && p.melds.some((m) => m.type === 'pung' && m.kind === k)) kinds.push(k);
  }
  return kinds;
}

export function canSelfDrawWin(state: GameState, seat: Seat): boolean {
  const hand = state.hand;
  if (!hand || hand.step.type !== 'discard' || hand.step.seat !== seat) return false;
  if (hand.step.source === 'claim') return false;
  const ctx = selfDrawContext(hand, hand.step, state.settings);
  return evaluateWin(hand.players[seat], null, ctx, state.settings) !== null;
}

/** Circumstances of a self-drawn win by the active player. */
function selfDrawContext(hand: HandState, step: DiscardStep, settings: Settings): WinContext {
  const p = hand.players[step.seat];
  const tile = step.drawn ?? p.concealed[p.concealed.length - 1];
  return {
    ...baseContext(hand, step.seat, tile),
    selfDrawn: true,
    kongReplacement: step.source === 'kong',
    doubleKongReplacement: step.source === 'kong' && step.kongsThisTurn >= 2,
    bonusReplacement: step.afterBonus,
    lastTileDraw: tilesLeft(hand, settings) <= 0 && (step.source === 'wall' || step.source === 'kong'),
    heavenly: step.source === 'deal',
  };
}

// ---------------------------------------------------------------------------
// Internals. Everything below mutates the (already cloned) state.

function requireHand(s: GameState): HandState {
  if (s.phase !== 'playing' || !s.hand) throw new IllegalActionError('No hand in progress');
  return s.hand;
}

function requireDiscardStep(s: GameState, seat: Seat): { hand: HandState; step: DiscardStep } {
  const hand = requireHand(s);
  const step = hand.step;
  if (step.type !== 'discard') throw new IllegalActionError(`Not waiting for a discard (step: ${step.type})`);
  if (step.seat !== seat) throw new IllegalActionError(`It is seat ${step.seat}'s turn, not seat ${seat}'s`);
  return { hand, step };
}

function emptyPlayer(): HandPlayer {
  return { concealed: [], melds: [], bonus: [], discards: [] };
}

function drawFront(hand: HandState): TileId {
  return hand.wall[hand.front++];
}

function drawBack(hand: HandState): TileId {
  return hand.wall[--hand.back];
}

function startHand(s: GameState, seedOverride?: number, wallOverride?: TileId[]): void {
  if (s.phase !== 'betweenHands') throw new IllegalActionError('Cannot start a hand now');
  const seed = seedOverride !== undefined ? seedOverride >>> 0 : deriveSeed(s.seed, s.handNumber);
  let wall: TileId[];
  if (wallOverride) {
    if (!isValidWall(wallOverride)) throw new IllegalActionError('Wall override must be a permutation of 0..143');
    wall = [...wallOverride];
  } else {
    wall = shuffledWall(seed);
  }

  const hand: HandState = {
    seed,
    dealer: s.dealer,
    prevailingWind: s.prevailingWind,
    wall,
    front: 0,
    back: wall.length,
    players: [emptyPlayer(), emptyPlayer(), emptyPlayer(), emptyPlayer()],
    step: { type: 'ended' },
    discardCount: 0,
    interrupted: false,
    events: [{ type: 'deal' }],
    result: null,
  };
  for (const seat of dealSequence(hand.dealer)) hand.players[seat].concealed.push(drawFront(hand));

  // Bonus tiles are set aside and replaced from the back, dealer first.
  for (let o = 0; o < 4; o++) {
    const seat = (hand.dealer + o) % 4;
    const p = hand.players[seat];
    let i;
    while ((i = p.concealed.findIndex((t) => isBonus(kindOf(t)))) >= 0) {
      const [bonus] = p.concealed.splice(i, 1);
      p.bonus.push(bonus);
      hand.events.push({ type: 'bonus', seat, tile: bonus });
      const replacement = drawBack(hand);
      p.concealed.push(replacement);
      hand.events.push({ type: 'draw', seat, tile: replacement, from: 'back' });
    }
  }

  hand.step = {
    type: 'discard',
    seat: hand.dealer,
    drawn: null,
    source: 'deal',
    afterBonus: false,
    kongsThisTurn: 0,
  };
  s.hand = hand;
  s.phase = 'playing';
  s.handNumber++;
}

/**
 * Draw a tile for `seat` (from the front for a normal draw, from the back for a
 * kong replacement), setting aside bonus tiles and replacing them from the back.
 * Ends the hand as a draw if the wall runs out mid-way.
 */
function drawForTurn(s: GameState, seat: Seat, source: 'wall' | 'kong', kongsThisTurn: number): void {
  const hand = s.hand!;
  if (tilesLeft(hand, s.settings) <= 0) return exhaustiveDraw(s);
  const p = hand.players[seat];
  let from: 'front' | 'back' = source === 'wall' ? 'front' : 'back';
  let tile = from === 'front' ? drawFront(hand) : drawBack(hand);
  let afterBonus = false;
  hand.events.push({ type: 'draw', seat, tile, from });
  while (isBonus(kindOf(tile))) {
    p.bonus.push(tile);
    hand.events.push({ type: 'bonus', seat, tile });
    if (tilesLeft(hand, s.settings) <= 0) return exhaustiveDraw(s);
    from = 'back';
    tile = drawBack(hand);
    afterBonus = true;
    hand.events.push({ type: 'draw', seat, tile, from });
  }
  p.concealed.push(tile);
  hand.step = { type: 'discard', seat, drawn: tile, source, afterBonus, kongsThisTurn };
}

function advanceToNextDraw(s: GameState, fromSeat: Seat): void {
  drawForTurn(s, (fromSeat + 1) % 4, 'wall', 0);
}

function discard(s: GameState, seat: Seat, tile: TileId): void {
  const { hand } = requireDiscardStep(s, seat);
  const p = hand.players[seat];
  const idx = p.concealed.indexOf(tile);
  if (idx < 0) throw new IllegalActionError(`Tile ${tile} is not in seat ${seat}'s hand`);
  p.concealed.splice(idx, 1);
  p.discards.push({ tile });
  hand.discardCount++;
  hand.events.push({ type: 'discard', seat, tile });

  const options = [0, 1, 2, 3].map((st) => (st === seat ? null : discardClaimOptions(s, st, seat, tile)));
  if (options.every((o) => o === null)) return advanceToNextDraw(s, seat);
  const step: ClaimStep = { type: 'claims', seat, tile, options, responses: [null, null, null, null] };
  hand.step = step;
}

function discardWinContext(s: GameState, seat: Seat, from: Seat, tile: TileId): WinContext {
  const hand = s.hand!;
  return {
    ...baseContext(hand, seat, tile),
    discarder: from,
    lastTileDiscard: tilesLeft(hand, s.settings) <= 0,
    earthly: from === hand.dealer && seat !== hand.dealer && hand.discardCount === 1 && !hand.interrupted,
  };
}

function baseContext(hand: HandState, seat: Seat, tile: TileId): WinContext {
  return {
    seat,
    seatWind: seatWindOf(hand, seat),
    prevailingWind: hand.prevailingWind,
    isDealer: seat === hand.dealer,
    selfDrawn: false,
    discarder: null,
    winningTile: tile,
    kongReplacement: false,
    doubleKongReplacement: false,
    bonusReplacement: false,
    robbingKong: false,
    lastTileDraw: false,
    lastTileDiscard: false,
    heavenly: false,
    earthly: false,
  };
}

/**
 * The single gate for every win: the score of the hand (plus `extraTile` for
 * a win on someone else's tile), or null if it isn't a winning hand or doesn't
 * reach the minimum faan.
 */
function evaluateWin(p: HandPlayer, extraTile: TileId | null, ctx: WinContext, settings: Settings): HandScore | null {
  const concealed = extraTile === null ? p.concealed : [...p.concealed, extraTile];
  // Cheap shape test first: most calls (claim checks on every discard) fail here.
  if (!isWinningShape(countTiles(concealed), p.melds.length)) return null;
  const score = scoreHand({ concealed, melds: p.melds, bonus: p.bonus, context: ctx }, settings);
  return meetsMinimum(score, settings) ? score : null;
}

function discardClaimOptions(s: GameState, seat: Seat, from: Seat, tile: TileId): ClaimOptions | null {
  const hand = s.hand!;
  const p = hand.players[seat];
  const k = kindOf(tile);
  const win = evaluateWin(p, tile, discardWinContext(s, seat, from, tile), s.settings) !== null;
  // The final discard of the hand can only be claimed for a win.
  if (tilesLeft(hand, s.settings) <= 0) return win ? { win, pung: false, kong: false, chows: [] } : null;
  const counts = countTiles(p.concealed);
  const pung = counts[k] >= 2;
  const kong = counts[k] >= 3;
  const chows = seat === (from + 1) % 4 ? chowLows(counts, k) : [];
  if (!win && !pung && !kong && chows.length === 0) return null;
  return { win, pung, kong, chows };
}

/** Lowest kinds of the chows that `k` could complete with the given concealed counts. */
export function chowLows(counts: readonly number[], k: TileKind): TileKind[] {
  if (!isSuited(k)) return [];
  const suitStart = k - (k % 9);
  const lows: TileKind[] = [];
  for (const low of [k - 2, k - 1, k]) {
    if (low < suitStart || low + 2 > suitStart + 8) continue;
    const others = [low, low + 1, low + 2].filter((x) => x !== k);
    if (others.every((x) => counts[x] > 0)) lows.push(low);
  }
  return lows;
}

function claim(s: GameState, seat: Seat, decision: ClaimDecision): void {
  const hand = requireHand(s);
  const step = hand.step;
  if (step.type !== 'claims' && step.type !== 'robKong') throw new IllegalActionError('No claim window is open');
  const o = step.options[seat];
  if (!o) throw new IllegalActionError(`Seat ${seat} has nothing to claim`);
  if (step.responses[seat]) throw new IllegalActionError(`Seat ${seat} has already responded`);
  const allowed =
    decision.type === 'pass' ||
    (decision.type === 'win' && o.win) ||
    (decision.type === 'pung' && o.pung) ||
    (decision.type === 'kong' && o.kong) ||
    (decision.type === 'chow' && o.chows.includes(decision.low));
  if (!allowed) throw new IllegalActionError(`Seat ${seat} cannot ${decision.type} here`);
  step.responses[seat] = decision;

  const waiting = [0, 1, 2, 3].some((st) => step.options[st] && !step.responses[st]);
  if (waiting) return;
  if (step.type === 'claims') resolveDiscardClaims(s, step);
  else resolveRobKong(s, step);
}

/** Seats after `seat` in turn order. */
function seatsAfter(seat: Seat): Seat[] {
  return [1, 2, 3].map((o) => (seat + o) % 4);
}

function resolveDiscardClaims(s: GameState, step: ClaimStep): void {
  const hand = s.hand!;
  const order = seatsAfter(step.seat);
  const r = step.responses;

  // 1. Win (head bump unless multiple winners are allowed).
  const winners = order.filter((st) => r[st]?.type === 'win');
  if (winners.length) {
    const ws = s.settings.multipleWinners ? winners : [winners[0]];
    const records = ws.map((st) => {
      const ctx = discardWinContext(s, st, step.seat, step.tile);
      return winRecord(s, hand.players[st], step.tile, ctx);
    });
    markLastDiscardClaimed(hand, step.seat, ws[0]);
    for (const st of ws) hand.events.push({ type: 'win', seat: st, selfDrawn: false, tile: step.tile, from: step.seat });
    return finishHand(s, records);
  }

  // 2. Pung / kong (only one player can hold two or more of the discarded kind).
  const pk = order.find((st) => r[st]?.type === 'pung' || r[st]?.type === 'kong');
  if (pk !== undefined) {
    const isKong = r[pk]!.type === 'kong';
    const k = kindOf(step.tile);
    const p = hand.players[pk];
    const own = takeTiles(p, [k, k, ...(isKong ? [k] : [])]);
    p.melds.push(claimedMeld(isKong ? 'kong' : 'pung', k, [...own, step.tile], step.tile, step.seat));
    markLastDiscardClaimed(hand, step.seat, pk);
    hand.interrupted = true;
    hand.events.push({ type: 'claim', seat: pk, claim: isKong ? 'kong' : 'pung', tile: step.tile, from: step.seat });
    if (isKong) return drawForTurn(s, pk, 'kong', 1);
    hand.step = claimTurn(pk);
    return;
  }

  // 3. Chow (only the next player can be offered one).
  const ch = order.find((st) => r[st]?.type === 'chow');
  if (ch !== undefined) {
    const low = (r[ch] as { type: 'chow'; low: TileKind }).low;
    const k = kindOf(step.tile);
    const p = hand.players[ch];
    const own = takeTiles(p, [low, low + 1, low + 2].filter((x) => x !== k));
    p.melds.push(claimedMeld('chow', low, [...own, step.tile], step.tile, step.seat));
    markLastDiscardClaimed(hand, step.seat, ch);
    hand.interrupted = true;
    hand.events.push({ type: 'claim', seat: ch, claim: 'chow', tile: step.tile, from: step.seat });
    hand.step = claimTurn(ch);
    return;
  }

  advanceToNextDraw(s, step.seat);
}

function claimTurn(seat: Seat): DiscardStep {
  return { type: 'discard', seat, drawn: null, source: 'claim', afterBonus: false, kongsThisTurn: 0 };
}

function claimedMeld(type: Meld['type'], kind: TileKind, tiles: TileId[], tile: TileId, from: Seat): Meld {
  return { type, kind, tiles: sortTiles(tiles), concealed: false, claimedTile: tile, claimedFrom: from };
}

function markLastDiscardClaimed(hand: HandState, discarder: Seat, by: Seat): void {
  const d = hand.players[discarder].discards;
  d[d.length - 1].claimedBy = by;
}

/** Remove one tile of each listed kind from the concealed hand. */
function takeTiles(p: HandPlayer, kinds: TileKind[]): TileId[] {
  return kinds.map((k) => {
    const idx = p.concealed.findIndex((t) => kindOf(t) === k);
    if (idx < 0) throw new IllegalActionError(`Missing ${kindName(k)} in hand`);
    return p.concealed.splice(idx, 1)[0];
  });
}

function declareKong(s: GameState, seat: Seat, kind: TileKind): void {
  const { hand, step } = requireDiscardStep(s, seat);
  if (!Number.isInteger(kind) || kind < 0 || kind >= NUM_PLAYABLE_KINDS) {
    throw new IllegalActionError(`Invalid kong kind ${kind}`);
  }
  if (tilesLeft(hand, s.settings) <= 0) throw new IllegalActionError('No tiles left for a kong replacement');
  const p = hand.players[seat];
  const held = p.concealed.filter((t) => kindOf(t) === kind);

  if (held.length === 4) {
    takeTiles(p, [kind, kind, kind, kind]);
    p.melds.push({ type: 'kong', kind, tiles: sortTiles(held), concealed: true });
    hand.interrupted = true;
    hand.events.push({ type: 'kong', seat, kind, kongType: 'concealed' });
    return drawForTurn(s, seat, 'kong', step.kongsThisTurn + 1);
  }

  const meldIndex = p.melds.findIndex((m) => m.type === 'pung' && m.kind === kind);
  if (meldIndex < 0 || held.length === 0) {
    throw new IllegalActionError(`Seat ${seat} cannot declare a kong of ${kindName(kind)}`);
  }
  const [tile] = takeTiles(p, [kind]);
  hand.interrupted = true;
  hand.events.push({ type: 'kong', seat, kind, kongType: 'promoted' });

  // Other players may rob a promoted kong, but only to win.
  const options = [0, 1, 2, 3].map((st): ClaimOptions | null => {
    if (st === seat) return null;
    const ctx = robContext(hand, st, seat, tile);
    return evaluateWin(hand.players[st], tile, ctx, s.settings)
      ? { win: true, pung: false, kong: false, chows: [] }
      : null;
  });
  if (options.every((o) => o === null)) return completePromotedKong(s, seat, meldIndex, tile, step.kongsThisTurn);
  const rob: RobKongStep = {
    type: 'robKong',
    seat,
    tile,
    meldIndex,
    kongsThisTurn: step.kongsThisTurn,
    options,
    responses: [null, null, null, null],
  };
  hand.step = rob;
}

function robContext(hand: HandState, seat: Seat, konger: Seat, tile: TileId): WinContext {
  return { ...baseContext(hand, seat, tile), discarder: konger, robbingKong: true };
}

function completePromotedKong(s: GameState, seat: Seat, meldIndex: number, tile: TileId, kongsThisTurn: number): void {
  const meld = s.hand!.players[seat].melds[meldIndex];
  meld.type = 'kong';
  meld.promoted = true;
  meld.tiles = sortTiles([...meld.tiles, tile]);
  drawForTurn(s, seat, 'kong', kongsThisTurn + 1);
}

function resolveRobKong(s: GameState, step: RobKongStep): void {
  const hand = s.hand!;
  const winners = seatsAfter(step.seat).filter((st) => step.responses[st]?.type === 'win');
  if (!winners.length) return completePromotedKong(s, step.seat, step.meldIndex, step.tile, step.kongsThisTurn);
  const ws = s.settings.multipleWinners ? winners : [winners[0]];
  const records = ws.map((st) => winRecord(s, hand.players[st], step.tile, robContext(hand, st, step.seat, step.tile)));
  for (const st of ws) hand.events.push({ type: 'win', seat: st, selfDrawn: false, tile: step.tile, from: step.seat });
  finishHand(s, records);
}

function selfDrawWin(s: GameState, seat: Seat): void {
  const { hand, step } = requireDiscardStep(s, seat);
  if (step.source === 'claim') throw new IllegalActionError('Cannot declare a self-drawn win after claiming a discard');
  const ctx = selfDrawContext(hand, step, s.settings);
  const record = winRecord(s, hand.players[seat], null, ctx);
  hand.events.push({ type: 'win', seat, selfDrawn: true, tile: ctx.winningTile, from: null });
  finishHand(s, [record]);
}

/** Build the record for a win; `tile` is the claimed/robbed tile (null if self-drawn). */
function winRecord(s: GameState, p: HandPlayer, tile: TileId | null, ctx: WinContext): WinRecord {
  const concealed = tile === null ? [...p.concealed] : [...p.concealed, tile];
  const score = evaluateWin(p, tile, ctx, s.settings);
  if (!score) {
    const shapeOk = scoreHand({ concealed, melds: p.melds, bonus: p.bonus, context: ctx }, s.settings) !== null;
    const reason = shapeOk ? `fewer than ${s.settings.minFaan} faan` : 'not a winning hand';
    throw new IllegalActionError(`Seat ${ctx.seat} cannot win: ${reason}`);
  }
  return {
    seat: ctx.seat,
    context: ctx,
    concealed,
    melds: structuredClone(p.melds),
    bonus: [...p.bonus],
    score,
    payment: settleWin({ faan: score.faan, context: ctx }, s.settings),
  };
}

function exhaustiveDraw(s: GameState): void {
  const hand = s.hand!;
  hand.events.push({ type: 'exhausted' });
  endHand(s, { type: 'draw', deltas: [0, 0, 0, 0] });
}

function finishHand(s: GameState, wins: WinRecord[]): void {
  const deltas = settleHand(wins.map((w) => ({ faan: w.score.faan, context: w.context })), s.settings);
  endHand(s, { type: 'win', wins, deltas });
}

/** Record the result, apply points, and rotate the dealer / prevailing wind. */
function endHand(s: GameState, result: HandResult): void {
  const hand = s.hand!;
  hand.result = result;
  hand.step = { type: 'ended' };
  result.deltas.forEach((d, i) => (s.players[i].score += d));
  s.history = [
    ...s.history,
    {
      handNumber: s.handNumber,
      dealer: hand.dealer,
      prevailingWind: hand.prevailingWind,
      seed: hand.seed,
      result: structuredClone(result),
    },
  ];

  const dealerWon = result.type === 'win' && result.wins.some((w) => w.seat === hand.dealer);
  const keep = dealerWon || (result.type === 'draw' && s.settings.dealerKeepsOnDraw);
  if (keep) {
    s.dealerStreak++;
    s.phase = 'betweenHands';
    return;
  }
  s.dealerStreak = 0;
  if (s.dealerPasses + 1 < 4) {
    s.dealerPasses++;
    s.dealer = (s.dealer + 1) % 4;
    s.phase = 'betweenHands';
  } else if (s.prevailingWind + 1 < s.settings.rounds) {
    s.dealerPasses = 0;
    s.dealer = (s.dealer + 1) % 4;
    s.prevailingWind++;
    s.phase = 'betweenHands';
  } else {
    s.phase = 'gameOver';
  }
}
