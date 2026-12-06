import { FxStage } from './fx/FxLayer';
import { cloudArrival, jadeImpact, jadeResonance, lightning, sealStamp, trail } from './fx/ridiculous';
import { CONFETTI, centre, fx, GOLD } from './fx/stage';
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
  return (
    <div className="gallery">
      <FxStage />
      <EffectsBench />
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

/** Try each effect on its own (developer page). */
function EffectsBench() {
  const target = () => document.querySelector('.fx-bench .tile')!;
  const effects: [string, () => void][] = [
    [
      'Sparks + confetti',
      () => {
        const at = centre(target());
        fx.ring(at, { colour: 'var(--gold-300)', size: 160 });
        fx.burst(at, { count: 30, shape: 'spark', colours: GOLD, speed: [140, 320], life: [0.4, 0.9], size: [1.5, 2.8], drag: 0.04 });
        fx.burst(
          { x: innerWidth / 2, y: -10 },
          { count: 80, shape: 'paper', colours: CONFETTI, speed: [60, 220], angle: Math.PI / 2, spread: 0.9, life: [1.8, 2.8], size: [6, 10], gravity: 260, drag: 0.5, sway: 40, area: { w: innerWidth, h: 10 }, stagger: 500 },
        );
      },
    ],
    ['Golden cloud draw', () => cloudArrival(target())],
    ['Jade shockwave', () => jadeImpact(target(), 0)],
    ['Jade resonance', () => jadeResonance(target())],
    ['Lightning', () => lightning(target())],
    ['New hand seal', () => sealStamp({ wind: 0, hand: 3, newRound: false })],
    ['Gold trail', () => trail({ x: 60, y: 300 }, centre(target()), { count: 14, duration: 500 })],
  ];
  return (
    <div className="fx-bench">
      <Tile kind={31} size="lg" />
      {effects.map(([name, run]) => (
        <button key={name} className="btn small" onClick={run}>
          {name}
        </button>
      ))}
    </div>
  );
}
