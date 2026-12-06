import { useEffect, useRef, useState } from 'react';
import { sound } from '../sound/sound';
import { kindOf, type Action, type ClaimDecision, type PlayerView, type TileId } from '../../engine';
import { relationOf } from '../format';
import { Tile } from '../tiles/Tile';

interface ActionBarProps {
  view: PlayerView;
  claimDeadline: number | null;
  claimSeconds: number;
  selected: TileId | null;
  onAct: (action: Action) => void;
  /** Shown on your turn when no hint is displayed yet. */
  onHint?: () => void;
  /** Claim recommended by the hint (its button gets outlined). */
  suggestedClaim?: ClaimDecision | null;
}

/** Phones and tablets: say "tap", not "click". */
const TOUCH = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

const claimLabel: Record<ClaimDecision['type'], string> = {
  win: 'Win',
  kong: 'Kong',
  pung: 'Pung',
  chow: 'Chow',
  pass: 'Pass',
};

export function ActionBar({ view, claimDeadline, claimSeconds, selected, onAct, onHint, suggestedClaim }: ActionBarProps) {
  const step = view.step;
  if (view.phase !== 'playing' || !step || step.type === 'ended') return <div className="action-bar" />;
  const me = view.seat;

  // Our turn: discard, kong or self-drawn win.
  if (step.type === 'discard' && step.seat === me) {
    const win = view.legal.find((a) => a.type === 'selfDrawWin');
    const kongs = view.legal.filter((a): a is Extract<Action, { type: 'kong' }> => a.type === 'kong');
    return (
      <div className="action-bar mine">
        <span className="prompt">
          {step.source === 'claim' ? 'Discard a tile to finish your claim.' : `Your turn: ${TOUCH ? 'tap' : 'click'} a tile twice, or drag it to the table, to discard.`}
        </span>
        <div className="buttons">
          {onHint && (
            <button className="btn ghost" onClick={onHint} title="Shortcut: H">
              Hint
            </button>
          )}
          {win && (
            <button className="btn primary win" onClick={() => onAct(win)} title="Shortcut: W">
              Win · self-drawn <span lang="zh">自摸</span>
            </button>
          )}
          {kongs.map((k) => (
            <button key={k.kind} className="btn" onClick={() => onAct(k)}>
              Kong <Tile kind={k.kind} size="sm" />
            </button>
          ))}
          <button
            className="btn"
            disabled={selected === null}
            onClick={() => selected !== null && onAct({ type: 'discard', seat: me, tile: selected })}
            title="Shortcut: Enter"
          >
            Discard {selected !== null && <Tile tile={selected} size="xs" />}
          </button>
        </div>
      </div>
    );
  }

  // Claim prompt on another player's discard (or a kong we could rob).
  if ((step.type === 'claims' || step.type === 'robKong') && step.myOptions) {
    const decisions = view.legal.filter((a): a is Extract<Action, { type: 'claim' }> => a.type === 'claim');
    const k = kindOf(step.tile);
    const who = relationOf(step.seat, me);
    return (
      <div className="action-bar claim" role="alertdialog" aria-label="Claim prompt">
        <span className="prompt">
          {step.type === 'robKong' ? `${who} is adding to a kong:` : `${who} discarded`} <Tile tile={step.tile} size="md" highlight />
        </span>
        <div className="buttons">
          {onHint && (
            <button className="btn ghost" onClick={onHint} title="Shortcut: H">
              Hint
            </button>
          )}
          {decisions.map((a) => {
            const d = a.decision;
            const isSuggested =
              !!suggestedClaim && suggestedClaim.type === d.type && (d.type !== 'chow' || (suggestedClaim.type === 'chow' && suggestedClaim.low === d.low));
            const cls = (d.type === 'win' ? 'btn primary win' : d.type === 'pass' ? 'btn' : 'btn primary') + (isSuggested ? ' suggested' : '');
            return (
              <button key={JSON.stringify(d)} className={cls} onClick={() => onAct(a)} title={shortcutFor(d)}>
                {claimLabel[d.type]}
                {d.type === 'chow' && (
                  <span className="chow-tiles">
                    {[d.low, d.low + 1, d.low + 2].map((x) => (
                      <Tile key={x} kind={x} size="sm" highlight={x === k} />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {claimDeadline !== null && <Countdown deadline={claimDeadline} total={claimSeconds * 1000} />}
      </div>
    );
  }

  // Someone else is acting.
  const waiting = view.waitingFor.filter((s) => s !== me);
  const text =
    step.type === 'discard'
      ? `${relationOf(step.seat, me)} to play…`
      : waiting.length
        ? 'Waiting for claims…'
        : '';
  return (
    <div className="action-bar idle">
      <span className="prompt muted">{text}</span>
    </div>
  );
}

function shortcutFor(d: ClaimDecision): string | undefined {
  return { win: 'Shortcut: W', pung: 'Shortcut: P', kong: 'Shortcut: K', chow: 'Shortcut: C', pass: 'Shortcut: Space / Esc' }[d.type];
}

function Countdown({ deadline, total }: { deadline: number; total: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setNow(Date.now());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [deadline]);
  const left = Math.max(0, deadline - now);
  // Tick each of the last three seconds.
  const secs = Math.ceil(left / 1000);
  const lastTick = useRef(secs);
  useEffect(() => {
    if (secs !== lastTick.current && secs > 0 && secs <= 3) sound.play('tick');
    lastTick.current = secs;
  }, [secs]);
  return (
    <div className={`countdown${left < 3000 ? ' urgent' : ''}`} aria-label={`${Math.ceil(left / 1000)} seconds to decide`}>
      <div className="countdown-track">
        <div className="countdown-bar" style={{ width: `${(left / total) * 100}%` }} />
      </div>
      <span className="countdown-text">{Math.ceil(left / 1000)}s</span>
    </div>
  );
}
