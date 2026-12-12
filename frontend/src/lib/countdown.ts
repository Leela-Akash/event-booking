export type CountdownStyle = 'short' | 'long';

export const STARTING_SOON = 'Starting soon';
export const EVENT_STARTED = 'Event started';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * How long until an event, in the two largest units, and a unit that is zero is left out: short
 * on cards ("2d 4h", "11h 20m", "45m"), long in dialogs ("2 days 4 hours", "11 hours 20 minutes",
 * "45 minutes"). Under a minute it says "Starting soon", and at or after the start it says
 * "Event started". Seconds are never shown, and the count rounds down.
 */
export function formatCountdown(remainingMs: number, style: CountdownStyle = 'short'): string {
  // Written so that a date that could not be read (NaN) counts as started and closes booking.
  if (!(remainingMs > 0)) return EVENT_STARTED;
  if (remainingMs < MINUTE) return STARTING_SOON;

  const days = Math.floor(remainingMs / DAY);
  const hours = Math.floor((remainingMs % DAY) / HOUR);
  const minutes = Math.floor((remainingMs % HOUR) / MINUTE);

  const units: [number, string, string][] =
    days > 0
      ? [
          [days, 'd', 'day'],
          [hours, 'h', 'hour'],
        ]
      : hours > 0
        ? [
            [hours, 'h', 'hour'],
            [minutes, 'm', 'minute'],
          ]
        : [[minutes, 'm', 'minute']];

  return units
    .filter(([amount]) => amount > 0)
    .map(([amount, short, long]) =>
      style === 'short' ? `${amount}${short}` : `${amount} ${long}${amount === 1 ? '' : 's'}`,
    )
    .join(' ');
}
