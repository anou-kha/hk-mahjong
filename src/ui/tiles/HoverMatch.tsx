import { useEffect, useState } from 'react';

/**
 * Highlight every visible copy of the tile under the pointer. Tiles carry a
 * `data-k` (kind) attribute; one document listener tracks the hovered kind and
 * a single injected CSS rule highlights the matches, so hovering never
 * re-renders the tiles themselves.
 */
export function HoverMatch({ enabled }: { enabled: boolean }) {
  const [kind, setKind] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setKind(null);
      return;
    }
    const onOver = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-k]');
      setKind(el ? el.getAttribute('data-k') : null);
    };
    const clear = () => setKind(null);
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerleave', clear);
    window.addEventListener('blur', clear);
    return () => {
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerleave', clear);
      window.removeEventListener('blur', clear);
    };
  }, [enabled]);

  if (!enabled || kind === null || !/^\d+$/.test(kind)) return null;
  return (
    <style>{`
      .tile[data-k="${kind}"] .tile-face { fill: var(--match-soft); stroke: var(--match); stroke-width: 3.5; }
      .tile[data-k="${kind}"].dim { opacity: 0.75; }
      .tile[data-k="${kind}"] { filter: drop-shadow(0 0 3px var(--match-glow)); }
    `}</style>
  );
}
