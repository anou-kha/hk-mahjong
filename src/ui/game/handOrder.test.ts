import { describe, expect, it } from 'vitest';
import { formatKinds, kindOf, tilesFrom, type TileId } from '../../engine';
import { arrangeHand, displayOrder, insertByKind, moveTile, sortTiles } from './handOrder';

const show = (ts: TileId[]) => formatKinds(ts.map(kindOf));

describe('hand order', () => {
  const [a1, a2, b5, c9, east, red] = tilesFrom('1m 2m 5p 9s E C');

  it('sorts by default and keeps the drawn tile apart', () => {
    const arr = arrangeHand(null, [red, b5, a1, east, a2], b5);
    expect(arr.drawn).toBe(b5);
    expect(arr.rest).toEqual([a1, a2, east, red]);
    expect(displayOrder(arr)).toEqual([a1, a2, east, red, b5]);
  });

  it('keeps a custom arrangement and drops tiles you no longer hold', () => {
    const arr = arrangeHand([red, a2, a1, c9], [a1, a2, red], null);
    expect(arr.rest).toEqual([red, a2, a1]);
    expect(arr.drawn).toBeNull();
  });

  it('slots new tiles in next to their twins, or by sort order', () => {
    const [m3, m3b, s1] = tilesFrom('3m 3m 1s');
    expect(show(insertByKind([red, m3, east], m3b))).toBe(show([red, m3, m3b, east]));
    expect(insertByKind([a1, b5, c9], s1)).toEqual([a1, b5, s1, c9]);
    expect(insertByKind([red, east], a1)).toEqual([red, a1, east]); // beside East, its nearest larger tile
    // The drawn tile stays apart until your turn ends, then it slots in.
    const during = arrangeHand([c9, a1], [c9, a1, a2], a2);
    expect(during).toEqual({ rest: [c9, a1], drawn: a2 });
    expect(arrangeHand([c9, a1], [c9, a1, a2], null).rest).toEqual([c9, a1, a2]);
  });

  it('moves tiles, including placing the drawn tile into the row', () => {
    const arr = arrangeHand(null, [a1, a2, b5, east], east);
    expect(moveTile(arr, b5, 0)).toEqual([b5, a1, a2]);
    expect(moveTile(arr, a1, 99)).toEqual([a2, b5, a1]);
    const placed = moveTile(arr, east, 1);
    expect(placed).toEqual([a1, east, a2, b5]);
    expect(arrangeHand(placed, [a1, a2, b5, east], east)).toEqual({ rest: placed, drawn: null });
  });

  it('sortTiles orders by kind then id', () => {
    expect(sortTiles([red, c9, a1])).toEqual([a1, c9, red]);
  });
});
