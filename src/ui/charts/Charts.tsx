/**
 * Small SVG charts for the stats screen: a multi-series line chart and a
 * diverging column chart. Specs: 2px lines, >=8px end dots with a 2px surface
 * ring, hairline solid gridlines, 4px rounded data-ends, a legend for 2+
 * series, crosshair/per-bar tooltips that also work from the keyboard.
 */

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** Round numbers for axis ticks. */
function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) ticks.push(+v.toFixed(10));
  if (ticks[ticks.length - 1] < max) ticks.push(+(ticks[ticks.length - 1] + step).toFixed(10));
  return ticks;
}

export interface LineSeries {
  id: string;
  name: string;
  /** A CSS colour (use the --series-N tokens). */
  color: string;
  values: (number | null)[];
}

interface LineChartProps {
  label: string;
  series: LineSeries[];
  xLabels: string[];
  format: (v: number) => string;
  /** Upper bound of the y axis (defaults to the data maximum). */
  yMax?: number;
  height?: number;
}

const M = { top: 12, right: 16, bottom: 26, left: 44 };

export function LineChart({ label, series, xLabels, format, yMax, height = 200 }: LineChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = xLabels.length;
  const dataMax = Math.max(0, ...series.flatMap((s) => s.values.filter((v): v is number => v !== null)));
  const ticks = niceTicks(yMax ?? (dataMax || 1));
  const top = ticks[ticks.length - 1];
  const plotW = width - M.left - M.right;
  const plotH = height - M.top - M.bottom;
  const x = (i: number) => M.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => M.top + plotH - (v / top) * plotH;

  const indexAt = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left - M.left;
    return Math.max(0, Math.min(n - 1, Math.round(n <= 1 ? 0 : (px / plotW) * (n - 1))));
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => setHover(indexAt(e.clientX, e.currentTarget.getBoundingClientRect()));
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setHover((h) => Math.max(0, Math.min(n - 1, (h ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1))));
    }
  };
  const xTickEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 56))));

  // Direct end labels only when they don't collide.
  const ends = series
    .map((s) => {
      for (let i = s.values.length - 1; i >= 0; i--) if (s.values[i] !== null) return { s, i, v: s.values[i]! };
      return null;
    })
    .filter((e): e is { s: LineSeries; i: number; v: number } => e !== null);
  const endsCollide = ends.some((a, i) => ends.some((b, j) => j > i && Math.abs(y(a.v) - y(b.v)) < 14));

  return (
    <figure className="chart">
      {series.length > 1 && (
        <figcaption className="chart-legend">
          {series.map((s) => (
            <span key={s.id} className="legend-item">
              <span className="legend-line" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
      <div ref={ref} className="chart-box">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          tabIndex={0}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover((h) => h ?? n - 1)}
          onBlur={() => setHover(null)}
          onKeyDown={onKey}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + plotW} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-axis' : 'chart-grid'} />
              <text x={M.left - 8} y={y(t)} className="chart-tick" textAnchor="end" dominantBaseline="middle">
                {format(t)}
              </text>
            </g>
          ))}
          {xLabels.map((l, i) =>
            i % xTickEvery === 0 || i === n - 1 ? (
              <text key={i} x={x(i)} y={height - 8} className="chart-tick" textAnchor="middle">
                {l}
              </text>
            ) : null,
          )}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + plotH} className="chart-crosshair" />}
          {series.map((s) => {
            const pts = s.values.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean);
            return (
              <g key={s.id}>
                {pts.length > 1 && <polyline points={pts.join(' ')} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
                {s.values.map((v, i) =>
                  v !== null && (i === hover || n === 1 || ends.some((e) => e.s === s && e.i === i)) ? (
                    <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={s.color} className="chart-dot" />
                  ) : null,
                )}
              </g>
            );
          })}
          {!endsCollide &&
            hover === null &&
            ends.map((e) => (
              <text key={e.s.id} x={x(e.i) - 8} y={y(e.v) - 10} className="chart-label" textAnchor="end">
                {series.length > 1 ? `${e.s.name} ` : ''}
                {format(e.v)}
              </text>
            ))}
        </svg>
        {hover !== null && (
          <div className="chart-tooltip" style={{ left: Math.min(x(hover) + 12, width - 150), top: M.top }}>
            <div className="tooltip-title">{xLabels[hover]}</div>
            {series.map((s) => (
              <div key={s.id} className="tooltip-row">
                <span className="legend-line" style={{ background: s.color }} />
                <strong>{s.values[hover] === null ? '–' : format(s.values[hover]!)}</strong>
                <span className="muted">{s.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}

interface ColumnChartProps {
  label: string;
  values: number[];
  xLabels: string[];
  format: (v: number) => string;
  /** Hover detail per column. */
  detail?: (i: number) => string;
  height?: number;
}

/** Columns above/below zero: gains in blue, losses in red (diverging). */
export function ColumnChart({ label, values, xLabels, format, detail, height = 200 }: ColumnChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = values.length;
  const maxAbs = Math.max(1, ...values.map(Math.abs));
  const ticks = niceTicks(maxAbs, 2);
  const top = ticks[ticks.length - 1];
  const hasNeg = values.some((v) => v < 0);
  const allTicks = hasNeg ? [...ticks.slice(1).map((t) => -t).reverse(), ...ticks] : ticks;
  const plotW = width - M.left - M.right;
  const plotH = height - M.top - M.bottom;
  const lo = hasNeg ? -top : 0;
  const y = (v: number) => M.top + plotH - ((v - lo) / (top - lo)) * plotH;
  const band = plotW / Math.max(1, n);
  const barW = Math.min(24, band * 0.6);
  const cx = (i: number) => M.left + band * (i + 0.5);
  const xTickEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 56))));

  /** A bar with a 4px rounded data end and a square end at the baseline. */
  const barPath = (i: number) => {
    const v = values[i];
    const x0 = cx(i) - barW / 2;
    const y0 = y(0);
    const y1 = y(v);
    const h = Math.abs(y1 - y0);
    const r = Math.min(4, h, barW / 2);
    if (h < 0.5) return '';
    if (v >= 0) {
      return `M${x0},${y0} V${y1 + r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + barW - r} Q${x0 + barW},${y1} ${x0 + barW},${y1 + r} V${y0} Z`;
    }
    return `M${x0},${y0} V${y1 - r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + barW - r} Q${x0 + barW},${y1} ${x0 + barW},${y1 - r} V${y0} Z`;
  };

  return (
    <figure className="chart">
      <div ref={ref} className="chart-box">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          tabIndex={0}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover((h) => h ?? n - 1)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              setHover((h) => Math.max(0, Math.min(n - 1, (h ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1))));
            }
          }}
        >
          {allTicks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + plotW} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-axis' : 'chart-grid'} />
              <text x={M.left - 8} y={y(t)} className="chart-tick" textAnchor="end" dominantBaseline="middle">
                {format(t)}
              </text>
            </g>
          ))}
          {values.map((v, i) => (
            <g key={i} onPointerEnter={() => setHover(i)}>
              {/* Hit area: the whole band, not just the bar. */}
              <rect x={M.left + band * i} y={M.top} width={band} height={plotH} fill="transparent" />
              <path d={barPath(i)} className={`chart-bar ${v >= 0 ? 'pos' : 'neg'}${hover === i ? ' hover' : ''}`} />
            </g>
          ))}
          {xLabels.map((l, i) =>
            i % xTickEvery === 0 || i === n - 1 ? (
              <text key={i} x={cx(i)} y={height - 8} className="chart-tick" textAnchor="middle">
                {l}
              </text>
            ) : null,
          )}
        </svg>
        {hover !== null && (
          <div className="chart-tooltip" style={{ left: Math.min(cx(hover) + 14, width - 170), top: M.top }}>
            <div className="tooltip-title">{xLabels[hover]}</div>
            <div className="tooltip-row">
              <span className={`legend-swatch ${values[hover] >= 0 ? 'pos' : 'neg'}`} />
              <strong>{format(values[hover])}</strong>
              <span className="muted">points</span>
            </div>
            {detail && <div className="muted small">{detail(hover)}</div>}
          </div>
        )}
      </div>
    </figure>
  );
}
