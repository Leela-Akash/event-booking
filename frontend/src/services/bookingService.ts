import { apiClient } from './apiClient';
import type { Booking } from './types';

/**
 * Books tickets for an event as the signed-in user. The reply is the confirmed booking, with the
 * price it was made at. Only the number of tickets is sent: the server decides the user, the price
 * and the status, and refuses a request that tries to say more.
 */
export function bookEvent(
  eventId: string,
  tickets: number,
  options: { signal?: AbortSignal } = {},
): Promise<Booking> {
  return apiClient.post<Booking>(`/events/${encodeURIComponent(eventId)}/book`, {
    body: { tickets },
    signal: options.signal,
  });
}

/** The signed-in user's bookings, newest booked first, each with a summary of its event. Skeleton: none. */
export function listMyBookings(options: { signal?: AbortSignal } = {}): Promise<Booking[]> {
  void options;
  return Promise.resolve([]);
}

/**
 * Cancels one of the signed-in user's bookings and returns it as cancelled. The seats go back on
 * sale. Skeleton: resolves an empty booking, not a rejection, so a test fails on what it asserts.
 */
export function cancelBooking(
  bookingId: string,
  options: { signal?: AbortSignal } = {},
): Promise<Booking> {
  void bookingId;
  void options;
  return Promise.resolve({
    id: '',
    bookingReference: '',
    tickets: 0,
    unitPriceInPaise: 0,
    totalPriceInPaise: 0,
    status: 'CONFIRMED',
    bookedAt: '',
    cancelledAt: null,
    event: { id: '', code: '', name: '', venue: '', category: 'OTHER', startsAt: '' },
  });
}
