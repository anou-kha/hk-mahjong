import { kindOf, type OpponentView, type TileId } from '../../engine';
import { formatPoints, WIND_CHARS, WIND_NAMES } from '../format';
import { Tile } from '../tiles/Tile';
import { MeldList } from './TileGroups';

interface SeatHeaderProps {
  player: OpponentView;
  label: string;
  isDealer: boolean;
  active: boolean;
  status?: string | null;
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
      <span className={`seat-score${player.score < 0 ? ' neg' : ''}`}>{formatPoints(player.score)}</span>
    </div>
  );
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
    <section className={`panel opponent ${orientation} at-${position}${active ? ' active' : ''}`} aria-label={`${label} player`}>
      <SeatHeader player={player} label={label} isDealer={isDealer} active={active} status={thinking ? 'thinking…' : null} />
      <div className="opponent-tiles">
        <div className="concealed-row" aria-label={`${player.concealedCount} tiles in hand`} data-seat-tiles={player.seat}>
          {player.concealed
            ? [...player.concealed].sort((a, b) => a - b).map((t) => <Tile key={t} tile={t} size="sm" />)
            : Array.from({ length: player.concealedCount }, (_, i) => <Tile key={i} hidden size="xs" />)}
        </div>
        <MeldList melds={player.melds} bonus={player.bonus} size="sm" />
      </div>
    </section>
  );
}

interface HandRowProps {
  concealed: TileId[];
  drawn: TileId | null;
  selected: TileId | null;
  canDiscard: boolean;
  onTileClick: (tile: TileId) => void;
  highlight?: TileId | null;
  /** Tile recommended by the hint. */
  suggested?: TileId | null;
  /** Just dealt: tiles cascade in. */
  dealing?: boolean;
}

/** The human's concealed tiles, sorted, with the freshly drawn tile set apart. */
export function HandRow({ concealed, drawn, selected, canDiscard, onTileClick, highlight, suggested, dealing }: HandRowProps) {
  const rest = concealed.filter((t) => t !== drawn).sort((a, b) => kindOf(a) - kindOf(b) || a - b);
  const render = (t: TileId, i: number) => (
    <Tile
      key={t}
      tile={t}
      size="lg"
      selected={t === selected}
      highlight={t === highlight}
      suggested={t === suggested && t !== selected}
      onClick={canDiscard ? () => onTileClick(t) : undefined}
      title={canDiscard ? (t === selected ? 'Click again to discard' : 'Click to select') : undefined}
      style={{ '--i': i } as React.CSSProperties}
    />
  );
  return (
    <div className={`hand-row${dealing ? ' dealing' : ''}`} role="group" aria-label="Your hand" data-seat-tiles={0}>
      {rest.map(render)}
      {drawn !== null && concealed.includes(drawn) && <span className="drawn-gap">{render(drawn, rest.length)}</span>}
    </div>
  );
}
