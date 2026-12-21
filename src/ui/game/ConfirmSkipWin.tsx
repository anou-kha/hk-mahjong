import { useEffect } from 'react';
import type { Action, PlayerView } from '../../engine';
import { relationOf } from '../format';
import { Tile } from '../tiles/Tile';

/** The win you could declare right now, if any. */
export function winAvailable(view: PlayerView): Action | undefined {
  return view.legal.find((a) => a.type === 'selfDrawWin' || (a.type === 'claim' && a.decision.type === 'win'));
}

/** An action that passes up a win that is available now. */
export function skipsWin(view: PlayerView, action: Action): boolean {
  if (action.type === 'selfDrawWin' || action.type === 'startHand') return false;
  if (action.type === 'claim' && action.decision.type === 'win') return false;
  return winAvailable(view) !== undefined;
}

function choiceLabel(action: Action): string {
  if (action.type === 'discard') return 'Discard';
  if (action.type === 'kong') return 'Kong';
  if (action.type === 'claim') return { pung: 'Pung', chow: 'Chow', kong: 'Kong', pass: 'Pass', win: 'Win' }[action.decision.type];
  return 'Continue';
}

interface ConfirmSkipWinProps {
  view: PlayerView;
  /** What you chose instead of winning. */
  action: Action;
  onWin: () => void;
  onProceed: () => void;
  onCancel: () => void;
}

/** "You could win here": asked before you pung, chow, kong, pass or discard instead. */
export function ConfirmSkipWin({ view, action, onWin, onProceed, onCancel }: ConfirmSkipWinProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const step = view.step;
  const claim = step && (step.type === 'claims' || step.type === 'robKong') ? step : null;
  const label = choiceLabel(action);

  return (
    <div className="modal-backdrop">
      <div className="modal confirm-win" role="alertdialog" aria-labelledby="confirm-win-title" aria-describedby="confirm-win-text">
        <h2 id="confirm-win-title">You can win here</h2>
        <p id="confirm-win-text">
          {claim ? (
            <>
              {relationOf(claim.seat, view.seat)}&rsquo;s {claim.type === 'robKong' ? 'kong tile' : 'discard'} <Tile tile={claim.tile} size="sm" /> completes
              your hand.
            </>
          ) : (
            'Your hand is complete: you can declare a self-drawn win.'
          )}{' '}
          {label} instead?
        </p>
        <footer className="modal-footer">
          <span />
          <div className="buttons">
            <button className="btn" onClick={onCancel}>
              Back
            </button>
            <button className="btn" onClick={onProceed}>
              {label} anyway
            </button>
            <button className="btn primary win" onClick={onWin} autoFocus>
              Win
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
