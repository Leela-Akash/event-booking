import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Booking } from '../../src/services/types';
import { afterNow, makeBooking, makeEvent, NOW } from './factories';
import { apiUrl, failure } from './handlers';

/** A booking whose event starts this many milliseconds from NOW (negative: it has started). */
export function bookingAt(
  name: string,
  startsInMs: number,
  overrides: Partial<Booking> = {},
): Booking {
  const event = makeEvent({ name, startsAt: afterNow(startsInMs) });
  return makeBooking({
    event: {
      id: event.id,
      code: event.code,
      name: event.name,
      venue: event.venue,
      category: event.category,
      startsAt: event.startsAt,
    },
    ...overrides,
  });
}

/** A booking reference that tells bookings apart in a test: EB-0000000000000007. */
export const ref = (n: number): string => `EB-${String(n).padStart(16, '0')}`;

/** The booking as the server returns it once cancelled. */
export function cancelled(booking: Booking): Booking {
  return { ...booking, status: 'CANCELLED', cancelledAt: NOW.toISOString() };
}

/** Answers GET /bookings/me with these bookings. */
export function listOf(...bookings: Booking[]): HttpHandler {
  return http.get(apiUrl('/bookings/me'), () => HttpResponse.json({ data: bookings }));
}

/** Answers GET /bookings/me with a different list each time it is asked; the last one repeats. */
export function listsOf(...lists: Booking[][]): HttpHandler {
  let call = 0;
  return http.get(apiUrl('/bookings/me'), () => {
    const bookings = lists[Math.min(call, lists.length - 1)]!;
    call += 1;
    return HttpResponse.json({ data: bookings });
  });
}

/** Accepts the cancel of any of these bookings, and answers with it cancelled. */
export function acceptCancels(...bookings: Booking[]): HttpHandler {
  return http.post(apiUrl('/bookings/:id/cancel'), ({ params }) => {
    const found = bookings.find((booking) => booking.id === params.id);
    return found
      ? HttpResponse.json({ data: cancelled(found) })
      : failure(404, 'BOOKING_NOT_FOUND', 'Booking not found');
  });
}

/** Refuses every cancel with the given error. */
export function refuseCancels(error: {
  status: number;
  code: string;
  message: string;
}): HttpHandler {
  return http.post(apiUrl('/bookings/:id/cancel'), () =>
    failure(error.status, error.code, error.message),
  );
}
