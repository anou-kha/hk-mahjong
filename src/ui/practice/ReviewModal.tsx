import { useEffect, useMemo, useRef, useState } from 'react';
import {
  countTiles,
  discardHint,
  getPlayerView,
  kindOf,
  waitingKinds,
  type HandReview,
  type ReviewMove,
  type VerdictGrade,
} from '../../engine';
import { describeEvent, relationOf, tileName } from '../format';
import { Tile } from '../tiles/Tile';
import { MeldView } from '../game/TileGroups';
import { ClaimOptionsTable, DangerBadge, OptionsTable } from './HintPanel';

type Filter = 'all' | 'mine' | 'flagged';

const GRADE_LABEL: Record<VerdictGrade, string> = {
  best: 'Best',
  good: 'Fine',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
};

function moveText(m: ReviewMove, names: string[], seat: number): string {
  const nameOf = (s: number) => names[s];
  const a = m.action;
  if (a.type === 'claim' && a.seat === seat && a.decision.type === 'pass') {
    const step = m.before.hand!.step;
    return step.type === 'claims' || step.type === 'robKong' ? `You passed on ${tileName(step.tile)}` : 'You passed';
  }
  const lines = m.events
    .map((e) => (e.type === 'draw' && e.seat === seat ? `You drew ${tileName(e.tile)}` : describeEvent(e, nameOf)))
    .filter((x): x is string => !!x);
  return lines.join(' · ');
}

function isFlagged(m: ReviewMove): boolean {
  return !!m.dealtIn || m.verdict?.grade === 'mistake' || m.verdict?.grade === 'inaccuracy';
}

interface ReviewModalProps {
  review: HandReview;
  onClose: () => void;
}

export function ReviewModal({ review, onClose }: ReviewModalProps) {
  const seat = review.seat;
  const names = review.moves[0].after.players.map((p) => p.name);
  const [filter, setFilter] = useState<Filter>(review.mistakes + review.inaccuracies > 0 ? 'flagged' : 'mine');
  const visible = useMemo(() => {
    const keep = (m: ReviewMove) => {
      if (filter === 'flagged') return isFlagged(m);
      if (filter === 'mine') return !!m.verdict || !!m.dealtIn;
      // Hide moves with nothing visible to say (silent passes, others' hidden draws).
      return moveText(m, names, seat) !== '';
    };
    return review.moves.filter(keep);
  }, [review, filter, seat, names]);
  const [selected, setSelected] = useState<number>(() => visible[0]?.index ?? 0);
  const current = review.moves.find((m) => m.index === selected) ?? review.moves[0];
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!visible.some((m) => m.index === selected) && visible.length) setSelected(visible[0].index);
  }, [visible, selected]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const i = visible.findIndex((m) => m.index === selected);
        const next = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? Math.min(visible.length - 1, i + 1) : Math.max(0, i - 1);
        if (visible[next]) setSelected(visible[next].index);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, selected, onClose]);

  return (
    <div className="modal-backdrop">
      <div className="modal review" role="dialog" aria-labelledby="review-title">
        <header className="modal-header">
          <div>
            <h2 id="review-title">Hand review</h2>
            <p className="muted small">
              {review.discards} discards · {review.claims} claim decision{review.claims === 1 ? '' : 's'} · {review.mistakes} mistake
              {review.mistakes === 1 ? '' : 's'} · {review.inaccuracies} inaccurac{review.inaccuracies === 1 ? 'y' : 'ies'}, compared with
              the Hard bot's choice. Use the arrow keys to step through.
            </p>
          </div>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="segmented review-filter" role="radiogroup" aria-label="Show">
          {(
            [
              ['flagged', 'Flagged'],
              ['mine', 'My decisions'],
              ['all', 'All moves'],
            ] as const
          ).map(([f, label]) => (
            <button key={f} type="button" role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
              {label}
            </button>
          ))}
        </div>
        <div className="review-body">
          <ol className="review-list" ref={listRef}>
            {visible.length === 0 && <li className="muted small review-empty">Nothing flagged in this hand. Nice.</li>}
            {visible.map((m) => (
              <li key={m.index}>
                <button
                  type="button"
                  className={`review-item${m.index === selected ? ' on' : ''}`}
                  aria-current={m.index === selected}
                  onClick={() => setSelected(m.index)}
                >
                  <span className="review-index">{m.index}</span>
                  <span className="review-text">{moveText(m, names, seat)}</span>
                  {m.verdict && <span className={`grade ${m.verdict.grade}`}>{GRADE_LABEL[m.verdict.grade]}</span>}
                  {m.dealtIn && <span className="grade mistake">Dealt in</span>}
                </button>
              </li>
            ))}
          </ol>
          <MoveDetail move={current} seat={seat} names={names} />
        </div>
      </div>
    </div>
  );
}

