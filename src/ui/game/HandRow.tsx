import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { kindOf, type TileId } from '../../engine';
import { motionAllowed } from '../motion/motion';
import { sound } from '../sound/sound';
import { Tile } from '../tiles/Tile';
import type { Arrangement } from './handOrder';

/** Where a drag is: in the hand, or over the table (a discard if you let go). */
export type DragZone = 'none' | 'hand' | 'table';

interface HandRowProps {
  arrangement: Arrangement;
  selected: TileId | null;
  canDiscard: boolean;
  onTileClick: (tile: TileId) => void;
  /** Rearrange: put `tile` at position `index` of the main row. */
  onMove: (tile: TileId, index: number) => void;
  /** Dropped on the table; `at` is where it was let go. */
  onDropDiscard: (tile: TileId, at: DOMRect) => void;
  onDragZone?: (zone: DragZone) => void;
  /** Tile recommended by the hint. */
  suggested?: TileId | null;
  /** Just dealt: tiles cascade in. */
  dealing?: boolean;
}

/** Pixels the pointer must travel before a press becomes a drag (so clicks still work). */
const DRAG_THRESHOLD = 6;
/** How far above/below the row the pointer can stray and still rearrange. */
const ROW_SLACK = 40;

interface Press {
  tile: TileId;
  pointerId: number;
  startX: number;
  startY: number;
  /** Pointer offset inside the tile, so the tile doesn't jump to the cursor. */
  offX: number;
  offY: number;
  dragging: boolean;
  /** Removes this press's window listeners. */
  detach: () => void;
}

interface Ghost {
  tile: TileId;
  x: number;
  y: number;
  zone: DragZone;
}

/**
 * Your concealed tiles, with the freshly drawn tile set apart. Click a tile to
 * select it and again to discard it; or drag tiles to rearrange your hand, and
 * drag one onto the table to discard it.
 */
