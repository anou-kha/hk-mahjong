import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { motionAllowed } from '../motion/motion';
import { XIANGYUN } from './cloud';
import { H, W, hall, motes, pagoda, pine, ridge, stars } from './scenery';

/*
 * The scene behind everything: karst mountains fading into mist, a pagoda and
 * a hall on the ridges, drifting clouds, and a low sun (or the moon at night).
 * Each layer is its own element so parallax and drifting only move composited
 * layers; nothing here repaints while you play.
 */

const far = ridge({ seed: 11, base: 640, peaks: 13, height: [140, 330], width: [34, 70], roughness: 2 });
const mid = ridge({ seed: 29, base: 735, peaks: 9, height: [90, 250], width: [44, 90], avoid: [560, 1040, 0.55] });
const near = ridge({ seed: 47, base: 860, peaks: 7, height: [40, 150], width: [70, 140], avoid: [420, 1180, 0.25], edgeLift: 260 });

// Buildings sit on real peak tops so they never float.
const pagodaPeak = mid.peaks.filter((p) => p.x > 1080 && p.x < 1450).sort((a, b) => b.h - a.h)[0] ?? mid.peaks[mid.peaks.length - 2];
const hallPeak = far.peaks.filter((p) => p.x > 150 && p.x < 560).sort((a, b) => b.h - a.h)[0] ?? far.peaks[2];
const PAGODA = pagoda(pagodaPeak.x, mid.yAt(pagodaPeak.x) + 4, 1.05);
const HALL = hall(hallPeak.x, far.yAt(hallPeak.x) + 3, 0.55);
const PINES = [
  pine(70, near.yAt(70) + 6, 1.5, 3),
  pine(150, near.yAt(150) + 6, 1.1, 5),
  pine(1480, near.yAt(1480) + 6, 1.35, 7),
  pine(1545, near.yAt(1545) + 6, 1.0, 9),
].join(' ');

const STARS = stars();
const MOTES = motes();

const CLOUDS: { x: number; y: number; s: number; flip?: boolean }[] = [
  { x: 120, y: 250, s: 1.6 },
  { x: 700, y: 170, s: 1.2, flip: true },
  { x: 1240, y: 330, s: 1.9 },
  { x: 420, y: 470, s: 1.3, flip: true },
];

function Layer({ depth, className, children, drift }: { depth: number; className?: string; children: React.ReactNode; drift?: string }) {
  return (
    <div className={`ls-layer${className ? ` ${className}` : ''}`} style={{ '--depth': depth } as CSSProperties}>
      <div className={drift ? `ls-drift ${drift}` : 'ls-drift'}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          {children}
        </svg>
      </div>
    </div>
  );
}

const Scene = memo(function Scene() {
  return (
    <>
      <Layer depth={1} className="ls-stars">
        {STARS.map((st, i) => (
          <circle key={i} cx={st.x} cy={st.y} r={st.r} opacity={st.o} />
        ))}
      </Layer>

      <Layer depth={2} className="ls-sun">
        <defs>
          <radialGradient id="ls-sun-glow">
            <stop offset="0" style={{ stopColor: 'var(--sun)', stopOpacity: 0.55 }} />
            <stop offset="1" style={{ stopColor: 'var(--sun)', stopOpacity: 0 }} />
          </radialGradient>
        </defs>
        <circle cx={1170} cy={250} r={190} fill="url(#ls-sun-glow)" />
        <circle cx={1170} cy={250} r={62} style={{ fill: 'var(--sun)', opacity: 'var(--sun-opacity)' }} />
      </Layer>

      <Layer depth={4}>
        <defs>
          <linearGradient id="ls-far" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.35" style={{ stopColor: 'var(--ridge-far)' }} />
            <stop offset="0.78" style={{ stopColor: 'var(--mist)' }} />
          </linearGradient>
        </defs>
        <path d={far.path} fill="url(#ls-far)" />
        <path d={HALL} style={{ fill: 'var(--ridge-far)' }} />
      </Layer>

      <div className="ls-layer ls-mist-band" style={{ '--depth': 6 } as CSSProperties} aria-hidden="true">
        <div className="ls-drift drift-slow" />
      </div>

      <Layer depth={8}>
        <defs>
          <linearGradient id="ls-mid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.5" style={{ stopColor: 'var(--ridge-mid)' }} />
            <stop offset="0.86" style={{ stopColor: 'var(--mist)' }} />
          </linearGradient>
        </defs>
        <path d={mid.path} fill="url(#ls-mid)" />
        <path d={PAGODA} style={{ fill: 'var(--ridge-mid)' }} />
      </Layer>

      <Layer depth={10} drift="drift-clouds" className="ls-clouds">
        {CLOUDS.map((c, i) => (
          <g
            key={i}
            transform={`translate(${c.x} ${c.y}) scale(${c.flip ? -c.s : c.s} ${c.s})`}
            fill="none"
            strokeWidth={1.5 / c.s}
            strokeLinecap="round"
            style={{ stroke: 'var(--cloud-line)' }}
          >
            <path d={XIANGYUN.outline} style={{ fill: 'var(--cloud-fill)' }} />
            <path d={XIANGYUN.curls} />
            <path d={XIANGYUN.tail} />
            <path d={XIANGYUN.tail2} />
          </g>
        ))}
      </Layer>

      <Layer depth={14}>
        <defs>
          <linearGradient id="ls-near" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.6" style={{ stopColor: 'var(--ridge-near)' }} />
            <stop offset="1" style={{ stopColor: 'var(--mist)' }} />
          </linearGradient>
        </defs>
        <path d={near.path} fill="url(#ls-near)" />
        <path d={PINES} style={{ fill: 'var(--ridge-front)' }} />
      </Layer>

      <div className="ls-layer ls-mist-low" aria-hidden="true" />

      {/* Gold motes drifting up through the scene. */}
      <div className="ls-motes" aria-hidden="true">
        {MOTES.map((m, i) => (
          <span
            key={i}
            style={{ left: m.left + '%', top: m.top + '%', width: m.size, height: m.size, animationDelay: m.delay + 's', animationDuration: m.duration + 's' }}
          />
        ))}
      </div>
    </>
  );
});

/** The landscape, with a gentle parallax that follows the mouse (desktop only). */
export function Landscape() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let raf = 0;
    let x = 0;
    let y = 0;
    const onMove = (e: PointerEvent) => {
      x = (e.clientX / window.innerWidth) * 2 - 1;
      y = (e.clientY / window.innerHeight) * 2 - 1;
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          const on = motionAllowed();
          el.style.setProperty('--px', on ? x.toFixed(3) : '0');
          el.style.setProperty('--py', on ? y.toFixed(3) : '0');
        });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="landscape" ref={ref} aria-hidden="true">
      <Scene />
    </div>
  );
}
