import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { rememberOrigin } from '../motion/flight';
import { Callouts } from '../motion/Callouts';
import { Confetti } from '../motion/Confetti';
import { sound } from '../sound/sound';
import { useGameSounds } from '../sound/useGameSounds';
import { claimAdvice, discardHint, type Action, type ClaimDecision, type ClaimHint, type DiscardHint, type PlayerView, type TileId } from '../../engine';
import { HUMAN_SEAT, type GameSession } from '../../app/session';
import { describeEvent, formatPoints, relationOf, WIND_CHARS, WIND_NAMES } from '../format';
import { Tile } from '../tiles/Tile';
import { useSession } from '../useSession';
import { HintPanel } from '../practice/HintPanel';
import { ReviewModal } from '../practice/ReviewModal';
import { TileTracker } from '../practice/TileTracker';
import { GuideModal } from '../screens/Guide';
import { ActionBar } from './ActionBar';
import { ConfirmSkipWin, skipsWin, winAvailable } from './ConfirmSkipWin';
import { GameOverModal, ResultModal } from './ResultModal';
import { OpponentPanel, SeatHeader } from './Seats';
import { HandRow, type DragZone } from './HandRow';
import { arrangeHand, displayOrder, moveTile, type HandOrder } from './handOrder';
import { MeldList } from './TileGroups';
import { DiscardTable } from './DiscardTable';

interface GameScreenProps {
  session: GameSession;
  onMenu: () => void;
  onNewGame: () => void;
  onStats: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
}

