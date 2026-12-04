import { useEffect, useRef } from 'react';
import { motionAllowed } from './motion';

/** Tile colours: dots blue, bamboo green, character red, gold, ivory. */
const COLOURS = ['#c42b2b', '#17794a', '#1d4f91', '#e3ad52', '#fffdf7', '#2f6fdb'];

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  colour: string;
  /** A few pieces are little mahjong tiles: ivory with a coloured stripe. */
  tile: boolean;
  stripe: string;
}

/** A short burst of confetti from the top of the screen. Renders nothing when motion is off. */
export function Confetti({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !motionAllowed()) {
      onDone();
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    const pieces: Piece[] = Array.from({ length: 160 }, (_, i) => {
      const fromLeft = i % 2 === 0;
      const tile = i % 9 === 0;
      return {
        x: fromLeft ? w * 0.2 : w * 0.8,
        y: h * 0.35,
        vx: (fromLeft ? 1 : -1) * (2 + Math.random() * 7) + (Math.random() - 0.5) * 3,
        vy: -9 - Math.random() * 9,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        w: tile ? 12 : 6 + Math.random() * 6,
        h: tile ? 16 : 4 + Math.random() * 6,
        colour: COLOURS[i % COLOURS.length],
        tile,
        stripe: COLOURS[(i / 9) % 3 | 0],
      };
    });

    const start = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const t = now - start;
      ctx.clearRect(0, 0, w, h);
      const fade = t > 2200 ? Math.max(0, 1 - (t - 2200) / 600) : 1;
      for (const p of pieces) {
        p.vy += 0.32;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.tile) {
          ctx.fillStyle = '#fffdf7';
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.fillStyle = p.stripe;
          ctx.fillRect(-p.w / 2 + 3, -p.h / 2 + 4, p.w - 6, p.h - 8);
        } else {
          ctx.fillStyle = p.colour;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      if (t < 2800) raf = requestAnimationFrame(frame);
      else onDone();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);

  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}
