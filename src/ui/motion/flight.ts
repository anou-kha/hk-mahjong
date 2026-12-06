/**
 * Discard "flights": a newly discarded tile animates from where it came from
 * (your hand, or the opponent's tiles) to its place on the table, FLIP-style.
 */

import { motionAllowed } from './motion';

const origins = new Map<number, DOMRect>();

/**
 * Remember where a tile in your hand is, just before it is discarded (or where
 * it was dropped, when you drag it to the table).
 */
export function rememberOrigin(tile: number, at?: DOMRect): void {
  if (at) {
    origins.set(tile, at);
    return;
  }
  const el = document.querySelector(`.hand-row [data-t="${tile}"]`);
  if (el) origins.set(tile, el.getBoundingClientRect());
}

function originFor(tile: number, seat: number): DOMRect | null {
  const remembered = origins.get(tile);
  origins.delete(tile);
  if (remembered) return remembered;
  const el = document.querySelector(`[data-seat-tiles="${seat}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width > 0) return r;
  // On small screens an opponent's face-down tiles are hidden: fly from their card.
  return el.closest('.opponent')?.getBoundingClientRect() ?? null;
}

/** Fly the tile element `el` in from the discarding seat. */
export function flyIn(el: Element, tile: number, seat: number): void {
  if (!motionAllowed()) return;
  const from = originFor(tile, seat);
  if (!from) return;
  const to = el.getBoundingClientRect();
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const scale = Math.min(1.6, Math.max(0.6, Math.min(from.width, 64) / to.width));
  const spin = seat % 2 === 0 ? -10 : 10;
  el.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(${spin}deg)`, opacity: 0.85, offset: 0 },
      { transform: 'translate(0, -6px) scale(1.06) rotate(0deg)', opacity: 1, offset: 0.8 },
      { transform: 'none', opacity: 1, offset: 1 },
    ],
    { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  );
}
