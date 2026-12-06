import { kindName, kindOf, WIND_NAMES, type HandEvent, type Seat } from '../engine';

export const WIND_CHARS = ['東', '南', '西', '北'];
export { WIND_NAMES };

export type Relation = 'You' | 'Right' | 'Across' | 'Left';

/** Where a seat sits relative to the human (play passes to the right). */
export function relationOf(seat: Seat, me: Seat = 0): Relation {
  return (['You', 'Right', 'Across', 'Left'] as const)[(seat - me + 4) % 4];
}

export function formatPoints(n: number, signed = false): string {
  const v = Number.isInteger(n) ? String(Math.abs(n)) : Math.abs(n).toFixed(2).replace(/\.?0+$/, '');
  const sign = n < 0 ? '−' : signed && n > 0 ? '+' : '';
  return sign + v;
}

export function tileName(tile: number): string {
  return kindName(kindOf(tile));
}

/** Short log line for an event, or null to omit it. Names come from `nameOf`. */
export function describeEvent(e: HandEvent, nameOf: (s: Seat) => string): string | null {
  switch (e.type) {
    case 'deal':
      return 'Tiles dealt';
    case 'bonus':
      return `${nameOf(e.seat)} set aside ${tileName(e.tile)}`;
    case 'draw':
      return null;
    case 'discard':
      return `${nameOf(e.seat)} discarded ${tileName(e.tile)}`;
    case 'claim':
      return `${nameOf(e.seat)} claimed ${tileName(e.tile)} for a ${e.claim}`;
    case 'kong':
      return `${nameOf(e.seat)} declared a ${e.kongType === 'concealed' ? 'concealed kong' : 'kong (added to pung)'} of ${kindName(e.kind)}`;
    case 'win':
      return e.selfDrawn
        ? `${nameOf(e.seat)} won by self-draw`
        : `${nameOf(e.seat)} won on ${possessive(nameOf(e.from!))} ${tileName(e.tile)}`;
    case 'exhausted':
      return 'The wall is empty: drawn hand';
  }
}

/** "Left's", or "your" for you. */
function possessive(name: string): string {
  return name === 'You' ? 'your' : `${name}'s`;
}
