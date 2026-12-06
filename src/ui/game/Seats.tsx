import type { ReactNode } from 'react';
import type { OpponentView } from '../../engine';
import { formatPoints, WIND_CHARS, WIND_NAMES } from '../format';
import { useCountUp } from '../motion/motion';
import { Tile } from '../tiles/Tile';
import { MeldList } from './TileGroups';

interface SeatHeaderProps {
  player: OpponentView;
  label: string;
  isDealer: boolean;
  active: boolean;
  status?: ReactNode;
}

export function SeatHeader({ player, label, isDealer, active, status }: SeatHeaderProps) {
  return (
    <div className={`seat-header${active ? ' active' : ''}`}>
      <span className="wind-badge" title={`${WIND_NAMES[player.seatWind]} seat`}>
        {WIND_CHARS[player.seatWind]}
      </span>
      <span className="seat-name">{label}</span>
      {isDealer && (
        <span className="dealer-badge" title="Dealer (莊)">
          Dealer
        </span>
      )}
      <span className="seat-status">{status}</span>
      <SeatScore score={player.score} />
    </div>
  );
}

/** A seat's running score; it counts to its new value when a hand is settled. */
function SeatScore({ score }: { score: number }) {
  const shown = Math.round(useCountUp(score, 1100, score));
  const moving = shown !== score;
  return <span className={`seat-score${shown < 0 ? ' neg' : ''}${moving ? ' counting' : ''}`}>{formatPoints(shown)}</span>;
}

interface OpponentPanelProps {
  player: OpponentView;
  label: string;
  isDealer: boolean;
  active: boolean;
  thinking: boolean;
  /** Top is a horizontal strip (Across); left/right are vertical columns. */
  position: 'top' | 'left' | 'right';
}

/** An opponent's hand: face-down tiles (revealed after the hand), melds and flowers. */
export function OpponentPanel({ player, label, isDealer, active, thinking, position }: OpponentPanelProps) {
  const orientation = position === 'top' ? 'top' : 'side';
  return (
    <section
      className={`panel opponent ${orientation} at-${position}${active ? ' active' : ''}`}
      aria-label={`${label} player`}
      data-seat={player.seat}
    >
      <SeatHeader player={player} label={label} isDealer={isDealer} active={active} status={thinking ? 'thinking…' : null} />
      <div className="opponent-tiles">
        {/* On small screens the face-down tiles collapse into this count. */}
        {!player.concealed && (
          <span className="tile-count" aria-hidden>
            {player.concealedCount} tiles
          </span>
        )}
        <div
          className={`concealed-row${player.concealed ? '' : ' hidden-tiles'}`}
          aria-label={`${player.concealedCount} tiles in hand`}
          data-seat-tiles={player.seat}
        >
          {player.concealed
            ? [...player.concealed].sort((a, b) => a - b).map((t) => <Tile key={t} tile={t} size="sm" />)
            : Array.from({ length: player.concealedCount }, (_, i) => <Tile key={i} hidden size="xs" />)}
        </div>
        <MeldList melds={player.melds} bonus={player.bonus} size="sm" />
      </div>
    </section>
  );
}
