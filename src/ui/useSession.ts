import { useSyncExternalStore } from 'react';
import type { GameSession, SessionSnapshot } from '../app/session';

export function useSession(session: GameSession): SessionSnapshot {
  return useSyncExternalStore(session.subscribe, session.getSnapshot);
}
