/**
 * SVG tile faces. Everything is drawn in a 60x80 box: a 76px-high face plus a
 * 4px "edge" strip at the bottom. Dots and bamboo are drawn geometrically;
 * characters, winds, dragons and bonus tiles use large CJK glyphs.
 */

import { memo, type ReactNode } from 'react';
import { bonusNumber, isFlower, rankOf, suitOf, type TileKind } from '../../engine';

const BLUE = '#1d4f91';
const GREEN = '#17794a';
const RED = '#c42b2b';
const INK = '#1b2430';
const FACE = '#fffdf7';
const FLOWER = '#b0245c';
const SEASON = '#bf4a0f';
/** Corner index ink: dark enough to read at small tile sizes. */
const LABEL = '#1f2937';

const CJK = "'Microsoft JhengHei', 'PingFang TC', 'Noto Sans TC', 'Hiragino Sans', 'Microsoft YaHei', sans-serif";
const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_CHARS = ['東', '南', '西', '北'];
const WIND_LABELS = ['E', 'S', 'W', 'N'];
const FLOWER_CHARS = ['梅', '蘭', '菊', '竹'];
const SEASON_CHARS = ['春', '夏', '秋', '冬'];

function Glyph({ ch, y, size, color, weight = 700 }: { ch: string; y: number; size: number; color: string; weight?: number }) {
  return (
    <text
      x={30}
      y={y}
      fontSize={size}
      fontFamily={CJK}
      fontWeight={weight}
      fill={color}
      textAnchor="middle"
      dominantBaseline="central"
    >
      {ch}
    </text>
  );
}

// --- Dots -------------------------------------------------------------------

type DotSpec = [cx: number, cy: number, r: number, color: string];

const DOT_LAYOUTS: Record<number, DotSpec[]> = {
  2: [
    [30, 21, 10, GREEN],
    [30, 55, 10, BLUE],
  ],
  3: [
    [15, 17, 9, BLUE],
    [30, 38, 9, RED],
    [45, 59, 9, GREEN],
  ],
  4: [
    [18, 22, 9, BLUE],
    [42, 22, 9, GREEN],
    [18, 54, 9, GREEN],
    [42, 54, 9, BLUE],
  ],
  5: [
    [16, 18, 8, BLUE],
    [44, 18, 8, GREEN],
    [30, 38, 8, RED],
    [16, 58, 8, GREEN],
    [44, 58, 8, BLUE],
  ],
  6: [19, 41].flatMap((x) => [
    [x, 15, 8, GREEN] as DotSpec,
    [x, 38, 8, RED] as DotSpec,
    [x, 61, 8, RED] as DotSpec,
  ]),
  7: [
    [13, 11, 6.5, GREEN],
    [30, 20, 6.5, GREEN],
    [47, 29, 6.5, GREEN],
    [19, 48, 7, RED],
    [41, 48, 7, RED],
    [19, 64, 7, RED],
    [41, 64, 7, RED],
  ],
  8: [19, 41].flatMap((x) => [11, 29, 47, 65].map((y) => [x, y, 7.5, BLUE] as DotSpec)),
  9: [15, 38, 61].flatMap((y, row) => [14, 30, 46].map((x) => [x, y, 7, [BLUE, RED, GREEN][row]] as DotSpec)),
};

function Dot({ cx, cy, r, color }: { cx: number; cy: number; r: number; color: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.5} fill={FACE} />
      <circle cx={cx} cy={cy} r={r * 0.28} fill={color} />
    </g>
  );
}

function Dots({ n }: { n: number }) {
  if (n === 1) {
    return (
      <g>
        <circle cx={30} cy={38} r={19} fill={BLUE} />
        <circle cx={30} cy={38} r={15} fill={FACE} />
        <circle cx={30} cy={38} r={11} fill={RED} />
        <circle cx={30} cy={38} r={6} fill={FACE} />
        <circle cx={30} cy={38} r={3} fill={GREEN} />
      </g>
    );
  }
  return (
    <g>
      {DOT_LAYOUTS[n].map(([cx, cy, r, color], i) => (
        <Dot key={i} cx={cx} cy={cy} r={r} color={color} />
      ))}
    </g>
  );
}

