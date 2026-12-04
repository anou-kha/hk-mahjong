/**
 * Hong Kong Old Style faan scoring.
 *
 * Every winning hand is scored for each way it can be decomposed, and the best
 * decomposition counts. Limit hands score exactly `faanCap`; other hands score
 * the sum of their items, capped at `faanCap`. See README "Faan table".
 */

import type { Settings } from './settings';
import {
  bonusNumber,
  countKinds,
  isDragon,
  isFlower,
  isHonor,
  isSeason,
  isTerminal,
  isTerminalOrHonor,
  isWind,
  kindOf,
  suitIndex,
  windKind,
  WIND_NAMES,
  type TileId,
  type TileKind,
} from './tiles';
import type { Meld, WinContext } from './types';
import { winShapes, type StandardShape, type WinShape } from './win';

export type FaanId =
  // limit hands
  | 'heavenly'
  | 'earthly'
  | 'thirteenOrphans'
  | 'nineGates'
  | 'allKongs'
  | 'greatWinds'
  | 'allHonours'
  | 'allTerminals'
  | 'greatDragons'
  | 'smallWinds'
  | 'concealedPungs'
  // hand pattern
  | 'commonHand'
  | 'allPungs'
  | 'mixedOneSuit'
  | 'pureOneSuit'
  | 'mixedOrphans'
  | 'smallDragons'
  // honour pungs
  | 'dragonPung'
  | 'seatWind'
  | 'prevailingWind'
  // bonus tiles
  | 'noFlowers'
  | 'ownFlower'
  | 'ownSeason'
  | 'allFlowers'
  | 'allSeasons'
  // winning conditions
  | 'selfDrawn'
  | 'concealedHand'
  | 'robbingKong'
  | 'kongReplacement'
  | 'doubleKongReplacement'
  | 'bonusReplacement'
  | 'lastTile';

export interface FaanInfo {
  name: string;
  chinese: string;
  /** Faan value; null for limit hands (worth the faan cap). */
  faan: number | null;
  description: string;
}

export const FAAN_TABLE: Record<FaanId, FaanInfo> = {
  heavenly: { name: 'Heavenly Hand', chinese: '天糊', faan: null, description: 'Dealer wins with the dealt hand.' },
  earthly: { name: 'Earthly Hand', chinese: '地糊', faan: null, description: "Non-dealer wins on the dealer's first discard." },
  thirteenOrphans: { name: 'Thirteen Orphans', chinese: '十三么', faan: null, description: 'One of each terminal and honour, plus one duplicate.' },
  nineGates: { name: 'Nine Gates', chinese: '九子連環', faan: null, description: '1112345678999 of one suit plus any tile of that suit, fully concealed.' },
  allKongs: { name: 'All Kongs', chinese: '十八羅漢', faan: null, description: 'Four kongs and a pair.' },
  greatWinds: { name: 'Great Winds', chinese: '大四喜', faan: null, description: 'Pungs/kongs of all four winds.' },
  allHonours: { name: 'All Honours', chinese: '字一色', faan: null, description: 'Only wind and dragon tiles.' },
  allTerminals: { name: 'All Terminals', chinese: '清么九', faan: null, description: 'Only 1s and 9s.' },
  greatDragons: { name: 'Great Dragons', chinese: '大三元', faan: null, description: 'Pungs/kongs of all three dragons.' },
  smallWinds: { name: 'Small Winds', chinese: '小四喜', faan: null, description: 'Pungs/kongs of three winds and a pair of the fourth.' },
  concealedPungs: { name: 'Self-Drawn Concealed Pungs', chinese: '坎坎糊', faan: null, description: 'Four concealed pungs/kongs, won by self-draw.' },

  commonHand: { name: 'Common Hand', chinese: '平糊', faan: 1, description: 'Four chows and a pair.' },
  allPungs: { name: 'All Pungs', chinese: '對對糊', faan: 3, description: 'Four pungs/kongs and a pair.' },
  mixedOneSuit: { name: 'Mixed One Suit', chinese: '混一色', faan: 3, description: 'One suit plus honours.' },
  pureOneSuit: { name: 'Pure One Suit', chinese: '清一色', faan: 7, description: 'One suit only, no honours.' },
  mixedOrphans: { name: 'Mixed Orphans', chinese: '花么九', faan: 1, description: 'Only terminals and honours.' },
  smallDragons: { name: 'Small Dragons', chinese: '小三元', faan: 5, description: 'Pungs of two dragons and a pair of the third (includes the two dragon pungs).' },

  dragonPung: { name: 'Dragon Pung', chinese: '三元牌', faan: 1, description: 'A pung/kong of a dragon.' },
  seatWind: { name: 'Seat Wind', chinese: '門風', faan: 1, description: 'A pung/kong of your seat wind.' },
  prevailingWind: { name: 'Prevailing Wind', chinese: '圈風', faan: 1, description: 'A pung/kong of the prevailing wind.' },

  noFlowers: { name: 'No Flowers', chinese: '無花', faan: 1, description: 'No flowers or seasons.' },
  ownFlower: { name: 'Own Flower', chinese: '正花', faan: 1, description: 'The flower matching your seat.' },
  ownSeason: { name: 'Own Season', chinese: '正花', faan: 1, description: 'The season matching your seat.' },
  allFlowers: { name: 'All Four Flowers', chinese: '一台花', faan: 2, description: 'All four flowers (replaces Own Flower).' },
  allSeasons: { name: 'All Four Seasons', chinese: '一台花', faan: 2, description: 'All four seasons (replaces Own Season).' },

  selfDrawn: { name: 'Self-Drawn', chinese: '自摸', faan: 1, description: 'Winning tile drawn from the wall.' },
  concealedHand: { name: 'Concealed Hand', chinese: '門前清', faan: 1, description: 'No exposed melds (concealed kongs allowed).' },
  robbingKong: { name: 'Robbing the Kong', chinese: '搶槓', faan: 1, description: "Won on the tile another player added to a pung." },
  kongReplacement: { name: 'Win on Kong Replacement', chinese: '槓上開花', faan: 1, description: 'Won on the replacement tile after a kong.' },
  doubleKongReplacement: { name: 'Win on Double Kong', chinese: '槓上槓', faan: 8, description: 'Won on the replacement after two kongs in a row (includes Self-Drawn).' },
  bonusReplacement: { name: 'Win on Flower Replacement', chinese: '花上自摸', faan: 1, description: 'Won on the replacement tile for a flower/season.' },
  lastTile: { name: 'Last Tile', chinese: '海底撈月', faan: 1, description: 'Won with the last tile of the wall or the final discard.' },
};

