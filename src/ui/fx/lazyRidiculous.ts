/** Fetches Ridiculous Mode's effects (ridiculousPack.ts) when they're first wanted. */

export type RidiculousPack = typeof import('./ridiculousPack');

let pack: RidiculousPack | null = null;
let loading: Promise<RidiculousPack> | null = null;

export function loadRidiculous(): Promise<RidiculousPack> {
  loading ??= import('./ridiculousPack').then(
    (m) => (pack = m),
    (e: unknown) => {
      // Offline, say: try again next time.
      loading = null;
      throw e;
    },
  );
  return loading;
}

/**
 * The pack if it has arrived. Small effects can't wait for it: until then they
 * play the Normal way, and this starts the download.
 */
export function ridiculousNow(): RidiculousPack | null {
  if (!pack) loadRidiculous().catch(() => {});
  return pack;
}