// --- Bamboo -----------------------------------------------------------------

type StickSpec = [cx: number, cy: number, h: number, color: string];

const STICK_LAYOUTS: Record<number, StickSpec[]> = {
  2: [
    [30, 21, 27, GREEN],
    [30, 55, 27, BLUE],
  ],
  3: [
    [30, 21, 27, BLUE],
    [19, 55, 27, GREEN],
    [41, 55, 27, GREEN],
  ],
  4: [
    [19, 21, 27, BLUE],
    [41, 21, 27, GREEN],
    [19, 55, 27, GREEN],
    [41, 55, 27, BLUE],
  ],
  5: [
    [15, 21, 27, GREEN],
    [45, 21, 27, BLUE],
    [30, 38, 27, RED],
    [15, 55, 27, BLUE],
    [45, 55, 27, GREEN],
  ],
  6: [21, 55].flatMap((y) => [15, 30, 45].map((x) => [x, y, 27, y < 38 ? BLUE : GREEN] as StickSpec)),
  7: [
    [30, 12, 19, RED],
    ...[38, 63].flatMap((y) => [15, 30, 45].map((x) => [x, y, 21, GREEN] as StickSpec)),
  ],
  8: [21, 55].flatMap((y) => [11, 23.5, 36.5, 49].map((x) => [x, y, 27, x < 30 ? GREEN : BLUE] as StickSpec)),
  9: [13, 38, 63].flatMap((y) => [15, 30, 45].map((x) => [x, y, 21, x === 30 ? RED : x < 30 ? GREEN : BLUE] as StickSpec)),
};

function Stick({ cx, cy, h, color }: { cx: number; cy: number; h: number; color: string }) {
  const w = 7.4;
  return (
    <g>
      <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={w / 2} fill={color} />
      <rect x={cx - w / 2 - 0.8} y={cy - 1.1} width={w + 1.6} height={2.2} rx={1.1} fill={color} />
      <line x1={cx} y1={cy - h / 2 + 3} x2={cx} y2={cy + h / 2 - 3} stroke={FACE} strokeWidth={1} opacity={0.55} />
    </g>
  );
}

/** One Bamboo is traditionally a bird. */
function Bird() {
  return (
    <g>
      <path d="M30 50 L16 70 L24 68 L30 74 L36 68 L44 70 Z" fill={BLUE} />
      <path d="M30 52 L22 69 L30 66 L38 69 Z" fill={RED} />
      <ellipse cx={30} cy={40} rx={11} ry={14} fill={GREEN} />
      <ellipse cx={33} cy={41} rx={6} ry={9} fill="#5fae7d" />
      <circle cx={30} cy={21} r={7} fill={GREEN} />
      <circle cx={28} cy={20} r={1.8} fill={FACE} />
      <path d="M23 21 L17 23 L23 24 Z" fill={RED} />
      <path d="M31 14 L34 8 L35 15 Z" fill={RED} />
    </g>
  );
}

function Bamboo({ n }: { n: number }) {
  if (n === 1) return <Bird />;
  return (
    <g>
      {STICK_LAYOUTS[n].map(([cx, cy, h, color], i) => (
        <Stick key={i} cx={cx} cy={cy} h={h} color={color} />
      ))}
    </g>
  );
}

// --- Honours and bonus tiles ---------------------------------------------------

function WhiteDragon() {
  return (
    <g fill="none" stroke={BLUE}>
      <rect x={12} y={12} width={36} height={52} rx={3} strokeWidth={3} />
      <rect x={17} y={17} width={26} height={42} rx={2} strokeWidth={1.4} />
    </g>
  );
}

