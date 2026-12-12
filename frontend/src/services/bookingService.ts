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
