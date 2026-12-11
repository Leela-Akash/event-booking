import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  makeAdmin,
  makeBooking,
  makeErrorBody,
  makeEvent,
  makeLoginResult,
  makePagination,
  makeUser,
} from './factories';

/** The API origin the tests run against; `vite.config.ts` points VITE_API_URL here. */
export const API_ORIGIN = 'http://api.test';
export const apiUrl = (path: string): string => `${API_ORIGIN}/api${path}`;

/** A JSON error exactly as the real API shapes it: `{ error: { code, message, details? } }`. */
export function failure(
  status: number,
  code: string,
  message: string,
  details?: { field: string; message: string }[],
): Response {
  return HttpResponse.json(makeErrorBody(code, message, details), { status });
}

/** The real API's answer for a missing or unusable token. */
export function unauthorized(): Response {
  return failure(401, 'UNAUTHORIZED', 'Authentication required');
}

/** True when the request carries an `Authorization: Bearer <something>` header. */
export function hasBearer(request: Request): boolean {
  return /^Bearer\s+\S+/.test(request.headers.get('authorization') ?? '');
}

/**
 * Default answers for every endpoint, so a test only overrides what it is about. Like the real
 * API, every route except register, login and health refuses a request with no Bearer token.
 * They are canned and have no memory: a test that needs behaviour over time uses `server.use`.
 */
export const defaultHandlers: HttpHandler[] = [
  http.get(apiUrl('/health'), () => HttpResponse.json({ status: 'ok' })),

  http.post(apiUrl('/auth/register'), () =>
    HttpResponse.json({ data: { user: makeUser() } }, { status: 201 }),
  ),
  http.post(apiUrl('/auth/login'), () => HttpResponse.json({ data: makeLoginResult() })),

  http.get(apiUrl('/events'), ({ request }) =>
    hasBearer(request)
      ? HttpResponse.json({ data: [makeEvent()], pagination: makePagination() })
      : unauthorized(),
  ),
  http.get(apiUrl('/events/search'), ({ request }) =>
    hasBearer(request)
      ? HttpResponse.json({ data: [makeEvent()], pagination: makePagination() })
      : unauthorized(),
  ),
  http.get(apiUrl('/admin/events'), ({ request }) =>
    hasBearer(request)
      ? HttpResponse.json({ data: [makeEvent()], pagination: makePagination() })
      : unauthorized(),
  ),
  http.post(apiUrl('/events'), ({ request }) =>
    hasBearer(request) ? HttpResponse.json({ data: makeEvent() }, { status: 201 }) : unauthorized(),
  ),
  http.put(apiUrl('/events/:id'), ({ request }) =>
    hasBearer(request) ? HttpResponse.json({ data: makeEvent() }) : unauthorized(),
  ),
  http.delete(apiUrl('/events/:id'), ({ request }) =>
    hasBearer(request) ? new HttpResponse(null, { status: 204 }) : unauthorized(),
  ),
  http.post(apiUrl('/events/:id/add-seats'), ({ request }) =>
    hasBearer(request) ? HttpResponse.json({ data: makeEvent() }) : unauthorized(),
  ),
  http.post(apiUrl('/events/:id/book'), ({ request }) =>
    hasBearer(request)
      ? HttpResponse.json({ data: makeBooking() }, { status: 201 })
      : unauthorized(),
  ),

  http.get(apiUrl('/bookings/me'), ({ request }) =>
    hasBearer(request) ? HttpResponse.json({ data: [makeBooking()] }) : unauthorized(),
  ),
  http.post(apiUrl('/bookings/:id/cancel'), ({ request }) =>
    hasBearer(request)
      ? HttpResponse.json({
          data: makeBooking({ status: 'CANCELLED', cancelledAt: new Date().toISOString() }),
        })
      : unauthorized(),
  ),
];

/** Convenience for tests that sign in as an admin through the default login handler. */
export const adminLogin = http.post(apiUrl('/auth/login'), () =>
  HttpResponse.json({ data: makeLoginResult({ user: makeAdmin() }) }),
);
