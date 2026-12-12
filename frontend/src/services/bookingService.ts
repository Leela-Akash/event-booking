import type { Booking } from './types';

/**
 * Books tickets for an event as the signed-in user. The reply is the confirmed booking, with the
 * price it was made at. Skeleton: resolves an empty booking, not a rejection, so a test fails on
 * what it asserts and not on an error of the stub's own.
 */
export function bookEvent(
  eventId: string,
  tickets: number,
  options: { signal?: AbortSignal } = {},
): Promise<Booking> {
  void eventId;
  void tickets;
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
