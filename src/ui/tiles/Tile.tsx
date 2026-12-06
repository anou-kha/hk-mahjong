import { createContext, useContext, type CSSProperties } from 'react';
import { kindName, kindOf, type TileId, type TileKind } from '../../engine';
import { TileSvg } from './TileFace';

export type TileSize = 'xs' | 'sm' | 'md' | 'lg';

/** Whether to draw corner index labels (from the app config). */
export const TileLabelContext = createContext(true);

interface TileProps {
  /** A tile id or a kind; omit both (or pass hidden) for a face-down tile. */
  tile?: TileId;
  kind?: TileKind;
  hidden?: boolean;
  size?: TileSize;
  selected?: boolean;
  /** Subtle emphasis, e.g. the latest discard or the winning tile. */
  highlight?: boolean;
  /** Recommended by a hint. */
  suggested?: boolean;
  /** Marked as a poor choice (hand review). */
  flagged?: boolean;
  dim?: boolean;
  onClick?: () => void;
  title?: string;
  style?: CSSProperties;
  className?: string;
}

export function Tile({ tile, kind, hidden, size = 'md', selected, highlight, suggested, flagged, dim, onClick, title, style, className }: TileProps) {
  const showLabel = useContext(TileLabelContext);
  const k = hidden ? null : (kind ?? (tile !== undefined && tile >= 0 ? kindOf(tile) : null));
  const name = k === null ? 'Hidden tile' : kindName(k);
  const cls = ['tile', `tile-${size}`, selected && 'selected', highlight && 'highlight', suggested && 'suggested', flagged && 'flagged', dim && 'dim', onClick && 'clickable', className]
    .filter(Boolean)
    .join(' ');
  const svg = <TileSvg kind={k} showLabel={showLabel} />;
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} title={title ?? name} aria-label={name} aria-pressed={selected} data-k={k ?? undefined} data-t={tile} style={style}>
        {svg}
      </button>
    );
  }
  return (
    <span className={cls} title={title ?? name} role="img" aria-label={name} data-k={k ?? undefined} data-t={tile} style={style}>
      {svg}
    </span>
  );
}
