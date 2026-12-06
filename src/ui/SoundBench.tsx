import { useState } from 'react';
import type { Cue } from './sound/cues';
import { sound, type Big, type BigOptions } from './sound/sound';

/** One sound in a sequence: `at` seconds in. */
type Step = [at: number, name: Big | Cue, o?: Omit<BigOptions, 'delay'>];

const PLAY: [string, Cue][] = [
  ['Draw', 'draw'],
  ['Discard', 'discard'],
  ['Chow', 'chow'],
  ['Pung', 'pung'],
  ['Kong', 'kong'],
  ['Flower', 'flower'],
  ['Claim prompt', 'prompt'],
  ['Shuffle', 'shuffle'],
];

const BIG: [string, Big, Omit<BigOptions, 'delay'>?][] = [
  ['Gong', 'gong'],
  ['Soft gong', 'gongSoft'],
  ['Temple bell', 'templeBell'],
  ['Dragon roar', 'roar'],
  ['Crimson roar', 'roarCrimson'],
  ['Thunder', 'thunder'],
  ['Deep impact', 'impact'],
  ['Ominous rumble', 'rumble'],
  ['String swell', 'swell', { length: 1.5 }],
  ['Phoenix cry', 'phoenix'],
  ['Choir', 'choir'],
  ['Whoosh (left to right)', 'whoosh', { length: 1.3, pan: -0.8, panTo: 0.8 }],
  ['Fire', 'fire'],
  ['Wind', 'wind', { length: 2.5 }],
  ['Power gathering', 'charge', { length: 1.2 }],
  ['Draw chime', 'chime'],
  ['Jade bells', 'jade'],
  ['Seal stamp', 'stamp'],
  ['Twinkle', 'twinkle'],
  ['Bells: you win', 'winMine'],
  ['Bells: limit hand', 'winLimit'],
  ['Bells: someone else wins', 'winOther'],
  ['Slide: you dealt in', 'dealtIn'],
  ['Bells: drawn hand', 'exhausted'],
];

/** The combinations the game plays, with their timings (at the normal pace). */
const MOMENTS: [string, Step[]][] = [
  ['You win', [[0, 'gong'], [0.12, 'winMine']]],
  ['Someone else wins', [[0, 'gongSoft'], [0.15, 'winOther']]],
  ['You dealt in', [[0, 'impact'], [0, 'rumble', { length: 2 }], [0.8, 'gongSoft'], [1.05, 'dealtIn']]],
  ['Self-drawn win', [[0, 'swell', { length: 0.55 }], [0.55, 'gong'], [0.67, 'winMine']]],
  ['Drawn hand', [[0, 'wind', { length: 1.5 }], [0.25, 'exhausted']]],
  ['Limit hand', [[0, 'gong'], [0.12, 'winLimit'], [0.2, 'choir', { length: 2.8 }]]],
];

const RIDICULOUS: [string, Step[]][] = [
  ['Pung: jade dragon', [[0, 'pung'], [0.15, 'whoosh', { length: 0.8, pan: -0.3, panTo: 0.3 }], [0.95, 'jade']]],
  ['Kong: Dragon’s Wrath', [[0, 'kong'], [0.2, 'charge', { length: 1.17 }], [0.58, 'roar', { length: 1.3 }], [1.37, 'thunder']]],
  ['Dragon’s Ascension (win)', [[0, 'whoosh', { length: 1.3, pan: -0.8, panTo: 0.8 }], [1.45, 'roar'], [1.45, 'gong'], [1.57, 'winMine'], [3.4, 'twinkle']]],
  ['Wrath of the Dragon (dealt in)', [[0, 'impact'], [0, 'rumble', { length: 2.4 }], [1.35, 'roarCrimson'], [1.45, 'fire'], [1.6, 'dealtIn'], [3.5, 'twinkle']]],
  ['Phoenix Rebirth (self-draw)', [[0, 'swell', { length: 1.53 }], [0.7, 'phoenix'], [1.53, 'gong'], [1.65, 'winMine'], [3.5, 'twinkle']]],
  ['The Silent Kingdom (drawn)', [[0, 'wind', { length: 2.7 }], [0.5, 'templeBell']]],
  ['New hand seal', [[0.45, 'stamp']]],
  ['Golden cloud draw', [[0, 'draw'], [0.15, 'chime']]],
];

const PLAY_CUES = new Set<string>(PLAY.map(([, c]) => c));

function run(steps: Step[]): void {
  for (const [at, name, o] of steps) {
    // The sounds of play go through `play`; the rest are big sounds.
    if (PLAY_CUES.has(name)) sound.play(name as Cue, at);
    else sound.fx(name as Big, { ...o, delay: at });
  }
}

/** Every sound, to try on its own (developer page). */
export function SoundBench() {
  // This page runs without the app, so its volume is its own and isn't saved.
  const [volume, setVolume] = useState(0.6);
  const changeVolume = (v: number) => {
    setVolume(v);
    sound.configure(true, v);
  };
  const group = (title: string, items: [string, () => void][]) => (
    <div className="sound-group">
      <h3>{title}</h3>
      <div className="sound-buttons">
        {items.map(([label, go]) => (
          <button key={label} className="btn small" onClick={go}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <section className="sound-bench">
      <h2>Sounds</h2>
      <div className="sound-controls">
        <label>
          Volume
          <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => changeVolume(+e.target.value)} aria-label="Test volume" />
          <span className="muted small">{Math.round(volume * 100)}%</span>
        </label>
        <button className="btn small" onClick={() => sound.hush()}>
          Stop big sounds
        </button>
        <span className="muted small">The effect buttons above play their sounds too. Gongs, thunder and roars are recordings (they load with the first sound).</span>
      </div>
      {group(
        'Play',
        PLAY.map(([label, cue]) => [label, () => sound.play(cue)]),
      )}
      {group(
        'Big sounds',
        BIG.map(([label, name, o]) => [label, () => sound.fx(name, o)]),
      )}
      {group(
        'End of hand (Normal, full animations)',
        MOMENTS.map(([label, steps]) => [label, () => run(steps)]),
      )}
      {group(
        'Ridiculous Mode',
        RIDICULOUS.map(([label, steps]) => [label, () => run(steps)]),
      )}
    </section>
  );
}
