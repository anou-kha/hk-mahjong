import { DragonActor, GOLD_DRAGON, orbit } from './fx/creatures/dragon';
import { PhoenixActor } from './fx/creatures/phoenix';
import { FxStage } from './fx/FxLayer';
import { cloudArrival, jadeImpact, jadeResonance, lightning, sealStamp, trail } from './fx/ridiculous';
import { kongWrath, pungDragon, springOfSeasons } from './fx/sequences';
import { CONFETTI, centre, fx, GOLD } from './fx/stage';
import { SoundBench } from './SoundBench';
import { Tile, type TileSize } from './tiles/Tile';

/** Developer page (open with #tiles): the effects, the sounds, and every tile face at every size. */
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
      <SoundBench />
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
    ['Pung dragon', () => pungDragon(target())],
    // The first four tiles of a gallery row stand in for a kong.
    [
      'Kong wrath',
      () => {
        const row = document.querySelectorAll('.gallery .tile-row')[2];
        const set = document.createElement('div');
        set.style.cssText = 'display:inline-flex;gap:2px';
        [...row.querySelectorAll('.tile')].slice(0, 4).forEach((t) => set.append(t.cloneNode(true)));
        target().parentElement!.append(set);
        kongWrath(set);
        setTimeout(() => set.remove(), 2500);
      },
    ],
    ['Spring flower', () => springOfSeasons(target())],
    ['New hand seal', () => sealStamp({ wind: 0, hand: 3, newRound: false })],
    [
      'Dragon',
      () =>
        fx.theatre.add(
          new DragonActor({
            path: orbit({ cx: innerWidth / 2, cy: innerHeight / 2, rx: innerWidth * 0.32, ry: innerHeight * 0.3, angle: Math.PI, at: 0, speed: 0.0024 }),
            duration: 3200,
            u: 2.2,
            palette: GOLD_DRAGON,
            spacing: 9,
            behind: 'fade',
            jaw: (t) => (t > 1600 && t < 2600 ? 1 : 0),
          }),
        ),
    ],
    [
      'Phoenix',
      () =>
        fx.theatre.add(
          new PhoenixActor({
            duration: 3000,
            u: 2,
            at: () => ({ x: innerWidth * 0.62, y: innerHeight * 0.42, scale: 1 }),
            open: (t) => Math.min(1, t / 700),
          }),
        ),
    ],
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
