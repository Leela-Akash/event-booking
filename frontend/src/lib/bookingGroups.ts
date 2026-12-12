import type { Booking } from '../services/types';

export interface BookingGroups {
  /** Confirmed bookings for events that have not started, the soonest event first. */
  upcoming: Booking[];
  /** Everything else: events that have started and cancelled bookings, the latest event first. */
  past: Booking[];
}

const startOf = (booking: Booking) => Date.parse(booking.event.startsAt);

/** A booking can be cancelled while it is confirmed and its event has not started. */
export function canCancelBooking(booking: Booking, nowMs: number): boolean {
  // An unreadable start (NaN) fails the comparison, so cancelling is never offered by mistake.
  return booking.status === 'CONFIRMED' && startOf(booking) > nowMs;
}

/**
 * Sorts a person's bookings into "upcoming" and "past and cancelled". An event that starts at this
 * very instant has started. The input is not changed; bookings for the same moment keep the order
 * they came in, which is newest booked first.
 */
export function groupBookings(bookings: readonly Booking[], nowMs: number): BookingGroups {
  const upcoming: Booking[] = [];
  const past: Booking[] = [];
  for (const booking of bookings) {
    (canCancelBooking(booking, nowMs) ? upcoming : past).push(booking);
  }
  // Array.prototype.sort is stable, so equal starts stay in the order they came.
  upcoming.sort((a, b) => startOf(a) - startOf(b));
  past.sort((a, b) => startOf(b) - startOf(a));
  return { upcoming, past };
}