export function GameScreen({ session, onMenu, onNewGame, onStats, soundOn, onToggleSound }: GameScreenProps) {
  const { view, state, claimDeadline, config, canUndo } = useSession(session);
  const [selected, setSelected] = useState<TileId | null>(null);
  const [resultHidden, setResultHidden] = useState(false);
  const [showGameOver, setShowGameOver] = useState(false);
  const [hintRequested, setHintRequested] = useState(false);
  const [tab, setTab] = useState<SidebarTab>('log');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [dealing, setDealing] = useState(true);
  const [confetti, setConfetti] = useState(false);
  // Your arrangement of the hand (null: kept sorted) and where a drag is.
  const [handOrder, setHandOrder] = useState<HandOrder>(null);
  const [dragZone, setDragZone] = useState<DragZone>('none');
  // A move that passes up a win, waiting for you to confirm it (and where a dragged discard was dropped).
  const [pendingSkip, setPendingSkip] = useState<{ action: Action; at?: DOMRect } | null>(null);
  const confettiFor = useRef(-1);
  const endConfetti = useCallback(() => setConfetti(false), []);
  const me = view.players[HUMAN_SEAT];
  const step = view.step;
  const myTurn = step?.type === 'discard' && step.seat === HUMAN_SEAT;
  const drawnTile = step?.type === 'discard' && step.seat === HUMAN_SEAT ? step.drawn : null;
  const arrangement = useMemo(() => arrangeHand(handOrder, me.concealed ?? [], drawnTile), [handOrder, me.concealed, drawnTile]);

  // Reset the selection whenever the turn changes.
  const stepKey = `${state.handNumber}:${view.log.length}:${step?.type}`;
  useEffect(() => {
    setSelected(null);
    setHintRequested(false);
    setPendingSkip(null);
  }, [stepKey]);
  useEffect(() => {
    setResultHidden(false);
    setReviewOpen(false);
    // A fresh deal cascades into your hand, sorted.
    setHandOrder(null);
    setDealing(true);
    const t = setTimeout(() => setDealing(false), 1100);
    return () => clearTimeout(t);
  }, [state.handNumber]);

  // Confetti when you win a hand (once per hand).
  useEffect(() => {
    const r = view.result;
    if (r?.type === 'win' && r.wins.some((w) => w.seat === HUMAN_SEAT) && confettiFor.current !== state.handNumber) {
      confettiFor.current = state.handNumber;
      setConfetti(true);
    }
  }, [view.result, state.handNumber]);

  // Hints (on request, or every decision if enabled in settings): a discard on
  // your turn, or what to do with a tile you could claim.
  const claiming = (step?.type === 'claims' || step?.type === 'robKong') && !!step.myOptions;
  const hintsOn = config.hints;
  const showHint = hintsOn && (myTurn || claiming) && (hintRequested || config.autoHint);
  const hint: DiscardHint | null = useMemo(() => (showHint && myTurn ? discardHint(view) : null), [showHint, myTurn, view]);
  const claimHint: ClaimHint | null = useMemo(() => (showHint && claiming ? claimAdvice(view) : null), [showHint, claiming, view]);
  const requestHint = () => {
    if (!hintsOn) return;
    setHintRequested(true);
    setTab('hint');
  };

  const perform = (a: Action, at?: DOMRect) => {
    if (a.type === 'discard') rememberOrigin(a.tile, at);
    session.act(a);
    setSelected(null);
  };

  /** Your moves go through here: passing up a win asks first (if that's on). */
  const act = (a: Action, at?: DOMRect) => {
    if (config.confirmSkipWin && skipsWin(view, a)) {
      setPendingSkip({ action: a, at });
      return;
    }
    perform(a, at);
  };

  const undo = () => {
    if (!session.undo()) return;
    setPendingSkip(null);
    setResultHidden(false);
    setReviewOpen(false);
    setShowGameOver(false);
    // Win it again and the confetti comes back.
    confettiFor.current = -1;
  };

  const onTileClick = (tile: TileId) => {
    if (!myTurn) return;
    if (selected === tile) act({ type: 'discard', seat: HUMAN_SEAT, tile });
    else {
      setSelected(tile);
      sound.play('select');
    }
  };

  const onDropDiscard = (tile: TileId, at: DOMRect) => {
    const a = view.legal.find((x) => x.type === 'discard' && x.tile === tile);
    if (!a) return;
    act(a, at);
  };

  useGameSounds(view);

  useKeyboard(view, displayOrder(arrangement), selected, setSelected, act, {
    ...(hintsOn ? { h: requestHint } : {}),
    ...(config.undo ? { u: undo } : {}),
    t: () => setTab((t) => (t === 'tracker' ? 'log' : 'tracker')),
  });

  // The most recent discard on the table (still unclaimed), for highlighting.
  const latestDiscard = useMemo(() => {
    for (let i = view.log.length - 1; i >= 0; i--) {
      const e = view.log[i];
      if (e.type === 'discard') return e.tile;
      if (e.type === 'draw' || e.type === 'claim') return null;
    }
    return null;
  }, [view.log]);

  const thinking = (seat: number) => step?.type === 'discard' && step.seat === seat && view.waitingFor.includes(seat);
  const active = (seat: number) => step?.type === 'discard' && step.seat === seat;
  const handOver = view.phase !== 'playing' && view.result !== null;

  return (
    <div className="game">
      <main className="board">
        {(
          [
            [2, 'top'],
            [3, 'left'],
            [1, 'right'],
          ] as const
        ).map(([seat, position]) => (
          <OpponentPanel
            key={seat}
            player={view.players[seat]}
            label={view.players[seat].name}
            isDealer={view.dealer === seat}
            active={active(seat)}
            thinking={thinking(seat)}
            position={position}
          />
        ))}

        <DiscardTable
          view={view}
          latestDiscard={latestDiscard}
          activeSeat={step?.type === 'discard' ? step.seat : null}
          drop={myTurn && dragZone !== 'none' ? (dragZone === 'table' ? 'over' : 'ready') : null}
        />
        <Callouts view={view} />

        <section className={`panel me${myTurn ? ' active' : ''}`} aria-label="Your hand">
          <SeatHeader
            player={me}
            label={me.name}
            isDealer={view.dealer === HUMAN_SEAT}
            active={myTurn}
            status={
              handOrder !== null && (
                <button className="btn ghost small sort-btn" onClick={() => setHandOrder(null)} title="Put your hand back in sorted order">
                  Sort hand
                </button>
              )
            }
          />
          <div className="my-tiles">
            <HandRow
              arrangement={arrangement}
              selected={selected}
              canDiscard={myTurn}
              onTileClick={onTileClick}
              onMove={(tile, index) => setHandOrder(moveTile(arrangement, tile, index))}
              onDropDiscard={onDropDiscard}
              onDragZone={setDragZone}
              suggested={hint?.best.tile ?? null}
              dealing={dealing}
            />
            <MeldList melds={me.melds} bonus={me.bonus} size="md" />
          </div>
          <ActionBar
            view={view}
            claimDeadline={claimDeadline}
            claimSeconds={config.claimSeconds}
            selected={selected}
            onAct={act}
            onHint={!hintsOn || hint || claimHint ? undefined : requestHint}
            suggestedClaim={claimHint?.recommended ?? null}
          />
        </section>
      </main>

      <Sidebar
        view={view}
        onMenu={onMenu}
        onGuide={() => setGuideOpen(true)}
        soundOn={soundOn}
        onToggleSound={onToggleSound}
        tab={tab}
        onTab={setTab}
        hints={hintsOn}
        undo={config.undo ? { onUndo: undo, enabled: canUndo } : null}
        hintPanel={<HintPanel hint={hint} claimHint={claimHint} available={myTurn || claiming} onRequest={requestHint} />}
      />

      {handOver && !resultHidden && !reviewOpen && !showGameOver && (
        <ResultModal
          view={view}
          state={state}
          onNext={() => (state.phase === 'gameOver' ? setShowGameOver(true) : session.nextHand())}
          onHide={() => setResultHidden(true)}
          onReview={() => setReviewOpen(true)}
          onUndo={canUndo ? undo : undefined}
        />
      )}
      {handOver && reviewOpen && (() => {
        const review = session.reviewCurrentHand();
        return review ? <ReviewModal review={review} onClose={() => setReviewOpen(false)} /> : null;
      })()}
      {showGameOver && <GameOverModal state={state} onNewGame={onNewGame} onMenu={onMenu} onStats={onStats} />}
      {guideOpen && <GuideModal settings={view.settings} onClose={() => setGuideOpen(false)} />}
      {confetti && <Confetti onDone={endConfetti} />}
      {pendingSkip && (
        <ConfirmSkipWin
          view={view}
          action={pendingSkip.action}
          onCancel={() => setPendingSkip(null)}
          onProceed={() => {
            setPendingSkip(null);
            perform(pendingSkip.action, pendingSkip.at);
          }}
          onWin={() => {
            const win = winAvailable(view);
            setPendingSkip(null);
            if (win) perform(win);
          }}
        />
      )}
      {handOver && resultHidden && (
        <div className="floating-bar">
          <span>Hand over.</span>
          <button className="btn primary small" onClick={() => setResultHidden(false)}>
            Show result
          </button>
        </div>
      )}
    </div>
  );
}

