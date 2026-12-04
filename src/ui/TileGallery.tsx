import { useState } from 'react';
import { Confetti } from './motion/Confetti';
import { Tile, type TileSize } from './tiles/Tile';

/** Developer page (open with #tiles): every tile face at every size. */
export function TileGallery() {
  const groups: [string, number[]][] = [
    ['Characters', [0, 1, 2, 3, 4, 5, 6, 7, 8]],
    ['Dots', [9, 10, 11, 12, 13, 14, 15, 16, 17]],
    ['Bamboo', [18, 19, 20, 21, 22, 23, 24, 25, 26]],
    ['Honours', [27, 28, 29, 30, 31, 32, 33]],
    ['Flowers & seasons', [34, 35, 36, 37, 38, 39, 40, 41]],
  ];
  const sizes: TileSize[] = ['lg', 'md', 'sm'];
  const [confetti, setConfetti] = useState(false);
  return (
    <div className="gallery">
      <button className="btn" onClick={() => setConfetti(true)}>
        Test confetti
      </button>
      {confetti && <Confetti onDone={() => setConfetti(false)} />}
      {groups.map(([name, kinds]) => (
        <section key={name}>
          <h2>{name}</h2>
          {sizes.map((size) => (
            <div key={size} className="tile-row" style={{ marginBottom: 6 }}>
              {kinds.map((k) => (
                <Tile key={k} kind={k} size={size} />
              ))}
            </div>
          ))}
        </section>
      ))}
      <h2>States</h2>
      <div className="tile-row">
        <Tile hidden size="lg" />
        <Tile kind={13} size="lg" selected onClick={() => {}} />
        <Tile kind={13} size="lg" highlight />
        <Tile kind={13} size="lg" dim />
        <Tile hidden size="xs" />
        <Tile kind={31} size="xs" />
      </div>
    </div>
  );
}
