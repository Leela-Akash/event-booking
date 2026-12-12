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

/** The signed-in user's bookings, newest booked first, each with a summary of its event. */
export function listMyBookings(options: { signal?: AbortSignal } = {}): Promise<Booking[]> {
  return apiClient.get<Booking[]>('/bookings/me', { signal: options.signal });
}

/**
 * Cancels one of the signed-in user's bookings and returns it as cancelled. The seats go back on
 * sale. Nothing is sent but which booking: the server decides whether it may be cancelled.
 */
export function cancelBooking(
  bookingId: string,
  options: { signal?: AbortSignal } = {},
): Promise<Booking> {
  return apiClient.post<Booking>(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    signal: options.signal,
  });
}
