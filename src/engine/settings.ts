/**
 * Table rules. Where Hong Kong tables differ, the default is the most common
 * convention; see README "Rule choices".
 */
export interface Settings {
  /** Minimum faan required to declare a win. */
  minFaan: number;
  /** Faan cap. Limit hands score exactly this; other hands are capped at it. */
  faanCap: number;
  /** How faan converts to points (see payouts.ts). */
  payoutScheme: 'halfSpicy' | 'fullSpicy';
  /** Who pays on a discard win: the discarder alone, or half from the discarder and a quarter from each other player. */
  discardPayment: 'discarderPaysAll' | 'discarderPaysHalf';
  /**
   * When several players can win on the same discard: false = "head bump"
   * (截糊), only the first claimant in turn order after the discarder wins.
   */
  multipleWinners: boolean;
  /** Dealer keeps the deal after an exhaustive draw. */
  dealerKeepsOnDraw: boolean;
  /** Tiles left untouched at the end of the wall (0 = play until the wall is empty). */
  reservedTiles: number;
  /** Number of prevailing-wind rounds in a game: 1 = East round only, 4 = full game. */
  rounds: 1 | 2 | 3 | 4;
  /** Points each player starts with. */
  startingPoints: number;
}

export const DEFAULT_SETTINGS: Settings = {
  minFaan: 3,
  faanCap: 10,
  payoutScheme: 'halfSpicy',
  discardPayment: 'discarderPaysAll',
  multipleWinners: false,
  dealerKeepsOnDraw: true,
  reservedTiles: 0,
  rounds: 4,
  startingPoints: 0,
};

export function resolveSettings(partial: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...partial };
}
