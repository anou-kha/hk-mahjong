import { useLayoutEffect, useRef } from 'react';
import type { PlayerView, TileId } from '../../engine';
import { flyIn } from '../motion/flight';
import { relationOf, WIND_CHARS, WIND_NAMES } from '../format';
import { DiscardPond } from './TileGroups';

interface DiscardTableProps {
  view: PlayerView;
  latestDiscard: TileId | null;
  /** Seat whose turn it is (null when none). */
  activeSeat: number | null;
  /** A tile is being dragged: 'ready' to drop here, or 'over' the table now. */
  drop?: 'ready' | 'over' | null;
}

/** Each seat's pond sits on its own side, pinwheel-style, like a real table. */
const AREA: Record<string, string> = { You: 'bottom', Right: 'right', Across: 'top', Left: 'left' };
/** Discards after which a pond shrinks its tiles (top/bottom ponds are shorter). */
const DENSE_AFTER: Record<string, number> = { top: 20, bottom: 20, left: 24, right: 24 };

/**
 * The shared table: every player's discards in one place, around a centre
 * showing the round, the wall and whose turn it is.
 */
export function DiscardTable({ view, latestDiscard, activeSeat, drop }: DiscardTableProps) {
  const total = 144 - 53 - view.settings.reservedTiles;
  const ref = useRef<HTMLElement>(null);

  // A new discard flies in from the player who threw it.
  useLayoutEffect(() => {
    if (latestDiscard === null) return;
    const owner = view.players.find((p) => p.discards.some((d) => d.tile === latestDiscard));
    const el = ref.current?.querySelector(`[data-t="${latestDiscard}"]`);
    if (owner && el) flyIn(el, latestDiscard, owner.seat);
    // Deliberately keyed on the latest discard only.
  }, [latestDiscard]);

  const low = view.phase === 'playing' && view.wallRemaining <= 10;
  return (
    <section className={`table${drop ? ` drop-${drop}` : ''}`} aria-label="Discards" ref={ref} data-drop-label="Drop to discard">
      {view.players.map((p) => {
        const rel = relationOf(p.seat, view.seat);
        return (
          <div
            key={p.seat}
            className={`pond-area ${AREA[rel]}${activeSeat === p.seat ? ' active' : ''}${p.discards.length > DENSE_AFTER[AREA[rel]] ? ' dense' : ''}`}
          >
            <div className="pond-label">
              <span lang="zh" className="zh">
                {WIND_CHARS[p.seatWind]}
              </span>{' '}
              {rel === 'You' ? 'Your discards' : p.name}
              {activeSeat === p.seat && <span className="turn-dot" title="Their turn" />}
            </div>
            <DiscardPond discards={p.discards} latest={latestDiscard} size="md" />
          </div>
        );
      })}
      <div className="table-center" aria-label="Round information">
        <span className="round-wind" lang="zh" title={`${WIND_NAMES[view.prevailingWind]} round`}>
          {WIND_CHARS[view.prevailingWind]}
        </span>
        <div className="round-name">{WIND_NAMES[view.prevailingWind]} round</div>
        <div className="muted small">
          Hand {view.handNumber} · Dealer: {view.players[view.dealer].name}
        </div>
        <div className={`wall-meter${low ? ' low' : ''}`} title="Tiles left in the wall">
          <div className="wall-meter-label">
            <span>{low ? 'Last tiles!' : 'Wall'}</span>
            <strong>{view.wallRemaining}</strong>
          </div>
          <div className="meter">
            <div className="meter-fill" style={{ width: `${Math.min(100, (view.wallRemaining / total) * 100)}%` }} />
          </div>
        </div>
      </div>
    </section>
  );
}
