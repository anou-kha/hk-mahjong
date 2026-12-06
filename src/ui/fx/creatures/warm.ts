/**
 * The first time a creature is drawn the browser spends 100-200 ms setting up
 * (shaders for its gradients and paths), which would stall the opening of a
 * big moment. Drawing each one once, small, on a scratch canvas while the game
 * is idle takes that hit where nobody sees it.
 */

import { CRIMSON_DRAGON, DragonActor, GOLD_DRAGON, JADE_DRAGON, orbit } from './dragon';
import { drawPhoenix } from './phoenix';

let warmed = false;

export function warmCreatures(): void {
  if (warmed) return;
  warmed = true;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const stage = { front: ctx, back: ctx };
  for (const palette of [GOLD_DRAGON, JADE_DRAGON, CRIMSON_DRAGON]) {
    const dragon = new DragonActor({
      path: orbit({ cx: 48, cy: 48, rx: 30, ry: 20, angle: 0, at: 0, speed: 0.004 }),
      duration: 1000,
      u: 0.3,
      palette,
      segments: 30,
      spacing: 20,
      behind: 'canvas',
      jaw: () => 1,
    });
    ctx.save();
    dragon.draw(600, stage);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(48, 48);
  drawPhoenix(ctx, { u: 0.3, open: 0.6, t: 0 });
  ctx.restore();
  // Make the browser actually rasterise it now.
  ctx.getImageData(0, 0, 1, 1);
}

/** Warm the creatures the next time the browser is idle. */
export function warmCreaturesSoon(): () => void {
  if (warmed) return () => {};
  if ('requestIdleCallback' in window) {
    const id = requestIdleCallback(warmCreatures, { timeout: 4000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(warmCreatures, 1500);
  return () => clearTimeout(id);
}
