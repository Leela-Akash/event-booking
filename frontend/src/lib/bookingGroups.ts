import type { Booking } from '../services/types';

export interface BookingGroups {
  /** Confirmed bookings for events that have not started, the soonest event first. */
  upcoming: Booking[];
  /** Everything else: events that have started and cancelled bookings, the latest event first. */
  past: Booking[];
}

/**
 * Sorts a person's bookings into "upcoming" and "past and cancelled". An event that starts at this
 * very instant has started. The input is not changed. Skeleton: nothing in either group.
 */
export function groupBookings(bookings: readonly Booking[], nowMs: number): BookingGroups {
  void bookings;
  void nowMs;
  return { upcoming: [], past: [] };
}

/** A booking can be cancelled while it is confirmed and its event has not started. Skeleton: never. */
export function canCancelBooking(booking: Booking, nowMs: number): boolean {
  void booking;
  void nowMs;
  return false;
}
