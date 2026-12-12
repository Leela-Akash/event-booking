import { http, HttpResponse } from 'msw';
import { ApiError } from '../../src/services/apiError';
import { bookEvent } from '../../src/services/bookingService';
import { insufficientSeats } from '../msw/bookingCopy';
import { acceptBookings, bookingFor } from '../msw/bookingHandlers';
import { makeEvent } from '../msw/factories';
import { apiUrl, failure, unauthorized } from '../msw/handlers';
import { server, trackRequests } from '../msw/server';
import { onlyRequest, seedSession } from '../utils/session';

describe('bookEvent', () => {
  const event = makeEvent();

  beforeEach(() => {
    seedSession({ token: 'book-token' });
  });

  it('posts to /events/<id>/book with the token and exactly the number of tickets', async () => {
    server.use(acceptBookings(event));
    const { requests } = trackRequests();

    await bookEvent(event.id, 3);

    const request = onlyRequest(requests);
    expect(request.method).toBe('POST');
    expect(request.url.pathname).toBe(`/api/events/${event.id}/book`);
    expect(request.headers.get('Authorization')).toBe('Bearer book-token');
    expect(request.headers.get('Content-Type')).toBe('application/json');
    // The API refuses any other field, so nothing but the number goes: no price, no user.
    expect(JSON.parse(await request.body())).toEqual({ tickets: 3 });
  });

  it('returns the booking of the reply, with the price it was made at', async () => {
    const booking = bookingFor(event, 2, { unitPriceInPaise: 150_000, totalPriceInPaise: 300_000 });
    server.use(
      http.post(apiUrl(`/events/${event.id}/book`), () =>
        HttpResponse.json({ data: booking }, { status: 201 }),
      ),
    );

    expect(await bookEvent(event.id, 2)).toEqual(booking);
  });

  it("fails with the server's error, status, code and message intact", async () => {
    const refusal = insufficientSeats(1, 3);
    server.use(
      http.post(apiUrl(`/events/${event.id}/book`), () =>
        failure(refusal.status, refusal.code, refusal.message),
      ),
    );

    const error = await bookEvent(event.id, 3).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_SEATS',
      message: 'Only 1 seat(s) remaining, but 3 requested',
    });
  });

  it('reports a dropped connection as a network error, not as a refusal', async () => {
    server.use(http.post(apiUrl(`/events/${event.id}/book`), () => HttpResponse.error()));

    const error = await bookEvent(event.id, 1).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('can be cancelled, and then fails with the abort, not with a server error', async () => {
    server.use(http.post(apiUrl(`/events/${event.id}/book`), () => unauthorized()));
    const controller = new AbortController();
    controller.abort();

    const error = await bookEvent(event.id, 1, { signal: controller.signal }).catch(
      (e: unknown) => e,
    );

    expect(error).not.toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe('AbortError');
  });
});
