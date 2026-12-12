import { useSyncExternalStore } from 'react';
import { EVENT_STARTED, formatCountdown, type CountdownStyle } from './countdown';
import { subscribeToTicker } from './ticker';

export interface Countdown {
  /** The text from formatCountdown. */
  label: string;
  /** True from the moment the event begins. */
  started: boolean;
}

/**
 * A live countdown to an instant. The snapshot is the text itself, so the component renders again
 * only when the words change (once a minute for most of the time), not on every tick.
 */
export function useCountdown(startsAt: string, style: CountdownStyle = 'short'): Countdown {
  const label = useSyncExternalStore(subscribeToTicker, () =>
    formatCountdown(Date.parse(startsAt) - Date.now(), style),
  );
  return { label, started: label === EVENT_STARTED };
}
