import { useEffect, useRef, useState } from 'react';
import type { HandEvent, PlayerView } from '../../engine';
import { formatPoints, relationOf } from '../format';
import { useMotionSettings } from './motion';

interface Callout {
  id: number;
  seat: number;
  kind: 'pung' | 'chow' | 'kong' | 'win' | 'flower' | 'score-up' | 'score-down';
  big: string;
  small: string;
  delay: number;
}

const AREA = { You: 'bottom', Right: 'right', Across: 'top', Left: 'left' } as const;

function calloutFor(e: HandEvent): Omit<Callout, 'id' | 'delay'> | null {
  switch (e.type) {
    case 'claim':
      if (e.claim === 'pung') return { seat: e.seat, kind: 'pung', big: '碰', small: 'Pung!' };
      if (e.claim === 'chow') return { seat: e.seat, kind: 'chow', big: '上', small: 'Chow!' };
      return { seat: e.seat, kind: 'kong', big: '槓', small: 'Kong!' };
    case 'kong':
      return { seat: e.seat, kind: 'kong', big: '槓', small: e.kongType === 'concealed' ? 'Concealed kong!' : 'Kong!' };
    case 'win':
      return { seat: e.seat, kind: 'win', big: e.selfDrawn ? '自摸' : '食糊', small: e.selfDrawn ? 'Self-drawn!' : 'Win!' };
    case 'bonus':
      return { seat: e.seat, kind: 'flower', big: '花', small: 'Flower' };
    default:
      return null;
  }
}

/**
 * Shout-out bubbles by each seat when something happens (claims, kongs, wins,
 * flowers drawn during play), and floating score changes when a hand ends.
 * Driven purely by the event log, so nothing replays on reload.
 */
export function Callouts({ view, holdScores }: { view: PlayerView; holdScores: boolean }) {
  // At Full, the hand's closing sequence announces the win itself.
  const finales = useMotionSettings().level === 'full';
  const [items, setItems] = useState<Callout[]>([]);
  const seen = useRef<{ hand: number; count: number }>({ hand: view.handNumber, count: view.log.length });
  const nextId = useRef(1);
  const resultShown = useRef<number>(view.result ? view.handNumber : -1);
  const heldFor = useRef(-1);
  // Removal timers live outside the effect so a busy log can't cancel them.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    const log = view.log;
    if (seen.current.hand !== view.handNumber) seen.current = { hand: view.handNumber, count: 0 };
    const fresh = log.slice(seen.current.count);
    seen.current.count = log.length;
    // Flowers set aside during the deal aren't news; only those drawn in play.
    const firstDiscard = log.findIndex((e) => e.type === 'discard');
    const startIndex = log.length - fresh.length;
    const add: Callout[] = [];
    fresh.forEach((e, i) => {
      if (e.type === 'bonus' && (firstDiscard < 0 || startIndex + i < firstDiscard)) return;
      if (e.type === 'win' && finales) return;
      const c = calloutFor(e);
      if (c) add.push({ ...c, id: nextId.current++, delay: add.length * 120 });
    });
    // Score changes once the hand is over, after its closing sequence (which
    // starts in the same commit as the result, so wait to see it begin).
    if (holdScores) heldFor.current = view.handNumber;
    const ready = !finales || (heldFor.current === view.handNumber && !holdScores);
    if (view.result && ready && resultShown.current !== view.handNumber) {
      resultShown.current = view.handNumber;
      view.result.deltas.forEach((d, seat) => {
        if (d === 0) return;
        add.push({
          id: nextId.current++,
          seat,
          kind: d > 0 ? 'score-up' : 'score-down',
          big: formatPoints(d, true),
          small: '',
          delay: finales ? 150 : 450,
        });
      });
    }
    if (!add.length) return;
    setItems((cur) => [...cur, ...add]);
    const ids = new Set(add.map((a) => a.id));
    timers.current.push(setTimeout(() => setItems((cur) => cur.filter((c) => !ids.has(c.id))), 1900));
  }, [view.log, view.handNumber, view.result, holdScores, finales]);

  return (
    <div className="callouts" aria-live="polite">
      {items.map((c) => (
        <div
          key={c.id}
          className={`callout ${c.kind} at-${AREA[relationOf(c.seat, view.seat)]}`}
          style={{ animationDelay: `${c.delay}ms` }}
        >
          <span className="callout-big" lang={c.kind.startsWith('score') ? undefined : 'zh'}>
            {c.big}
          </span>
          {c.small && <span className="callout-small">{c.small}</span>}
        </div>
      ))}
    </div>
  );
}