export interface FaanItem {
  id: FaanId;
  name: string;
  chinese: string;
  faan: number;
  /** Extra detail, e.g. which dragon. */
  detail?: string;
}

export interface HandScore {
  /** Faan after the cap. */
  faan: number;
  /** Sum of the items before capping (equals the cap for limit hands). */
  uncapped: number;
  /** A limit hand, or a hand whose faan reached the cap. */
  limit: boolean;
  items: FaanItem[];
  /** The decomposition that was scored. */
  shape: WinShape;
}

export interface ScoringInput {
  /** Concealed tiles including the winning tile. */
  concealed: readonly TileId[];
  melds: readonly Meld[];
  bonus: readonly TileId[];
  context: WinContext;
}

interface SetInfo {
  type: 'chow' | 'pung' | 'kong';
  kind: TileKind;
  concealed: boolean;
}

const LIMIT_ORDER: FaanId[] = [
  'heavenly',
  'earthly',
  'thirteenOrphans',
  'nineGates',
  'allKongs',
  'greatWinds',
  'allHonours',
  'allTerminals',
  'greatDragons',
  'smallWinds',
  'concealedPungs',
];

function item(id: FaanId, faan?: number, detail?: string): FaanItem {
  const info = FAAN_TABLE[id];
  return { id, name: info.name, chinese: info.chinese, faan: faan ?? info.faan ?? 0, ...(detail ? { detail } : {}) };
}

/**
 * Score a complete winning hand. Returns null if the tiles don't form a winning
 * shape. Does not apply the minimum-faan rule (see `meetsMinimum`).
 */
export function scoreHand(input: ScoringInput, settings: Pick<Settings, 'faanCap'>): HandScore | null {
  const counts = countKinds(input.concealed.map(kindOf));
  const shapes = winShapes(counts, input.melds.length);
  let best: HandScore | null = null;
  for (const shape of shapes) {
    const s = scoreShape(input, shape, settings.faanCap);
    if (!best || s.faan > best.faan || (s.faan === best.faan && s.uncapped > best.uncapped)) best = s;
  }
  return best;
}

export function meetsMinimum(score: HandScore | null, settings: Pick<Settings, 'minFaan'>): boolean {
  return score !== null && score.faan >= settings.minFaan;
}

function scoreShape(input: ScoringInput, shape: WinShape, cap: number): HandScore {
  const limits = limitHands(input, shape);
  if (limits.length) {
    const id = LIMIT_ORDER.find((l) => limits.includes(l))!;
    return { faan: cap, uncapped: cap, limit: true, items: [item(id, cap)], shape };
  }
  // Only standard shapes reach here (Thirteen Orphans is always a limit).
  const items = [
    ...patternItems(input, shape as StandardShape),
    ...bonusItems(input),
    ...conditionItems(input),
  ];
  const uncapped = items.reduce((n, i) => n + i.faan, 0);
  return { faan: Math.min(uncapped, cap), uncapped, limit: uncapped >= cap, items, shape };
}

function allSets(input: ScoringInput, shape: StandardShape): SetInfo[] {
  return [
    ...input.melds.map((m) => ({ type: m.type, kind: m.kind, concealed: m.concealed })),
    ...shape.sets.map((s) => ({ type: s.type, kind: s.kind, concealed: true })),
  ];
}

function allKinds(input: ScoringInput): TileKind[] {
  return [...input.concealed, ...input.melds.flatMap((m) => m.tiles)].map(kindOf);
}

