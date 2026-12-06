import type { Finale } from './cues';
import { fx } from './stage';

/** The banner's sounds: a gong and bells if you won, a sorry slide if you dealt in. */
export function winSounds(f: Extract<Finale, { kind: 'win' }>, ridiculous = false): void {
  if (f.youWon) {
    fx.sfx('gong');
    fx.sfx(f.limit ? 'winLimit' : 'winMine', 120);
  } else if (f.dealtIn) {
    if (!ridiculous) fx.sfx('gongSoft');
    fx.sfx('dealtIn', 250);
  } else {
    fx.sfx('gongSoft');
    fx.sfx('winOther', 150);
  }
  // A limit hand is the rare event: a choir, whoever won it.
  if (f.limit) fx.sfx('choir', 200, { length: 2.8 });
}
