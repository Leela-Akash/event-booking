import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { apiUrl, failure } from './handlers';
import {
  makeAdmin,
  makeBooking,
  makeEvent,
  makeLoginResult,
  makePagination,
  makeUser,
  NOW,
} from './factories';
import { server, trackRequests } from './server';

/** These tests check the test tools themselves, so a later failure points at the app, not them. */
describe('MSW harness', () => {
  it('fails a request that no handler answers, with the MSW error rather than a network error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      await expect(fetch('http://api.test/api/not-a-real-route')).rejects.toThrow();

      expect(error).toHaveBeenCalledWith(
        expect.stringContaining('without a matching request handler'),
      );
      expect(warn).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
      warn.mockRestore();
    }
  });

  it('refuses a protected route with no token, in the real error shape', async () => {
    const response = await fetch(apiUrl('/events'));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
  });

  it('answers a protected route when a Bearer token is sent', async () => {
    const response = await fetch(apiUrl('/events'), { headers: { Authorization: 'Bearer abc' } });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toHaveLength(1);
    expect(body.pagination).toEqual(makePagination());
  });

  it('lets register, login and health through without a token', async () => {
    expect((await fetch(apiUrl('/health'))).status).toBe(200);
    expect((await fetch(apiUrl('/auth/login'), { method: 'POST' })).status).toBe(200);
    expect((await fetch(apiUrl('/auth/register'), { method: 'POST' })).status).toBe(201);
  });

  // The next test only means something if this one really installed an override first.
  let overrideInstalled = false;

  it('lets a test override one endpoint with server.use', async () => {
    server.use(
      http.get(apiUrl('/events'), () => failure(500, 'INTERNAL_ERROR', 'Something went wrong')),
    );

    expect(
      (await fetch(apiUrl('/events'), { headers: { Authorization: 'Bearer abc' } })).status,
    ).toBe(500);
    overrideInstalled = true;
  });

  it('forgets an override between tests', async () => {
    // Run on its own this would pass without testing anything, so it says so instead.
    expect(overrideInstalled, 'this test follows the one that installs the override').toBe(true);

    const response = await fetch(apiUrl('/events'), { headers: { Authorization: 'Bearer abc' } });

    expect(response.status).toBe(200);
  });

  it('records what the app sent: method, query string, header and body', async () => {
    const { requests, stop } = trackRequests();
    server.use(http.post(apiUrl('/events/:id/book'), () => HttpResponse.json({}, { status: 201 })));

    await fetch(`${apiUrl('/events/1/book')}?x=1`, {
      method: 'POST',
      headers: { Authorization: 'Bearer abc', 'Content-Type': 'application/json' },
      body: JSON.stringify({ tickets: 2 }),
    });
    stop();

    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe('POST');
    expect(requests[0]?.url.searchParams.get('x')).toBe('1');
    expect(requests[0]?.headers.get('authorization')).toBe('Bearer abc');
    expect(JSON.parse((await requests[0]?.body()) ?? '')).toEqual({ tickets: 2 });
  });

  it('runs under a fixed time zone, India Standard Time', () => {
    expect(new Date('2026-12-15T10:00:00.000Z').getHours()).toBe(15);
    expect(new Date('2026-12-15T10:00:00.000Z').getMinutes()).toBe(30);
    expect(NOW.toISOString()).toBe('2026-12-15T10:00:00.000Z');
  });

  it('points the API URL at the mock origin', () => {
    expect(import.meta.env.VITE_API_URL).toBe('http://api.test');
  });
});

describe('factories', () => {
  it('give each object a unique id', () => {
    expect(makeEvent().id).not.toBe(makeEvent().id);
    expect(makeUser().id).not.toBe(makeUser().id);
  });

  it('match the API shapes: the same keys the generated types require', () => {
    expect(Object.keys(makeEvent()).sort()).toEqual(
      [
        'category',
        'code',
        'createdAt',
        'id',
        'name',
        'seatsAvailable',
        'startsAt',
        'ticketPriceInPaise',
        'totalSeats',
        'updatedAt',
        'venue',
      ].sort(),
    );
    expect(Object.keys(makeBooking()).sort()).toEqual(
      [
        'bookedAt',
        'bookingReference',
        'cancelledAt',
        'event',
        'id',
        'status',
        'tickets',
        'totalPriceInPaise',
        'unitPriceInPaise',
      ].sort(),
    );
    expect(Object.keys(makeUser()).sort()).toEqual(['createdAt', 'email', 'id', 'name', 'role']);
    expect(Object.keys(makeLoginResult()).sort()).toEqual(['expiresIn', 'token', 'user']);
  });

  it('keep seats consistent and total = tickets x unit price', () => {
    expect(makeEvent({ totalSeats: 60 }).seatsAvailable).toBe(60);
    expect(makeBooking({ tickets: 3, unitPriceInPaise: 50_000 }).totalPriceInPaise).toBe(150_000);
  });

  it('start events in the future relative to the fixed now, and make an admin an ADMIN', () => {
    expect(new Date(makeEvent().startsAt).getTime()).toBeGreaterThan(NOW.getTime());
    expect(makeAdmin().role).toBe('ADMIN');
  });
});