const isPungLike = (s: SetInfo) => s.type === 'pung' || s.type === 'kong';

function limitHands(input: ScoringInput, shape: WinShape): FaanId[] {
  const ctx = input.context;
  const out: FaanId[] = [];
  if (ctx.heavenly) out.push('heavenly');
  if (ctx.earthly) out.push('earthly');
  if (shape.type === 'thirteenOrphans') {
    out.push('thirteenOrphans');
    return out;
  }
  const sets = allSets(input, shape);
  const kinds = allKinds(input);
  const windSets = sets.filter((s) => isPungLike(s) && isWind(s.kind)).length;
  const dragonSets = sets.filter((s) => isPungLike(s) && isDragon(s.kind)).length;

  if (sets.every((s) => s.type === 'kong')) out.push('allKongs');
  if (windSets === 4) out.push('greatWinds');
  if (windSets === 3 && isWind(shape.pair)) out.push('smallWinds');
  if (dragonSets === 3) out.push('greatDragons');
  if (kinds.every(isHonor)) out.push('allHonours');
  if (kinds.every(isTerminal)) out.push('allTerminals');
  if (input.melds.length === 0 && isNineGates(kinds)) out.push('nineGates');
  if (ctx.selfDrawn && input.melds.every((m) => m.concealed) && sets.every(isPungLike)) out.push('concealedPungs');
  return out;
}

function isNineGates(kinds: TileKind[]): boolean {
  const suit = suitIndex(kinds[0]);
  if (suit < 0 || kinds.some((k) => suitIndex(k) !== suit)) return false;
  const c = countKinds(kinds).slice(suit * 9, suit * 9 + 9);
  return c[0] >= 3 && c[8] >= 3 && c.slice(1, 8).every((n) => n >= 1);
}

function patternItems(input: ScoringInput, shape: StandardShape): FaanItem[] {
  const ctx = input.context;
  const sets = allSets(input, shape);
  const kinds = allKinds(input);
  const items: FaanItem[] = [];

  if (sets.every((s) => s.type === 'chow')) items.push(item('commonHand'));
  if (sets.every(isPungLike)) items.push(item('allPungs'));

  const suits = new Set(kinds.filter((k) => !isHonor(k)).map(suitIndex));
  const hasHonours = kinds.some(isHonor);
  if (suits.size === 1 && !hasHonours) items.push(item('pureOneSuit'));
  if (suits.size === 1 && hasHonours) items.push(item('mixedOneSuit'));
  if (kinds.every(isTerminalOrHonor)) items.push(item('mixedOrphans'));

  const dragonPungs = sets.filter((s) => isPungLike(s) && isDragon(s.kind));
  const smallDragons = dragonPungs.length === 2 && isDragon(shape.pair);
  if (smallDragons) items.push(item('smallDragons'));
  else for (const s of dragonPungs) items.push(item('dragonPung', undefined, DRAGON_NAMES[s.kind - 31]));

  const seatWind = windKind(ctx.seatWind);
  const prevailing = windKind(ctx.prevailingWind);
  if (sets.some((s) => isPungLike(s) && s.kind === seatWind)) items.push(item('seatWind', undefined, WIND_NAMES[ctx.seatWind]));
  if (sets.some((s) => isPungLike(s) && s.kind === prevailing)) {
    items.push(item('prevailingWind', undefined, WIND_NAMES[ctx.prevailingWind]));
  }
  return items;
}

const DRAGON_NAMES = ['Red', 'Green', 'White'];

function bonusItems(input: ScoringInput): FaanItem[] {
  const kinds = input.bonus.map(kindOf);
  if (kinds.length === 0) return [item('noFlowers')];
  const own = input.context.seatWind + 1;
  const items: FaanItem[] = [];
  const flowers = kinds.filter(isFlower);
  const seasons = kinds.filter(isSeason);
  if (flowers.length === 4) items.push(item('allFlowers'));
  else if (flowers.some((k) => bonusNumber(k) === own)) items.push(item('ownFlower'));
  if (seasons.length === 4) items.push(item('allSeasons'));
  else if (seasons.some((k) => bonusNumber(k) === own)) items.push(item('ownSeason'));
  return items;
}

function conditionItems(input: ScoringInput): FaanItem[] {
  const ctx = input.context;
  const items: FaanItem[] = [];
  if (ctx.doubleKongReplacement) items.push(item('doubleKongReplacement'));
  else if (ctx.selfDrawn) items.push(item('selfDrawn'));
  if (input.melds.every((m) => m.concealed)) items.push(item('concealedHand'));
  if (ctx.robbingKong) items.push(item('robbingKong'));
  if (ctx.kongReplacement && !ctx.doubleKongReplacement) items.push(item('kongReplacement'));
  if (ctx.bonusReplacement && !ctx.kongReplacement) items.push(item('bonusReplacement'));
  if (ctx.lastTileDraw || ctx.lastTileDiscard) items.push(item('lastTile'));
  return items;
}
