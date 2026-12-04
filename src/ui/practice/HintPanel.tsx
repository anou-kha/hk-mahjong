import type { ClaimDecision, ClaimHint, ClaimOptionInfo, DiscardHint, DiscardOptionInfo } from '../../engine';
import { Tile } from '../tiles/Tile';

export function DangerBadge({ level }: { level: DiscardOptionInfo['dangerLevel'] }) {
  return <span className={`danger-badge ${level}`}>{level}</span>;
}

function fromReady(s: number): string {
  return s <= 0 ? 'ready' : String(s);
}

/** A table of the top discard options: shanten, accepting tiles and danger. */
export function OptionsTable({ options, chosen }: { options: DiscardOptionInfo[]; chosen?: number }) {
  return (
    <table className="options-table">
      <thead>
        <tr>
          <th>Discard</th>
          <th className="num" title="Tiles from ready (shanten)">From ready</th>
          <th className="num" title="Unseen tiles that improve the hand (or win, when ready)">Useful tiles</th>
          <th>Danger</th>
        </tr>
      </thead>
      <tbody>
        {options.map((o, i) => (
          <tr key={o.kind} className={o.kind === chosen ? 'chosen' : i === 0 ? 'best' : undefined}>
            <td>
              <Tile kind={o.kind} size="sm" /> {i === 0 && <span className="small muted">best</span>}
              {o.kind === chosen && i !== 0 && <span className="small muted">yours</span>}
            </td>
            <td className="num" title={o.deadReady ? "Ready, but no wait reaches the minimum faan" : undefined}>{o.deadReady ? "ready, can’t win" : fromReady(o.shanten)}</td>
            <td className="num">{o.accepting}</td>
            <td>
              <DangerBadge level={o.dangerLevel} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface HintPanelProps {
  hint: DiscardHint | null;
  claimHint: ClaimHint | null;
  /** You have a decision to make (discard or claim). */
  available: boolean;
  onRequest: () => void;
}

export function HintPanel({ hint, claimHint, available, onRequest }: HintPanelProps) {
  if (!available) return <p className="muted small">Hints are available when you have a decision to make: a discard or a claim.</p>;
  if (claimHint) return <ClaimHintPanel hint={claimHint} />;
  if (!hint) {
    return (
      <div className="hint-empty">
        <p className="muted small">Stuck? Get the recommended move with the reasons behind it.</p>
        <button className="btn" onClick={onRequest}>
          Show hint <kbd>H</kbd>
        </button>
      </div>
    );
  }
  return (
    <div className={`hint${hint.fold ? ' fold' : ''}`}>
      <p className="hint-headline">
        <Tile kind={hint.best.kind} size="sm" suggested /> {hint.headline}
      </p>
      {hint.details.map((d, i) => (
        <p key={i} className="hint-detail">
          {d}
        </p>
      ))}
      <OptionsTable options={hint.options} />
    </div>
  );
}

const same = (a: ClaimDecision, b: ClaimDecision) => a.type === b.type && (a.type !== 'chow' || (b.type === 'chow' && a.low === b.low));

/** Claim options: what each choice does to the hand. */
export function ClaimOptionsTable({
  options,
  recommended,
  chosen,
}: {
  options: ClaimOptionInfo[];
  recommended: ClaimDecision;
  chosen?: ClaimDecision;
}) {
  return (
    <table className="options-table">
      <thead>
        <tr>
          <th>Choice</th>
          <th className="num" title="Tiles from ready afterwards (shanten)">From ready</th>
          <th className="num" title="Unseen tiles that improve the hand afterwards">Useful tiles</th>
          <th className="num" title="Estimated faan of the finished hand">Faan</th>
        </tr>
      </thead>
      <tbody>
        {options.map((o) => {
          const isRec = same(o.decision, recommended);
          const isMine = chosen && same(o.decision, chosen);
          return (
            <tr key={o.label} className={isMine && !isRec ? 'chosen' : isRec ? 'best' : undefined}>
              <td>
                {o.label} {isRec && <span className="small muted">best</span>}
                {isMine && !isRec && <span className="small muted">yours</span>}
                {o.thenDiscard !== null && (
                  <span className="small muted then-discard">
                    then discard <Tile kind={o.thenDiscard} size="xs" />
                  </span>
                )}
              </td>
              <td className="num">{o.shanten < 0 ? 'win' : fromReady(o.shanten)}</td>
              <td className="num">{o.shanten < 0 ? '–' : o.accepting}</td>
              <td className="num">{o.faan < 0 ? '–' : o.shanten < 0 ? o.faan : `~${Math.max(0, Math.round(o.faan))}`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Advice for a claim prompt. */
export function ClaimHintPanel({ hint }: { hint: ClaimHint }) {
  return (
    <div className="hint">
      <p className="hint-headline">{hint.headline}</p>
      {hint.details.map((d, i) => (
        <p key={i} className="hint-detail">
          {d}
        </p>
      ))}
      <ClaimOptionsTable options={hint.options} recommended={hint.recommended} />
    </div>
  );
}