function faceContent(kind: TileKind): ReactNode {
  const suit = suitOf(kind);
  if (suit === 'p') return <Dots n={rankOf(kind)} />;
  if (suit === 's') return <Bamboo n={rankOf(kind)} />;
  if (suit === 'm') {
    return (
      <g>
        <Glyph ch={NUMERALS[rankOf(kind) - 1]} y={24} size={28} color={INK} weight={900} />
        <Glyph ch="萬" y={57} size={27} color={RED} />
      </g>
    );
  }
  if (kind <= 30) return <Glyph ch={WIND_CHARS[kind - 27]} y={39} size={40} color={INK} />;
  if (kind === 31) return <Glyph ch="中" y={39} size={44} color={RED} />;
  if (kind === 32) return <Glyph ch="發" y={39} size={42} color={GREEN} />;
  if (kind === 33) return <WhiteDragon />;
  const flower = isFlower(kind);
  const n = bonusNumber(kind);
  return <Glyph ch={(flower ? FLOWER_CHARS : SEASON_CHARS)[n - 1]} y={41} size={34} color={flower ? FLOWER : SEASON} />;
}

/** Corner index for learners: rank, wind letter, dragon colour, bonus number. */
function cornerLabel(kind: TileKind): { text: string; color: string } | null {
  const suit = suitOf(kind);
  if (suit) return { text: String(rankOf(kind)), color: LABEL };
  if (kind <= 30) return { text: WIND_LABELS[kind - 27], color: LABEL };
  if (kind <= 33) return null;
  return { text: String(bonusNumber(kind)), color: isFlower(kind) ? FLOWER : SEASON };
}

interface TileSvgProps {
  kind: TileKind | null;
  showLabel: boolean;
}

/** kind = null draws a tile back. */
export const TileSvg = memo(function TileSvg({ kind, showLabel }: TileSvgProps) {
  const label = kind !== null ? cornerLabel(kind) : null;
  // Bonus numbers are always shown: they decide whether the tile scores.
  const showCorner = label && (showLabel || kind! >= 34);
  return (
    <svg viewBox="0 0 60 80" className="tile-svg" aria-hidden="true">
      {kind === null ? (
        <rect x={0.5} y={0.5} width={59} height={79} rx={7} className="tile-back-edge" />
      ) : (
        <>
          {/* Hong Kong tiles: an ivory face bonded to a jade back. */}
          <rect x={0.5} y={0.5} width={59} height={79} rx={7} className="tile-slab" />
          <rect x={0.5} y={0.5} width={59} height={77.2} rx={7} className="tile-edge" />
        </>
      )}
      <rect x={0.5} y={0.5} width={59} height={75} rx={7} className={kind === null ? 'tile-back' : 'tile-face'} />
      {kind === null ? (
        <rect x={8} y={8} width={44} height={60} rx={4} className="tile-back-inlay" />
      ) : (
        <>
          {/* Dots and bamboo fill the face; shrink them a little to clear the corner label. */}
          {showCorner && (suitOf(kind!) === 'p' || suitOf(kind!) === 's') ? (
            <g transform="translate(7 8) scale(0.86)">{faceContent(kind!)}</g>
          ) : (
            faceContent(kind!)
          )}
          {showCorner && (
            <text x={3} y={14} fontSize={14.5} fontWeight={800} fill={label.color} fontFamily="system-ui, sans-serif">
              {label.text}
            </text>
          )}
        </>
      )}
    </svg>
  );
});

/**
 * Shared paint for every tile, rendered once per page: the ivory face catches
 * the light from the top left. Tiles fall back to a flat colour without it.
 */
export function TileDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="tile-face-grad" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--tile-face)' }} />
          <stop offset="0.55" style={{ stopColor: 'var(--tile-face)' }} />
          <stop offset="1" style={{ stopColor: 'var(--tile-face-lo)' }} />
        </linearGradient>
      </defs>
    </svg>
  );
}
