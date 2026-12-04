import type { DiscardRecord, Meld, TileId } from '../../engine';
import { relationOf } from '../format';
import { Tile, type TileSize } from '../tiles/Tile';

/** A declared meld. Concealed kongs show their outer tiles face down. */
export function MeldView({ meld, size = 'sm' }: { meld: Meld; size?: TileSize }) {
  const title =
    meld.concealed
      ? 'Concealed kong'
      : meld.claimedFrom !== undefined
        ? `${meld.type} (claimed from ${relationOf(meld.claimedFrom)})`
        : meld.type;
  return (
    <span className="meld" title={title}>
      {meld.tiles.map((t, i) => (
        <Tile key={t} tile={t} size={size} hidden={meld.concealed && (i === 0 || i === 3)} />
      ))}
    </span>
  );
}

export function MeldList({ melds, bonus, size = 'sm' }: { melds: Meld[]; bonus: TileId[]; size?: TileSize }) {
  if (!melds.length && !bonus.length) return null;
  return (
    <div className="meld-list">
      {melds.map((m, i) => (
        <MeldView key={i} meld={m} size={size} />
      ))}
      {bonus.length > 0 && (
        <span className="bonus-tiles" title="Flowers and seasons">
          {bonus.map((t) => (
            <Tile key={t} tile={t} size="sm" />
          ))}
        </span>
      )}
    </div>
  );
}

/** A player's discards in order. Claimed tiles are faded; the latest one is highlighted. */
export function DiscardPond({ discards, latest, size = 'sm' }: { discards: DiscardRecord[]; latest: TileId | null; size?: TileSize }) {
  return (
    <div className="pond">
      {discards.map((d) => (
        <Tile
          key={d.tile}
          tile={d.tile}
          size={size}
          dim={d.claimedBy !== undefined}
          highlight={d.tile === latest && d.claimedBy === undefined}
          title={d.claimedBy !== undefined ? `Claimed by ${relationOf(d.claimedBy)}` : undefined}
        />
      ))}
    </div>
  );
}
