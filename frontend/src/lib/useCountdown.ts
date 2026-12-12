import type { CountdownStyle } from './countdown';

export interface Countdown {
  /** The text from formatCountdown. */
  label: string;
  /** True from the moment the event begins. */
  started: boolean;
}

/**
 * A live countdown to an instant. The component re-renders only when the text changes, not on
 * every tick. Skeleton: says nothing and never starts.
 */
export function useCountdown(startsAt: string, style: CountdownStyle = 'short'): Countdown {
  void startsAt;
  void style;
  return { label: '', started: false };
}