function MoveDetail({ move, seat, names }: { move: ReviewMove; seat: number; names: string[] }) {
  const verdict = move.verdict;
  // Discard verdicts get the tile-by-tile treatment; claim verdicts their own table.
  const v = verdict?.kind === 'discard' ? verdict : undefined;
  const cv = verdict?.kind === 'claim' ? verdict : undefined;
  const hint = useMemo(() => (v ? discardHint(getPlayerView(move.before, seat)) : null), [move, seat, v]);
  const claimStep = move.before.hand?.step;
  const claimTile = cv && claimStep && (claimStep.type === 'claims' || claimStep.type === 'robKong') ? claimStep.tile : null;
  const state = verdict ? move.before : move.after;
  const hand = state.hand!;
  const discarded = move.action.type === 'discard' ? move.action.tile : null;
  const mine = [...hand.players[seat].concealed].sort((a, b) => kindOf(a) - kindOf(b) || a - b);

  return (
    <section className="review-detail" aria-live="polite">
      <h3>{moveText(move, names, seat)}</h3>
      {v && (
        <div className={`verdict ${v.grade}`}>
          <strong>{GRADE_LABEL[v.grade]}.</strong>{' '}
          {v.grade === 'best'
            ? 'This is the recommended discard.'
            : v.reason || `Close enough to the recommendation (${tileName(v.recommended.tile)}).`}
        </div>
      )}
      {cv && (
        <div className={`verdict ${cv.grade}`}>
          <strong>{GRADE_LABEL[cv.grade]}.</strong>{' '}
          {cv.grade === 'best' ? 'This is the recommended decision.' : cv.reason || 'A reasonable alternative to the recommendation.'}
          {cv.grade !== 'best' && <> Recommended: {cv.advice.headline} {cv.advice.details.join(' ')}</>}
        </div>
      )}
      {move.dealtIn && <div className="verdict mistake">This tile completed another player's winning hand.</div>}

      <h4>{v ? 'Your hand before discarding' : cv ? 'Your hand when the tile was offered' : 'Your hand'}</h4>
      {claimTile !== null && (
        <p className="claim-tile-line">
          Tile offered: <Tile tile={claimTile} size="md" highlight />
        </p>
      )}
      <div className="tile-row review-hand">
        {mine.map((t) => (
          <Tile
            key={t}
            tile={t}
            size="md"
            flagged={t === discarded && !!v && (v.grade === 'mistake' || v.grade === 'inaccuracy')}
            selected={t === discarded && !!v && (v.grade === 'best' || v.grade === 'good')}
            suggested={!!v && v.grade !== 'best' && kindOf(t) === v.recommended.kind && t === mine.find((x) => kindOf(x) === v.recommended.kind)}
          />
        ))}
        {hand.players[seat].melds.map((m, i) => (
          <MeldView key={i} meld={m} size="sm" />
        ))}
      </div>
      {v && (
        <p className="muted small review-key">
          <span className="key flagged" /> your discard
          {v.grade !== 'best' && (
            <>
              {' '}
              <span className="key suggested" /> recommended ({tileName(v.recommended.tile)})
            </>
          )}
        </p>
      )}
      {hint && <OptionsTable options={hint.options} chosen={v?.chosen.kind} />}
      {cv && <ClaimOptionsTable options={cv.advice.options} recommended={cv.recommended} chosen={cv.chosen} />}
      {v && v.grade !== 'best' && (
        <p className="muted small">
          Your discard: {v.chosen.shanten <= 0 ? 'ready' : `${v.chosen.shanten} from ready`}, {v.chosen.accepting} useful tiles,
          danger <DangerBadge level={v.chosen.dangerLevel} />.
        </p>
      )}

      <h4>The other players at this point</h4>
      <div className="review-opponents">
        {[1, 2, 3].map((o) => {
          const st = (seat + o) % 4;
          const p = hand.players[st];
          const waits = waitingKinds(countTiles(p.concealed), p.melds.length);
          return (
            <div key={st} className="review-opp">
              <div className="review-opp-head">
                <strong>{names[st]}</strong> <span className="muted small">{relationOf(st, seat).toLowerCase()}</span>
                {waits.length > 0 && p.concealed.length % 3 === 1 && (
                  <span className="ready-badge" title="One tile from a complete hand (it may still be short of the minimum faan)">
                    ready: waiting on{' '}
                    {waits.map((k) => (
                      <Tile key={k} kind={k} size="sm" />
                    ))}
                  </span>
                )}
              </div>
              <div className="tile-row">
                {[...p.concealed]
                  .sort((a, b) => kindOf(a) - kindOf(b) || a - b)
                  .map((t) => (
                    <Tile key={t} tile={t} size="sm" />
                  ))}
                {p.melds.map((m, i) => (
                  <MeldView key={i} meld={m} size="sm" />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
