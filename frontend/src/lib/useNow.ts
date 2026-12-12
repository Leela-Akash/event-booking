import { useSyncExternalStore } from 'react';
import { subscribeToTicker } from './ticker';

/** The time now in milliseconds, whole seconds, kept current by the shared one-second clock. */
export function useNow(): number {
  return useSyncExternalStore(subscribeToTicker, () => Math.floor(Date.now() / 1000) * 1000);
}
