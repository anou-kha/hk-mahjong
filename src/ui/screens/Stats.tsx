import { useMemo, useState } from 'react';
import { DIFFICULTIES, type Difficulty } from '../../engine';
import { clearStats, loadStats, perGame, summarise, type StatsStore } from '../../app/stats';
import { ColumnChart, LineChart } from '../charts/Charts';
import { formatPoints } from '../format';

type Filter = 'all' | Difficulty;

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** Most recent games shown in the charts. */
const CHART_GAMES = 40;

export function StatsScreen({ onBack }: { onBack: () => void }) {
  const [store, setStore] = useState<StatsStore>(loadStats);
  const [filter, setFilter] = useState<Filter>('all');

  const hands = useMemo(() => store.hands.filter((h) => filter === 'all' || h.difficulty === filter), [store, filter]);
  const games = useMemo(() => store.games.filter((g) => filter === 'all' || g.difficulty === filter), [store, filter]);
  const summary = summarise(hands, games);
  const points = useMemo(() => perGame({ ...store, hands, games }), [store, hands, games]);
  const recent = points.slice(-CHART_GAMES);
  const xLabels = recent.map((p) => `Game ${p.index}`);

  const reset = () => {
    if (!window.confirm('Delete all your practice stats? This cannot be undone.')) return;
    clearStats();
    setStore(loadStats());
  };

  return (
    <div className="screen">
      <div className="card stats-card">
        <header className="stats-header">
          <h1>Your stats</h1>
          <button className="btn" onClick={onBack}>
            Back
          </button>
        </header>

        <div className="stats-filters">
          <div className="segmented" role="radiogroup" aria-label="Opponents">
            {(['all', ...DIFFICULTIES.map((d) => d.id)] as Filter[]).map((f) => (
              <button key={f} type="button" role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All bots' : DIFFICULTIES.find((d) => d.id === f)!.label}
              </button>
            ))}
          </div>
          <button className="btn ghost small" onClick={reset} disabled={!store.hands.length}>
            Reset stats
          </button>
        </div>

        {hands.length === 0 ? (
          <p className="muted empty-stats">No hands recorded yet{filter !== 'all' ? ' against these bots' : ''}. Finish a hand and your results will appear here.</p>
        ) : (
          <>
            <div className="kpi-row">
              <Kpi label="Games finished" value={String(summary.games)} />
              <Kpi label="Hands played" value={String(summary.hands)} />
              <Kpi label="Win rate" value={pct(summary.winRate)} />
              <Kpi label="Deal-in rate" value={pct(summary.dealInRate)} />
              <Kpi label="Average faan" value={summary.wins ? summary.avgFaan.toFixed(1) : '–'} />
              <Kpi label="Self-drawn wins" value={summary.wins ? pct(summary.selfDrawPct) : '–'} />
              <Kpi label="Points per hand" value={formatPoints(Math.round(summary.pointsPerHand * 10) / 10, true)} />
              <Kpi label="Decision accuracy" value={pct(summary.accuracy)} hint="Share of your discards and claim decisions not flagged as mistakes" />
            </div>

            <section className="chart-card">
              <h2>Win and deal-in rate by game</h2>
              <LineChart
                label="Win rate and deal-in rate per game"
                xLabels={xLabels}
                format={pct}
                yMax={Math.max(0.5, ...recent.map((p) => Math.max(p.winRate, p.dealInRate)))}
                series={[
                  { id: 'win', name: 'Win rate', color: 'var(--series-1)', values: recent.map((p) => p.winRate) },
                  { id: 'dealin', name: 'Deal-in rate', color: 'var(--series-2)', values: recent.map((p) => p.dealInRate) },
                ]}
              />
            </section>

            <div className="chart-pair">
              <section className="chart-card">
                <h2>Points per game</h2>
                <ColumnChart
                  label="Points won or lost in each game"
                  xLabels={xLabels}
                  values={recent.map((p) => p.points)}
                  format={(v) => formatPoints(v, true)}
                  detail={(i) => `${recent[i].hands} hands${recent[i].rank ? ` · finished ${ordinal(recent[i].rank!)}` : ''}`}
                />
              </section>
              <section className="chart-card">
                <h2>Mistakes per 10 decisions</h2>
                <LineChart
                  label="Mistakes per 10 decisions in each game"
                  xLabels={xLabels}
                  format={(v) => v.toFixed(1)}
                  series={[{ id: 'mistakes', name: 'Mistakes per 10 decisions', color: 'var(--series-1)', values: recent.map((p) => p.mistakesPer10) }]}
                />
              </section>
            </div>

            <section className="chart-card">
              <h2>Game history</h2>
              <div className="table-scroll">
                <table className="score-table history-table">
                  <thead>
                    <tr>
                      <th>Game</th>
                      <th>Date</th>
                      <th>Bots</th>
                      <th className="num">Hands</th>
                      <th className="num">Win</th>
                      <th className="num">Deal-in</th>
                      <th className="num">Mistakes /10</th>
                      <th className="num">Points</th>
                      <th className="num">Place</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...points].reverse().map((p) => (
                      <tr key={p.game}>
                        <td>{p.index}</td>
                        <td>{new Date(p.t).toLocaleDateString()}</td>
                        <td>{DIFFICULTIES.find((d) => d.id === p.difficulty)?.label}</td>
                        <td className="num">{p.hands}</td>
                        <td className="num">{pct(p.winRate)}</td>
                        <td className="num">{pct(p.dealInRate)}</td>
                        <td className="num">{p.mistakesPer10.toFixed(1)}</td>
                        <td className={`num ${p.points < 0 ? 'neg' : p.points > 0 ? 'pos' : ''}`}>{formatPoints(p.points, true)}</td>
                        <td className="num">{p.rank ? ordinal(p.rank) : 'unfinished'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="kpi" title={hint}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
    </div>
  );
}

function ordinal(n: number): string {
  return `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;
}
