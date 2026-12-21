import { kindOf, type GameState, type PlayerView, type WinRecord } from '../../engine';
import { formatPoints, WIND_NAMES } from '../format';
import { Tile } from '../tiles/Tile';
import { useCountUp } from '../motion/motion';

function CountUp({ value, format = (v: number) => String(Math.round(v)) }: { value: number; format?: (v: number) => string }) {
  return <>{format(useCountUp(value))}</>;
}
import { MeldView } from './TileGroups';

interface ResultModalProps {
  view: PlayerView;
  state: GameState;
  onNext: () => void;
  onHide: () => void;
  onReview: () => void;
  /** Take back your last move in this hand (only when undo is on and there is one). */
  onUndo?: () => void;
}

export function ResultModal({ view, state, onNext, onHide, onReview, onUndo }: ResultModalProps) {
  const result = view.result!;
  const hand = state.hand!;
  const nameOf = (s: number) => view.players[s].name;
  const deltas = result.deltas;
  const gameOver = state.phase === 'gameOver';
  const youWon = result.type === 'win' && result.wins.some((w) => w.seat === view.seat);

  let title: string;
  if (result.type === 'draw') title = 'Drawn hand';
  else if (youWon) title = result.wins.length > 1 ? 'You win (shared)!' : 'You win!';
  else title = `${result.wins.map((w) => nameOf(w.seat)).join(' & ')} ${result.wins.length > 1 ? 'win' : 'wins'}`;

  // What happens next.
  const nextNotes: string[] = [];
  if (!gameOver) {
    if (state.dealer === hand.dealer) nextNotes.push(state.dealer === view.seat ? 'You keep the deal.' : `${nameOf(state.dealer)} keeps the deal.`);
    else nextNotes.push(`The deal passes to ${nameOf(state.dealer)}.`);
    if (state.prevailingWind !== hand.prevailingWind) nextNotes.push(`The ${WIND_NAMES[state.prevailingWind]} round begins.`);
  }

  return (
    <div className="modal-backdrop">
      <div className="modal result" role="dialog" aria-labelledby="result-title">
        <header className="modal-header">
          <h2 id="result-title" className={youWon ? 'good' : undefined}>
            {title}
          </h2>
          <button className="btn ghost small" onClick={onHide} title="Look at the table">
            View table
          </button>
        </header>

        {result.type === 'draw' && <p className="muted">The wall ran out with no winner. Nobody pays.</p>}
        {result.type === 'win' && result.wins.map((w) => <WinDetails key={w.seat} win={w} nameOf={nameOf} />)}

        <table className="score-table">
          <thead>
            <tr>
              <th>Player</th>
              <th className="num">This hand</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {view.players.map((p) => (
              <tr key={p.seat} className={p.seat === view.seat ? 'me' : undefined}>
                <td>{p.name}</td>
                <td className={`num ${deltas[p.seat] > 0 ? 'pos' : deltas[p.seat] < 0 ? 'neg' : ''}`}>
                  {formatPoints(deltas[p.seat], true)}
                </td>
                <td className="num">
                  <CountUp value={state.players[p.seat].score} format={(v) => formatPoints(Math.round(v))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <footer className="modal-footer">
          <span className="muted small">
            {nextNotes.join(' ')} Hand seed {hand.seed}
          </span>
          <div className="buttons">
            {onUndo && (
              <button className="btn" onClick={onUndo} title="Take back your last move (shortcut: U)">
                Undo
              </button>
            )}
            <button className="btn" onClick={onReview}>
              Review hand
            </button>
            <button className="btn primary" onClick={onNext} autoFocus>
              {gameOver ? 'Final results' : 'Next hand'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function WinDetails({ win, nameOf }: { win: WinRecord; nameOf: (s: number) => string }) {
  const { context, score } = win;
  const how = context.selfDrawn
    ? 'Self-drawn'
    : context.robbingKong
      ? `Robbed ${nameOf(context.discarder!)}'s kong`
      : `Won on ${nameOf(context.discarder!)}'s discard`;
  const concealed = [...win.concealed].sort((a, b) => kindOf(a) - kindOf(b) || a - b);
  return (
    <section className="win-details">
      <div className="win-hand reveal">
        <div className="tile-row">
          {concealed.map((t, i) => (
            <Tile key={t} tile={t} size="md" highlight={t === context.winningTile} style={{ '--i': i } as React.CSSProperties} />
          ))}
        </div>
        {win.melds.map((m, i) => (
          <MeldView key={i} meld={m} size="md" />
        ))}
        {win.bonus.length > 0 && (
          <span className="bonus-tiles">
            {win.bonus.map((t) => (
              <Tile key={t} tile={t} size="sm" />
            ))}
          </span>
        )}
      </div>
      <p className="muted small">
        {nameOf(win.seat)} · {WIND_NAMES[context.seatWind]} seat · {how}
      </p>
      <table className="faan-table">
        <tbody>
          {score.items.map((item, i) => (
            <tr key={i} className="faan-row" style={{ '--i': i } as React.CSSProperties}>
              <td>
                {item.name}
                {item.detail && <span className="muted"> · {item.detail}</span>}
              </td>
              <td lang="zh" className="zh">
                {item.chinese}
              </td>
              <td className="num">{item.faan}</td>
            </tr>
          ))}
          {score.items.length === 0 && (
            <tr>
              <td colSpan={3} className="muted">
                No scoring elements (chicken hand)
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>
              Total
              {score.limit && (
                <span className="limit-badge stamp">
                  <span lang="zh">爆棚</span> {score.uncapped > score.faan ? `capped from ${score.uncapped}` : 'limit'}
                </span>
              )}
            </td>
            <td className="num total-faan">
              <CountUp value={score.faan} /> faan
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

export function GameOverModal({
  state,
  onNewGame,
  onMenu,
  onStats,
}: {
  state: GameState;
  onNewGame: () => void;
  onMenu: () => void;
  onStats: () => void;
}) {
  const ranking = state.players.map((p, seat) => ({ ...p, seat })).sort((a, b) => b.score - a.score);
  const wins = (seat: number) =>
    state.history.filter((h) => h.result.type === 'win' && h.result.wins.some((w) => w.seat === seat)).length;
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-labelledby="gameover-title">
        <h2 id="gameover-title">Game over</h2>
        <p className="muted">{state.history.length} hands played.</p>
        <table className="score-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th className="num">Hands won</th>
              <th className="num">Score</th>
            </tr>
          </thead>
          <tbody>
            {ranking.map((p, i) => (
              <tr key={p.seat} className={p.seat === 0 ? 'me' : undefined}>
                <td>{i + 1}</td>
                <td>{p.name}</td>
                <td className="num">{wins(p.seat)}</td>
                <td className={`num ${p.score < 0 ? 'neg' : ''}`}>{formatPoints(p.score)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <footer className="modal-footer">
          <span className="muted small">Game seed {state.seed}</span>
          <div className="buttons">
            <button className="btn" onClick={onMenu}>
              Menu
            </button>
            <button className="btn" onClick={onStats}>
              Your stats
            </button>
            <button className="btn primary" onClick={onNewGame} autoFocus>
              New game
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
