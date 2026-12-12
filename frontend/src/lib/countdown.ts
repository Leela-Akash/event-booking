export type CountdownStyle = 'short' | 'long';

/**
 * How long until an event, in the two largest units that are not zero: short on cards
 * ("2d 4h", "11h 20m", "45m"), long in dialogs ("2 days 4 hours", "11 hours 20 minutes",
 * "45 minutes"). Under a minute it says "Starting soon", and at or after the start it says
 * "Event started". Skeleton: says nothing.
 */
export function formatCountdown(remainingMs: number, style: CountdownStyle = 'short'): string {
  void remainingMs;
  void style;
  return '';
}
