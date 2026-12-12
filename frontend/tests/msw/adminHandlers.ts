import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiEvent } from '../../src/services/types';
import { afterNow, DAY_MS, makeEvent, makePagination } from './factories';
import { apiUrl, failure } from './handlers';

export const PAGE_SIZE = 12;

/** An event on the admin table: its name tells it apart, its code is unique to it. */
export function eventNamed(name: string, overrides: Partial<ApiEvent> = {}): ApiEvent {
  const code = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return makeEvent({ name, code, ...overrides });
}

/** An event that started this many days ago. */
export const startedEvent = (name: string, overrides: Partial<ApiEvent> = {}): ApiEvent =>
  eventNamed(name, { startsAt: afterNow(-2 * DAY_MS), ...overrides });

/** Answers GET /admin/events with these events as the only page. */
export function adminList(...events: ApiEvent[]): HttpHandler {
  return http.get(apiUrl('/admin/events'), () =>
    HttpResponse.json({
      data: events,
      pagination: makePagination({
        total: events.length,
        totalPages: Math.max(1, Math.ceil(events.length / PAGE_SIZE)),
      }),
    }),
  );
}

/** Answers GET /admin/events?page=n with the nth of these pages, and the totals that go with them. */
export function adminPages(...pages: ApiEvent[][]): HttpHandler {
  return http.get(apiUrl('/admin/events'), ({ request }) => {
    const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
    return HttpResponse.json({
      data: pages[page - 1] ?? [],
      pagination: makePagination({
        page,
        total: pages.flat().length,
        totalPages: pages.length,
      }),
    });
  });
}

/** Answers GET /admin/events with a different list each time it is asked; the last one repeats. */
export function adminLists(...lists: ApiEvent[][]): HttpHandler {
  let call = 0;
  return http.get(apiUrl('/admin/events'), () => {
    const events = lists[Math.min(call, lists.length - 1)]!;
    call += 1;
    return HttpResponse.json({
      data: events,
      pagination: makePagination({ total: events.length }),
    });
  });
}

/** Accepts a create and answers with the event the body describes, all its seats available. */
export function acceptCreate(): HttpHandler {
  return http.post(apiUrl('/events'), async ({ request }) => {
    const body = (await request.json()) as Partial<ApiEvent>;
    return HttpResponse.json(
      { data: makeEvent({ ...body, seatsAvailable: body.totalSeats ?? 0 }) },
      { status: 201 },
    );
  });
}

/** Accepts an update of any of these events and answers with it changed as the body says. */
export function acceptUpdate(...events: ApiEvent[]): HttpHandler {
  return http.put(apiUrl('/events/:id'), async ({ params, request }) => {
    const found = events.find((event) => event.id === params.id);
    if (!found) return failure(404, 'EVENT_NOT_FOUND', 'Event not found');
    const body = (await request.json()) as Partial<ApiEvent>;
    return HttpResponse.json({ data: { ...found, ...body } });
  });
}

/** Accepts adding seats to any of these events and answers with both counts grown. */
export function acceptAddSeats(...events: ApiEvent[]): HttpHandler {
  return http.post(apiUrl('/events/:id/add-seats'), async ({ params, request }) => {
    const found = events.find((event) => event.id === params.id);
    if (!found) return failure(404, 'EVENT_NOT_FOUND', 'Event not found');
    const { seats } = (await request.json()) as { seats: number };
    return HttpResponse.json({
      data: {
        ...found,
        totalSeats: found.totalSeats + seats,
        seatsAvailable: found.seatsAvailable + seats,
      },
    });
  });
}

/** Accepts the delete of any event: 204, no body. */
export function acceptDelete(): HttpHandler {
  return http.delete(apiUrl('/events/:id'), () => new HttpResponse(null, { status: 204 }));
}

type Refusal = { status: number; code: string; message: string };

/** Refuses a create, update, delete or add-seats with the given error. */
export function refuse(
  action: 'create' | 'update' | 'delete' | 'addSeats',
  error: Refusal,
  details?: { field: string; message: string }[],
): HttpHandler {
  const reply = () => failure(error.status, error.code, error.message, details);
  switch (action) {
    case 'create':
      return http.post(apiUrl('/events'), reply);
    case 'update':
      return http.put(apiUrl('/events/:id'), reply);
    case 'delete':
      return http.delete(apiUrl('/events/:id'), reply);
    case 'addSeats':
      return http.post(apiUrl('/events/:id/add-seats'), reply);
  }
}

/** The 400 the API sends when fields are wrong: a general message and a message per field. */
export const VALIDATION_FAILED = {
  status: 400,
  code: 'VALIDATION_ERROR',
  message: 'Request validation failed',
} as const;
