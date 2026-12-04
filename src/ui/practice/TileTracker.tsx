import { useMemo } from 'react';
import { kindName, kindOf, visibleCounts, type PlayerView } from '../../engine';
import { Tile } from '../tiles/Tile';

const ROWS: { label: string; kinds: number[] }[] = [
  { label: 'Characters', kinds: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
  { label: 'Dots', kinds: [9, 10, 11, 12, 13, 14, 15, 16, 17] },
  { label: 'Bamboo', kinds: [18, 19, 20, 21, 22, 23, 24, 25, 26] },
  { label: 'Honours', kinds: [27, 28, 29, 30, 31, 32, 33] },
];

/**
 * How many copies of each tile you haven't seen: 4 minus those in your hand,
 * in any meld, or in the discards. Bonus tiles are listed as out or not.
 */
export function TileTracker({ view }: { view: PlayerView }) {
  const unseen = useMemo(() => visibleCounts(view).map((v) => 4 - v), [view]);
  const bonusOut = new Set(view.players.flatMap((p) => p.bonus.map(kindOf)));
  const totalUnseen = unseen.reduce((a, b) => a + b, 0);
  return (
    <div className="tracker">
      <p className="muted small tracker-intro">
        Unseen copies of each tile ({totalUnseen} in total): not in your hand, a meld or the discards.
      </p>
      {ROWS.map((row) => (
        <div key={row.label} className="tracker-row" role="list" aria-label={row.label}>
          {row.kinds.map((k) => (
            <div
              key={k}
              className={`tracker-cell u${unseen[k]}`}
              role="listitem"
              title={`${kindName(k)}: ${unseen[k]} unseen`}
              aria-label={`${kindName(k)}: ${unseen[k]} unseen`}
            >
              <Tile kind={k} size="xs" dim={unseen[k] === 0} />
              <span className="tracker-count">{unseen[k]}</span>
            </div>
          ))}
        </div>
      ))}
      <div className="tracker-row bonus" aria-label="Flowers and seasons">
        {[34, 35, 36, 37, 38, 39, 40, 41].map((k) => (
          <div key={k} className="tracker-cell" title={`${kindName(k)}: ${bonusOut.has(k) ? 'drawn' : 'not drawn yet'}`}>
            <Tile kind={k} size="xs" dim={bonusOut.has(k)} />
          </div>
        ))}
      </div>
    </div>
  );
}
