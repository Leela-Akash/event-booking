import type { ApiEvent } from '../services/types';

/** What a visitor can do with an event right now. */
export type EventStatus = 'available' | 'low' | 'soldout' | 'started';

type StatusInput = Pick<ApiEvent, 'startsAt' | 'seatsAvailable' | 'totalSeats'>;

const LOW_SEATS = 10;
const LOW_SHARE = 0.1;

/**
 * Started (booking is closed from the moment it begins, even if it is also sold out), sold out,
 * low on seats (10 seats or fewer, or 10 percent of the capacity or fewer, whichever is more),
 * or available.
 */
export function eventStatus(event: StatusInput, nowMs: number): EventStatus {
  // An unreadable start (NaN) is treated as started, so booking is never offered by mistake.
  if (!(Date.parse(event.startsAt) > nowMs)) return 'started';
  if (event.seatsAvailable <= 0) return 'soldout';
  if (event.seatsAvailable <= Math.max(LOW_SEATS, event.totalSeats * LOW_SHARE)) return 'low';
  return 'available';
}

/** The seats, in words, for a card or a dialog: "358 of 500 seats left", "Only 12 of 500 seats left". */
export function seatsLine(status: EventStatus, left: number, total: number): string {
  if (status === 'soldout') return 'No seats left';
  if (status === 'started') return 'Booking closed';
  return status === 'low'
    ? `Only ${left} of ${total} seats left`
    : `${left} of ${total} seats left`;
}
