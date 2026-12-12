import { http, HttpResponse } from 'msw';
import { ApiError } from '../../src/services/apiError';
import {
  addSeats,
  createEvent,
  deleteEvent,
  listAllEvents,
  updateEvent,
  type EventInput,
  type NewEventInput,
} from '../../src/services/adminEventService';
import { ADMIN_ERRORS } from '../msw/adminCopy';
import { VALIDATION_FAILED } from '../msw/adminHandlers';
import { makeEvent, makePagination } from '../msw/factories';
import { apiUrl, failure, unauthorized } from '../msw/handlers';
import { server, trackRequests } from '../msw/server';
import { onlyRequest, seedSession } from '../utils/session';

const INPUT: EventInput = {
  code: 'JAZZ-01',
  name: 'Jazz Night',
  venue: 'Blue Frog, Mumbai',
  category: 'CONCERT',
  startsAt: '2026-12-20T14:00:00.000Z',
  ticketPriceInPaise: 49_950,
};
const NEW_INPUT: NewEventInput = { ...INPUT, totalSeats: 40 };

beforeEach(() => {
  seedSession({ token: 'admin-token' });
});

const abortedError = async (call: (signal: AbortSignal) => Promise<unknown>) => {
  const controller = new AbortController();
  controller.abort();
  return call(controller.signal).catch((e: unknown) => e);
};

describe('listAllEvents', () => {
  it('asks GET /admin/events with the token, and no query for the first page', async () => {
    const { requests } = trackRequests();

    await listAllEvents();

    const request = onlyRequest(requests);
    expect(request.method).toBe('GET');
    expect(request.url.pathname).toBe('/api/admin/events');
    expect(request.url.search).toBe('');
    expect(request.headers.get('Authorization')).toBe('Bearer admin-token');
  });

  it('asks for the page it is given', async () => {
    const { requests } = trackRequests();

    await listAllEvents({ page: 3 });

    expect(onlyRequest(requests).url.search).toBe('?page=3');
  });

  it('returns the events and the pagination of the reply', async () => {
    const events = [makeEvent({ name: 'A' }), makeEvent({ name: 'B' })];
    const pagination = makePagination({ page: 2, total: 14, totalPages: 2 });
    server.use(
      http.get(apiUrl('/admin/events'), () => HttpResponse.json({ data: events, pagination })),
    );

    expect(await listAllEvents({ page: 2 })).toEqual({ data: events, pagination });
  });

  it("fails with the server's error intact, and with the abort when cancelled", async () => {
    server.use(
      http.get(apiUrl('/admin/events'), () => failure(403, 'FORBIDDEN', 'Administrators only')),
    );

    const refused = await listAllEvents().catch((e: unknown) => e);
    const aborted = await abortedError((signal) => listAllEvents({}, { signal }));

    expect(refused).toBeInstanceOf(ApiError);
    expect(refused).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(aborted).not.toBeInstanceOf(ApiError);
    expect((aborted as Error).name).toBe('AbortError');
  });
});

describe('createEvent', () => {
  it('posts the event as JSON to /events with the token, and returns the event made', async () => {
    const made = makeEvent({ name: 'Jazz Night', totalSeats: 40, seatsAvailable: 40 });
    server.use(
      http.post(apiUrl('/events'), () => HttpResponse.json({ data: made }, { status: 201 })),
    );
    const { requests } = trackRequests();

    const result = await createEvent(NEW_INPUT);

    const request = onlyRequest(requests);
    expect(request.method).toBe('POST');
    expect(request.url.pathname).toBe('/api/events');
    expect(request.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(request.headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(await request.body())).toEqual(NEW_INPUT);
    expect(result).toEqual(made);
  });

  it.each([
    ['a code that exists', ADMIN_ERRORS.codeExists, undefined],
    [
      'fields that are wrong',
      VALIDATION_FAILED,
      [{ field: 'startsAt', message: 'Start time must be in the future' }],
    ],
  ])("fails with the server's error for %s, details intact", async (_name, refusal, details) => {
    server.use(
      http.post(apiUrl('/events'), () =>
        failure(refusal.status, refusal.code, refusal.message, details),
      ),
    );

    const error = await createEvent(NEW_INPUT).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ ...refusal, details });
  });
});

