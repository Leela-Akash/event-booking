import { http, HttpResponse } from 'msw';
import { ApiError } from '../../src/services/apiError';
import { cancelBooking, listMyBookings } from '../../src/services/bookingService';
import { makeBooking } from '../msw/factories';
import { apiUrl, failure, unauthorized } from '../msw/handlers';
import { cancelled } from '../msw/bookingsHandlers';
import { CANCEL_ERRORS } from '../msw/cancelCopy';
import { server, trackRequests } from '../msw/server';
import { onlyRequest, seedSession } from '../utils/session';

beforeEach(() => {
  seedSession({ token: 'mine-token' });
});

describe('listMyBookings', () => {
  it('asks GET /bookings/me with the token and nothing else', async () => {
    const { requests } = trackRequests();

    await listMyBookings();

    const request = onlyRequest(requests);
    expect(request.method).toBe('GET');
    expect(request.url.pathname).toBe('/api/bookings/me');
    expect(request.url.search).toBe('');
    expect(request.headers.get('Authorization')).toBe('Bearer mine-token');
  });

  it('returns the bookings of the reply, in the order the server gave them', async () => {
    const [first, second] = [
      makeBooking(),
      makeBooking({ bookingReference: 'EB-0000000000000002' }),
    ];
    server.use(
      http.get(apiUrl('/bookings/me'), () => HttpResponse.json({ data: [first, second] })),
    );

    expect(await listMyBookings()).toEqual([first, second]);
  });

  it('returns an empty list for no bookings', async () => {
    server.use(http.get(apiUrl('/bookings/me'), () => HttpResponse.json({ data: [] })));
    const { requests } = trackRequests();

    expect(await listMyBookings()).toEqual([]);
    // It asked, rather than answering an empty list by itself.
    expect(requests).toHaveLength(1);
  });

  it("fails with the server's error intact", async () => {
    server.use(
      http.get(apiUrl('/bookings/me'), () =>
        failure(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.'),
      ),
    );

    const error = await listMyBookings().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
  });

  it('can be cancelled, and then fails with the abort, not with a server error', async () => {
    server.use(http.get(apiUrl('/bookings/me'), () => unauthorized()));
    const controller = new AbortController();
    controller.abort();

    const error = await listMyBookings({ signal: controller.signal }).catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe('AbortError');
  });
});

describe('cancelBooking', () => {
  const booking = makeBooking();

  it('posts to /bookings/<id>/cancel with the token and no body', async () => {
    server.use(
      http.post(apiUrl('/bookings/:id/cancel'), () =>
        HttpResponse.json({ data: cancelled(booking) }),
      ),
    );
    const { requests } = trackRequests();

    await cancelBooking(booking.id);

    const request = onlyRequest(requests);
    expect(request.method).toBe('POST');
    expect(request.url.pathname).toBe(`/api/bookings/${booking.id}/cancel`);
    expect(request.headers.get('Authorization')).toBe('Bearer mine-token');
    // Nothing to say but which booking: the server decides the rest.
    expect(await request.body()).toBe('');
  });

  it('returns the booking as the server cancelled it', async () => {
    const done = cancelled(booking);
    server.use(http.post(apiUrl('/bookings/:id/cancel'), () => HttpResponse.json({ data: done })));

    expect(await cancelBooking(booking.id)).toEqual(done);
  });

  it.each([
    ['already cancelled', CANCEL_ERRORS.alreadyCancelled],
    ['event started', CANCEL_ERRORS.eventStarted],
    ['not found', CANCEL_ERRORS.notFound],
  ])(
    "fails with the server's %s error, status, code and message intact",
    async (_name, refusal) => {
      server.use(
        http.post(apiUrl('/bookings/:id/cancel'), () =>
          failure(refusal.status, refusal.code, refusal.message),
        ),
      );

      const error = await cancelBooking(booking.id).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject(refusal);
    },
  );

  it('reports a dropped connection as a network error', async () => {
    server.use(http.post(apiUrl('/bookings/:id/cancel'), () => HttpResponse.error()));

    const error = await cancelBooking(booking.id).catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('can be cancelled, and then fails with the abort', async () => {
    server.use(http.post(apiUrl('/bookings/:id/cancel'), () => unauthorized()));
    const controller = new AbortController();
    controller.abort();

    const error = await cancelBooking(booking.id, { signal: controller.signal }).catch(
      (e: unknown) => e,
    );

    expect((error as Error).name).toBe('AbortError');
  });
});
