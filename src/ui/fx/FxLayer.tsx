import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerView } from '../../engine';
import { currentMotion } from '../motion/motion';
import { cuesFor, finaleDuration, finaleFor } from './cues';
import { handStart, playCue, playFinale } from './effects';
import { loadRidiculous, ridiculousNow } from './lazyRidiculous';
import { fx } from './stage';

const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

interface FxLayerProps {
  view: PlayerView;
  /** Told when a finale starts and ends, so the result window can wait for it. */
  onFinale: (playing: boolean) => void;
}

/**
 * The overlay that game effects are drawn on, and the bridge from the event
 * log to them. Only new events play: nothing replays on reload, and a game
 * restored at the end of a hand goes straight to its result.
 */
export function FxLayer({ view, onFinale }: FxLayerProps) {
  const [playing, setPlaying] = useState(false);
  const seen = useRef({ hand: view.handNumber, count: view.log.length });
  const finaleDone = useRef(view.result ? view.handNumber : -1);
  const wind = useRef(view.prevailingWind);
  const onFinaleRef = useRef(onFinale);
  onFinaleRef.current = onFinale;

  // Ridiculous Mode: get the creatures' first-draw cost out of the way early.
  const ridiculous = currentMotion().ridiculous;
  // With Ridiculous Mode on, fetch its effects and get the creatures ready.
  useEffect(() => {
    if (!ridiculous) return;
    let gone = false;
    let stop = () => {};
    loadRidiculous()
      .then((r) => {
        if (!gone) stop = r.warmCreaturesSoon();
      })
      .catch(() => {});
    return () => {
      gone = true;
      stop();
    };
  }, [ridiculous]);

  // A new hand opens with a small card; the first one too, if it's just been dealt.
  const announced = useRef(-1);
  useEffect(() => {
    if (view.result || announced.current === view.handNumber) return;
    if (view.log.some((e) => e.type === 'discard')) return;
    announced.current = view.handNumber;
    const newRound = view.prevailingWind !== wind.current;
    wind.current = view.prevailingWind;
    handStart({ wind: view.prevailingWind, hand: view.handNumber, newRound });
  }, [view.handNumber, view.prevailingWind, view.log, view.result]);

  // Ridiculous Mode: a gold trail follows the turn round the table.
  const activeSeat = view.step?.type === 'discard' ? view.step.seat : null;
  const lastActive = useRef(activeSeat);
  useEffect(() => {
    const before = lastActive.current;
    lastActive.current = activeSeat;
    if (activeSeat === null || before === null || activeSeat === before) return;
    if (currentMotion().ridiculous) ridiculousNow()?.turnTrail(activeSeat);
  }, [activeSeat]);

  // Layout effect: effects start before the browser paints the new state, so
  // a tile that should fly in never flashes in its final place first.
  useLayoutEffect(() => {
    if (seen.current.hand !== view.handNumber) seen.current = { hand: view.handNumber, count: 0 };
    const cues = cuesFor(view.log, seen.current.count);
    seen.current.count = view.log.length;
    for (const c of cues) if (c.kind !== 'win') playCue(c);

    if (!view.result || finaleDone.current === view.handNumber) return;
    finaleDone.current = view.handNumber;
    const m = currentMotion();
    if (m.level !== 'full') return;

    const f = finaleFor(view.result, view.log, view.seat);
    const total = finaleDuration(f, m);
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      setPlaying(false);
      onFinaleRef.current(false);
    };
    // Whatever happens, the result appears.
    const guard = setTimeout(() => {
      fx.skip();
      done();
    }, total + 1500);
    setPlaying(true);
    onFinaleRef.current(true);
    // Clear anything still playing from the last moves (a kong's dragon and
    // thunder, say) so the finale starts on a quiet stage.
    fx.skip();
    playFinale(
      f,
      view.players.map((p) => p.name),
      total,
    ).then(done, done);
  }, [view.log, view.handNumber, view.result, view.seat, view.players]);

  // Effects are placed for the layout they started in. If the window really
  // changes shape (a phone turned, a window resized; not a mobile address bar
  // sliding away), clear them, which takes a finale straight to the result.
  useEffect(() => {
    let w = window.innerWidth;
    let h = window.innerHeight;
    const onResize = () => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      if (Math.abs(nw - w) < 40 && Math.abs(nh - h) < nh * 0.15) return;
      w = nw;
      h = nh;
      fx.skip();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // While a finale plays, any click, tap or Esc/Space/Enter skips it. The
  // listener doesn't block anything: the click still does what it would.
  const skip = useCallback(() => fx.skip(), []);
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        skip();
      }
    };
    window.addEventListener('pointerdown', skip, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', skip, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [playing, skip]);

  return (
    <>
      <BackCanvas />
      <FxStage>{playing && <div className="fx-skip">{TOUCH ? 'Tap to skip' : 'Click or press Esc to skip'}</div>}</FxStage>
    </>
  );
}

/** A canvas beneath the board (see .fx-back), for creatures behind the table. */
function BackCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    fx.mountBack(ref.current);
    return () => fx.mountBack(null);
  }, []);
  return <canvas className="fx-back" ref={ref} aria-hidden="true" />;
}

/** The overlay itself: effects draw here while it is mounted. */
export function FxStage({ children }: { children?: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const creatures = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    fx.mount(root.current, canvas.current, creatures.current);
    return () => fx.release();
  }, []);
  return (
    <div className="fx-layer" ref={root} aria-hidden="true">
      <canvas className="fx-canvas" ref={creatures} />
      <canvas className="fx-canvas" ref={canvas} />
      {children}
    </div>
  );
}