type SidebarTab = 'log' | 'tracker' | 'hint';

interface SidebarProps {
  view: PlayerView;
  onMenu: () => void;
  onGuide: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
  tab: SidebarTab;
  onTab: (t: SidebarTab) => void;
  /** Hints are turned on (otherwise the Hint tab is hidden). */
  hints: boolean;
  /** The Undo button, when undo is turned on. */
  undo: { onUndo: () => void; enabled: boolean } | null;
  hintPanel: ReactNode;
}

function Sidebar({ view, onMenu, onGuide, soundOn, onToggleSound, tab, onTab, hints, undo, hintPanel }: SidebarProps) {
  const logRef = useRef<HTMLOListElement>(null);
  const lines = view.log
    .map((e, i) => ({ i, text: describeEvent(e, (s) => view.players[s].name), tile: 'tile' in e ? e.tile : null }))
    .filter((l) => l.text !== null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines.length, tab]);

  return (
    <aside className="sidebar">
      <section className="panel">
        <h3 className="panel-title">Scores</h3>
        <table className="mini-scores">
          <tbody>
            {view.players.map((p) => (
              <tr key={p.seat} className={p.seat === view.seat ? 'me' : undefined}>
                <td lang="zh" className="zh" title={`${WIND_NAMES[p.seatWind]} seat`}>
                  {WIND_CHARS[p.seatWind]}
                </td>
                <td>
                  {p.name}
                  {p.seat !== view.seat && <span className="muted small"> · {relationOf(p.seat).toLowerCase()}</span>}
                  {view.dealer === p.seat && <span className="dealer-dot" title="Dealer" />}
                </td>
                <td className={`num ${p.score < 0 ? 'neg' : ''}`}>{formatPoints(p.score)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="panel log-panel">
        <div className="tabs" role="tablist">
          {(
            [
              ['log', 'This hand', ''],
              ['tracker', 'Tracker', 'T'],
              ['hint', 'Hint', 'H'],
            ] as const
          ).filter(([id]) => hints || id !== 'hint').map(([id, label, key]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'on' : ''}
              onClick={() => onTab(id)}
              title={key ? `Shortcut: ${key}` : undefined}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'log' && (
          <ol className="log" ref={logRef}>
            {lines.map((l) => (
              <li key={l.i}>
                {l.text}
                {l.tile !== null && l.tile >= 0 && <Tile tile={l.tile} size="xs" />}
              </li>
            ))}
          </ol>
        )}
        {tab === 'tracker' && <TileTracker view={view} />}
        {tab === 'hint' && hints && <div className="hint-tab">{hintPanel}</div>}
      </section>
      <div className="sidebar-footer">
        <span className="muted small">
          Min {view.settings.minFaan} faan · cap {view.settings.faanCap} · {view.settings.payoutScheme === 'halfSpicy' ? 'half' : 'full'} spicy
        </span>
        <span className="buttons">
          {undo && (
            <button
              className="btn ghost small"
              onClick={undo.onUndo}
              disabled={!undo.enabled}
              title="Take back your last move (shortcut: U). Hands where you undo don't count in your stats."
            >
              Undo
            </button>
          )}
          <button
            className="btn ghost small sound-toggle"
            onClick={onToggleSound}
            aria-pressed={soundOn}
            title={soundOn ? 'Mute sound effects' : 'Turn sound effects on'}
            aria-label={soundOn ? 'Mute sound effects' : 'Turn sound effects on'}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
          <button className="btn ghost small" onClick={onGuide}>
            Guide
          </button>
          <button className="btn ghost small" onClick={onMenu}>
            Menu
          </button>
        </span>
      </div>
    </aside>
  );
}

/** Shortcuts: W win, P pung, K kong, C chow, Space/Esc pass, Enter discard, arrows move selection. */
function useKeyboard(
  view: PlayerView,
  handOrder: TileId[],
  selected: TileId | null,
  setSelected: (t: TileId | null) => void,
  act: (a: Action) => void,
  extra: Record<string, () => void>,
) {
  // Read the latest values through a ref so the listener is registered once.
  const latest = useRef({ view, handOrder, selected, setSelected, act, extra });
  latest.current = { view, handOrder, selected, setSelected, act, extra };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const { view, handOrder, selected, setSelected, act, extra } = latest.current;
      // Don't steal keys from an open dialog (the hand review or the guide).
      if (document.querySelector('.modal.review, .modal.guide-modal, .modal.confirm-win')) return;
      const claim = (type: ClaimDecision['type']) =>
        view.legal.find((a) => a.type === 'claim' && a.decision.type === type);
      const key = e.key.toLowerCase();
      if (extra[key]) {
        extra[key]();
        return;
      }
      let action: Action | undefined;
      if (key === 'w') action = view.legal.find((a) => a.type === 'selfDrawWin') ?? claim('win');
      else if (key === 'p') action = claim('pung');
      else if (key === 'k') action = claim('kong');
      else if (key === 'c') action = claim('chow');
      else if (key === ' ' || key === 'escape') action = claim('pass');
      else if (key === 'enter' && selected !== null) {
        action = view.legal.find((a) => a.type === 'discard' && a.tile === selected);
      } else if ((key === 'arrowleft' || key === 'arrowright') && view.legal.some((a) => a.type === 'discard')) {
        // In the order the tiles are shown.
        const ordered = handOrder;
        const i = selected === null ? -1 : ordered.indexOf(selected);
        const next = key === 'arrowright' ? Math.min(ordered.length - 1, i + 1) : Math.max(0, i === -1 ? ordered.length - 1 : i - 1);
        setSelected(ordered[next]);
        e.preventDefault();
        return;
      }
      if (action) {
        e.preventDefault();
        act(action);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