describe('updateEvent', () => {
  const event = makeEvent();

  it('puts the details as JSON to /events/<id> and returns the event as saved', async () => {
    const saved = { ...event, name: 'Jazz Night' };
    server.use(http.put(apiUrl('/events/:id'), () => HttpResponse.json({ data: saved })));
    const { requests } = trackRequests();

    const result = await updateEvent(event.id, INPUT);

    const request = onlyRequest(requests);
    expect(request.method).toBe('PUT');
    expect(request.url.pathname).toBe(`/api/events/${event.id}`);
    expect(request.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(JSON.parse(await request.body())).toEqual(INPUT);
    expect(result).toEqual(saved);
  });

  it("fails with the server's not-found error intact", async () => {
    server.use(
      http.put(apiUrl('/events/:id'), () =>
        failure(404, ADMIN_ERRORS.notFound.code, ADMIN_ERRORS.notFound.message),
      ),
    );

    expect(await updateEvent(event.id, INPUT).catch((e: unknown) => e)).toMatchObject(
      ADMIN_ERRORS.notFound,
    );
  });
});

describe('deleteEvent', () => {
  const event = makeEvent();

  it('sends DELETE /events/<id> with the token and no body, and resolves with nothing', async () => {
    server.use(http.delete(apiUrl('/events/:id'), () => new HttpResponse(null, { status: 204 })));
    const { requests } = trackRequests();

    const result = await deleteEvent(event.id);

    const request = onlyRequest(requests);
    expect(request.method).toBe('DELETE');
    expect(request.url.pathname).toBe(`/api/events/${event.id}`);
    expect(request.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(await request.body()).toBe('');
    expect(result).toBeUndefined();
  });

  it('fails with the has-bookings 409 intact', async () => {
    server.use(
      http.delete(apiUrl('/events/:id'), () =>
        failure(409, ADMIN_ERRORS.hasBookings.code, ADMIN_ERRORS.hasBookings.message),
      ),
    );

    const error = await deleteEvent(event.id).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject(ADMIN_ERRORS.hasBookings);
  });

  it('can be cancelled, and then fails with the abort', async () => {
    server.use(http.delete(apiUrl('/events/:id'), () => unauthorized()));

    const error = await abortedError((signal) => deleteEvent(event.id, { signal }));

    expect(error).toMatchObject({ name: 'AbortError' });
  });
});

describe('addSeats', () => {
  const event = makeEvent();

  it('posts only the number of seats to /events/<id>/add-seats, and returns the event with its new counts', async () => {
    const grown = { ...event, totalSeats: 550, seatsAvailable: 550 };
    server.use(
      http.post(apiUrl('/events/:id/add-seats'), () => HttpResponse.json({ data: grown })),
    );
    const { requests } = trackRequests();

    const result = await addSeats(event.id, 50);

    const request = onlyRequest(requests);
    expect(request.method).toBe('POST');
    expect(request.url.pathname).toBe(`/api/events/${event.id}/add-seats`);
    expect(request.headers.get('Authorization')).toBe('Bearer admin-token');
    // The server refuses a body that says anything else, so nothing else is sent.
    expect(JSON.parse(await request.body())).toEqual({ seats: 50 });
    expect(result).toEqual(grown);
  });

  it.each([
    ['started', ADMIN_ERRORS.eventStarted],
    ['over the limit', ADMIN_ERRORS.seatLimit],
    ['gone', ADMIN_ERRORS.notFound],
  ])("fails with the server's %s error intact", async (_name, refusal) => {
    server.use(
      http.post(apiUrl('/events/:id/add-seats'), () =>
        failure(refusal.status, refusal.code, refusal.message),
      ),
    );

    const error = await addSeats(event.id, 10).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject(refusal);
  });

  it('reports a dropped connection as a network error', async () => {
    server.use(http.post(apiUrl('/events/:id/add-seats'), () => HttpResponse.error()));

    expect(await addSeats(event.id, 10).catch((e: unknown) => e)).toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });
});