export function HandRow({ arrangement, selected, canDiscard, onTileClick, onMove, onDropDiscard, onDragZone, suggested, dealing }: HandRowProps) {
  const { rest, drawn } = arrangement;
  const rowRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const suppressClick = useRef(false);
  const [ghost, setGhost] = useState<Ghost | null>(null);

  // Handlers live on window for the length of a press; read fresh props via a ref.
  const latest = useRef({ arrangement, canDiscard, onMove, onDropDiscard, onDragZone });
  latest.current = { arrangement, canDiscard, onMove, onDropDiscard, onDragZone };

  useSlide(rowRef, [...rest, drawn ?? -1].join(','));

  /** Over the table: anywhere on the board above your own panel. */
  const zoneAt = (x: number, y: number): DragZone => {
    const row = rowRef.current;
    const board = row?.closest('.board')?.getBoundingClientRect();
    const me = row?.closest('.panel.me')?.getBoundingClientRect();
    if (board && me && x >= board.left && x <= board.right && y >= board.top && y < me.top) return 'table';
    return 'hand';
  };

  /** Where in the main row the pointer is: how many other tiles sit before it. */
  const indexAt = (tile: TileId, x: number, y: number): number | null => {
    const row = rowRef.current;
    if (!row) return null;
    const box = row.getBoundingClientRect();
    if (y < box.top - ROW_SLACK || y > box.bottom + ROW_SLACK) return null;
    const { rest } = latest.current.arrangement;
    let before = 0;
    for (const t of rest) {
      if (t === tile) continue;
      const r = row.querySelector(`[data-t="${t}"]`)?.getBoundingClientRect();
      if (!r) continue;
      // Rows can wrap on narrow screens: compare rows first, then x.
      const isBefore = r.bottom < y ? true : r.top > y ? false : r.left + r.width / 2 < x;
      if (isBefore) before++;
    }
    return before;
  };

  const finish = (e: PointerEvent | null) => {
    const p = press.current;
    press.current = null;
    p?.detach();
    if (!p?.dragging) return;
    // The click that follows this pointerup must not select or discard.
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    setGhost(null);
    latest.current.onDragZone?.('none');
    if (e && latest.current.canDiscard && zoneAt(e.clientX, e.clientY) === 'table') {
      const at = document.querySelector('.drag-ghost .tile')?.getBoundingClientRect();
      latest.current.onDropDiscard(p.tile, at ?? new DOMRect(e.clientX - p.offX, e.clientY - p.offY, 0, 0));
    }
  };

  function onPointerMove(e: PointerEvent) {
    const p = press.current;
    if (!p || e.pointerId !== p.pointerId) return;
    if (!p.dragging) {
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < DRAG_THRESHOLD) return;
      p.dragging = true;
      sound.play('select');
    }
    e.preventDefault();
    const zone = zoneAt(e.clientX, e.clientY);
    const shownZone: DragZone = zone === 'table' && !latest.current.canDiscard ? 'hand' : zone;
    setGhost({ tile: p.tile, x: e.clientX - p.offX, y: e.clientY - p.offY, zone: shownZone });
    latest.current.onDragZone?.(shownZone);
    if (zone !== 'hand') return;
    const index = indexAt(p.tile, e.clientX, e.clientY);
    const { rest } = latest.current.arrangement;
    // The drawn tile, still apart, counts as sitting at the end of the row.
    const current = rest.includes(p.tile) ? rest.indexOf(p.tile) : rest.length;
    if (index !== null && index !== current) latest.current.onMove(p.tile, index);
  }
  function onPointerUp(e: PointerEvent) {
    if (press.current && e.pointerId === press.current.pointerId) finish(e);
  }
  function onPointerCancel(e: PointerEvent) {
    if (press.current && e.pointerId === press.current.pointerId) finish(null);
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (press.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = (e.target as Element).closest<HTMLElement>('[data-t]');
    if (!el || !rowRef.current?.contains(el)) return;
    const r = el.getBoundingClientRect();
    press.current = {
      tile: Number(el.dataset.t),
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offX: e.clientX - r.left,
      offY: e.clientY - r.top,
      dragging: false,
      detach: () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
      },
    };
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  };

  // Stop listening if the hand unmounts mid-drag.
  useLayoutEffect(
    () => () => {
      press.current?.detach();
      press.current = null;
    },
    [],
  );

  const dragged = ghost?.tile ?? null;
  const render = (t: TileId, i: number) => (
    <Tile
      key={t}
      tile={t}
      size="lg"
      selected={t === selected && t !== dragged}
      suggested={t === suggested && t !== selected && t !== dragged}
      className={t === dragged ? 'drag-source' : undefined}
      interactive
      onClick={
        canDiscard
          ? () => {
              if (!suppressClick.current) onTileClick(t);
            }
          : undefined
      }
      title={canDiscard ? (t === selected ? 'Click again (or drag to the table) to discard' : 'Click to select, drag to move') : 'Drag to rearrange'}
      style={{ '--i': i } as CSSProperties}
    />
  );

  return (
    <>
      <div
        ref={rowRef}
        className={`hand-row${dealing ? ' dealing' : ''}${ghost ? ' is-dragging' : ''}`}
        role="group"
        aria-label="Your hand"
        data-seat-tiles={0}
        onPointerDown={onPointerDown}
      >
        {rest.map(render)}
        {drawn !== null && <span className="drawn-gap">{render(drawn, rest.length)}</span>}
      </div>
      {ghost &&
        createPortal(
          <div className={`drag-ghost${ghost.zone === 'table' ? ' over-table' : ''}`} style={{ left: ghost.x, top: ghost.y }} aria-hidden>
            <Tile kind={kindOf(ghost.tile)} size="lg" />
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * When tiles change places, slide them from their old spot to the new one
 * (FLIP). Uses offsets, which ignore transforms such as the hover lift.
 * The `translate` property composes with those transforms instead of
 * replacing them.
 */
function useSlide(rowRef: React.RefObject<HTMLDivElement | null>, orderKey: string) {
  const last = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const now = new Map<string, { x: number; y: number }>();
    const animate = motionAllowed();
    for (const el of row.querySelectorAll<HTMLElement>('[data-t]')) {
      const id = el.dataset.t!;
      // .hand-row is position: relative, so it is every tile's offsetParent.
      const pos = { x: el.offsetLeft, y: el.offsetTop };
      now.set(id, pos);
      const before = last.current.get(id);
      if (!animate || !before) continue;
      const dx = before.x - pos.x;
      const dy = before.y - pos.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    last.current = now;
  }, [rowRef, orderKey]);
}
