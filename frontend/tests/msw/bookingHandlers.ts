import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiEvent, Booking } from '../../src/services/types';
import { apiUrl, failure } from './handlers';
import { makeBooking } from './factories';

/** A confirmed booking of this event, made at the event's own price, as the API would answer. */
export function bookingFor(
  event: ApiEvent,
  tickets: number,
  overrides: Partial<Booking> = {},
): Booking {
  return makeBooking({
    tickets,
    unitPriceInPaise: event.ticketPriceInPaise,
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

/** Accepts every booking of this event: a confirmed booking of exactly the tickets asked for. */
export function acceptBookings(event: ApiEvent, overrides: Partial<Booking> = {}): HttpHandler {
  return http.post(apiUrl(`/events/${event.id}/book`), async ({ request }) => {
    const { tickets } = (await request.json()) as { tickets: number };
    return HttpResponse.json({ data: bookingFor(event, tickets, overrides) }, { status: 201 });
  });
}

/** Refuses every booking of this event with the given error. */
export function refuseBookings(
  event: ApiEvent,
  error: { status: number; code: string; message: string },
  details?: { field: string; message: string }[],
): HttpHandler {
  return http.post(apiUrl(`/events/${event.id}/book`), () =>
    failure(error.status, error.code, error.message, details),
  );
}
