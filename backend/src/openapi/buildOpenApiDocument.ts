import { OpenAPIRegistry, OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { loginSchema, registerSchema } from '../schemas/auth.schemas';
import { bookSchema } from '../schemas/booking.schemas';
import { idParamSchema } from '../schemas/common.schemas';
import {
  addSeatsSchema,
  createEventSchema,
  listQuerySchema,
  searchQuerySchema,
  updateEventSchema,
} from '../schemas/event.schemas';
import {
  bookingSchema,
  dataOf,
  errorResponseSchema,
  eventSchema,
  loginResultSchema,
  pageOf,
  publicUserSchema,
} from './responseSchemas';

export type OpenApiDocument = ReturnType<OpenApiGeneratorV3['generateDocument']>;

const EVENT_ID = '3f2b8a52-6d1e-4c53-9a47-0a9d9a7d1c11';
const BOOKING_ID = '9b1c2f0e-8d34-4f6a-a1b2-5c7e4d3f2a10';
const USER_ID = '5d8e7c3a-1b2f-4e9d-8a6c-7f0b3e2d1c40';
const WHEN = '2027-01-20T14:30:00.000Z';

const eventExample = {
  id: EVENT_ID,
  code: 'MUM-ROCK-01',
  name: 'Winter Indie Night (Demo)',
  venue: 'Jio World Garden, Mumbai',
  category: 'CONCERT',
  startsAt: WHEN,
  ticketPriceInPaise: 149900,
  totalSeats: 500,
  seatsAvailable: 498,
  createdAt: '2026-12-11T10:00:00.000Z',
  updatedAt: '2026-12-11T10:05:00.000Z',
};

const bookingExample = {
  id: BOOKING_ID,
  bookingReference: 'EB-7K3QX9M2D4VHT8WA',
  tickets: 2,
  unitPriceInPaise: 149900,
  totalPriceInPaise: 299800,
  status: 'CONFIRMED',
  bookedAt: '2026-12-11T10:05:00.000Z',
  cancelledAt: null,
  event: {
    id: EVENT_ID,
    code: eventExample.code,
    name: eventExample.name,
    venue: eventExample.venue,
    category: eventExample.category,
    startsAt: WHEN,
  },
};

const userExample = {
  id: USER_ID,
  name: 'Akash',
  email: 'akash@example.com',
  role: 'USER',
  createdAt: '2026-12-11T10:00:00.000Z',
};

const paginationExample = { page: 1, pageSize: 12, total: 1, totalPages: 1 };

const bearer = [{ bearerAuth: [] }];

/** A JSON response with an example. */
function jsonResponse(description: string, schema: z.ZodType, example: unknown) {
  return { description, content: { 'application/json': { schema, example } } };
}

/** An error response: always the shared ErrorResponse body, with the code this case returns. */
function failure(description: string, code: string, message: string, details?: unknown) {
  return jsonResponse(description, errorResponseSchema, {
    error: { code, message, ...(details ? { details } : {}) },
  });
}

const unauthorized = failure(
  'No token, or a malformed, expired or invalid one, or the user no longer exists',
  'UNAUTHORIZED',
  'Authentication required',
);
const forbidden = failure(
  'The caller is signed in but is not an administrator',
  'FORBIDDEN',
  'Administrator access required',
);
const invalid = (description: string, field: string, message: string) =>
  failure(description, 'VALIDATION_ERROR', 'Request validation failed', [{ field, message }]);
const badId = invalid('The id in the path is not a valid UUID', 'id', 'id must be a valid UUID');
const rateLimited = failure(
  'Too many attempts from this address; try again later',
  'RATE_LIMITED',
  'Too many attempts. Please try again later.',
);
const eventNotFound = failure('No event has this id', 'EVENT_NOT_FOUND', 'Event not found');

const body = (schema: z.ZodType) => ({
  required: true,
  content: { 'application/json': { schema } },
});

/**
 * The OpenAPI document, generated from the same Zod schemas the routes validate with, so a
 * request rule changed there changes the documentation too. The drift test checks that every
 * mounted route is described here, with the right security and error responses.
 */
export function buildOpenApiDocument(): OpenApiDocument {
  const registry = new OpenAPIRegistry();

  registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });

  // ---- Health ----
  registry.registerPath({
    method: 'get',
    path: '/api/health',
    tags: ['Health'],
    summary: 'Check that the API and its database are up',
    description:
      'Public. If the database cannot be reached the status is 503 with `{ "status": "unavailable" }`.',
    responses: {
      200: jsonResponse('The API and the database are up', z.object({ status: z.literal('ok') }), {
        status: 'ok',
      }),
    },
  });

  // ---- Authentication ----
  registry.registerPath({
    method: 'post',
    path: '/api/auth/register',
    tags: ['Authentication'],
    summary: 'Create an account',
    description:
      'Public and rate limited. Always creates a USER: there is no role field, and an unknown field is refused.',
    request: { body: body(registerSchema) },
    responses: {
      201: jsonResponse('The account was created', dataOf(z.object({ user: publicUserSchema })), {
        data: { user: userExample },
      }),
      400: invalid('The body failed validation', 'password', 'Password must contain a digit'),
      409: failure(
        'This email is already registered',
        'EMAIL_ALREADY_REGISTERED',
        'This email is already registered',
      ),
      429: rateLimited,
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/auth/login',
    tags: ['Authentication'],
    summary: 'Log in and receive a token',
    description:
      'Public and rate limited. The same error is returned for an unknown email and a wrong password.',
    request: { body: body(loginSchema) },
    responses: {
      200: jsonResponse('Logged in', dataOf(loginResultSchema), {
        data: { token: 'eyJhbGciOiJIUzI1NiIs...', expiresIn: 3600, user: userExample },
      }),
      400: invalid('The body failed validation', 'email', 'Enter a valid email address'),
      401: failure('Wrong email or password', 'INVALID_CREDENTIALS', 'Invalid email or password'),
      429: rateLimited,
    },
  });

  // ---- Events ----
  registry.registerPath({
    method: 'get',
    path: '/api/events',
    tags: ['Events'],
    summary: 'List upcoming events',
    description:
      'Events that have not started, soonest first. Events that have started are never listed here; an administrator sees them at GET /api/admin/events.',
    security: bearer,
    request: { query: listQuerySchema },
    responses: {
      200: jsonResponse('A page of upcoming events', pageOf(eventSchema), {
        data: [eventExample],
        pagination: paginationExample,
      }),
      400: invalid('A query parameter is invalid', 'pageSize', 'pageSize must be at most 50'),
      401: unauthorized,
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/events/search',
    tags: ['Events'],
    summary: 'Search upcoming events',
    description:
      'All filters are optional and combine with AND. `name` and `venue` match part of the text, ignoring case. `minPrice` and `maxPrice` are in paise (100 paise = ₹1) and must be at most 2147483647, the largest number the database holds; a larger value is a 400. `from` and `to` are ISO 8601 instants with a time zone and are inclusive. Only upcoming events are ever returned.',
    security: bearer,
    request: { query: searchQuerySchema },
    responses: {
      200: jsonResponse('A page of matching upcoming events', pageOf(eventSchema), {
        data: [eventExample],
        pagination: paginationExample,
      }),
      400: invalid(
        'A query parameter is invalid',
        'maxPrice',
        'maxPrice must not be less than minPrice',
      ),
      401: unauthorized,
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/events',
    tags: ['Events (admin)'],
    summary: 'Create an event',
    description:
      'Administrators only. The code is trimmed and upper-cased. `startsAt` must be in the future and carry a time zone. All seats start available.',
    security: bearer,
    request: { body: body(createEventSchema) },
    responses: {
      201: jsonResponse('The event was created', dataOf(eventSchema), { data: eventExample }),
      400: invalid('The body failed validation', 'startsAt', 'The event must start in the future'),
      401: unauthorized,
      403: forbidden,
      409: failure(
        'Another event has this code',
        'EVENT_CODE_EXISTS',
        'An event with this code already exists',
      ),
    },
  });

  registry.registerPath({
    method: 'put',
    path: '/api/events/{id}',
    tags: ['Events (admin)'],
    summary: 'Update an event',
    description:
      'Administrators only. Edits the details only: seats change through add-seats, and sending `totalSeats` or `seatsAvailable` is refused. Existing bookings keep the price they were made at. Refused once the event has started (EVENT_STARTED), whatever the new start time, and nothing is changed; the check and the change are one atomic step.',
    security: bearer,
    request: { params: idParamSchema, body: body(updateEventSchema) },
    responses: {
      200: jsonResponse('The updated event', dataOf(eventSchema), { data: eventExample }),
      400: badId,
      401: unauthorized,
      403: forbidden,
      404: eventNotFound,
      409: failure(
        'The event has started (EVENT_STARTED), or another event has this code (EVENT_CODE_EXISTS)',
        'EVENT_STARTED',
        'This event has already started, so it can no longer be edited',
      ),
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/events/{id}',
    tags: ['Events (admin)'],
    summary: 'Delete an event',
    description:
      'Administrators only. Refused while any booking exists for the event, including cancelled ones.',
    security: bearer,
    request: { params: idParamSchema },
    responses: {
      204: { description: 'The event was deleted' },
      400: badId,
      401: unauthorized,
      403: forbidden,
      404: eventNotFound,
      409: failure(
        'The event has bookings',
        'EVENT_HAS_BOOKINGS',
        'This event has bookings and cannot be deleted',
      ),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/events/{id}/add-seats',
    tags: ['Events (admin)'],
    summary: 'Add seats to an event',
    description:
      'Administrators only. Raises `totalSeats` and `seatsAvailable` by the same amount in one atomic step. Refused once the event has started (EVENT_STARTED) or if the total would pass 1,000,000 (SEAT_LIMIT_EXCEEDED).',
    security: bearer,
    request: { params: idParamSchema, body: body(addSeatsSchema) },
    responses: {
      200: jsonResponse('The updated event', dataOf(eventSchema), {
        data: { ...eventExample, totalSeats: 550, seatsAvailable: 548 },
      }),
      400: invalid('The body failed validation', 'seats', 'Add at least 1 seat'),
      401: unauthorized,
      403: forbidden,
      404: eventNotFound,
      409: failure(
        'The event has started (EVENT_STARTED), or the total would pass 1,000,000 seats (SEAT_LIMIT_EXCEEDED)',
        'SEAT_LIMIT_EXCEEDED',
        'An event can have at most 1000000 seats',
      ),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/admin/events',
    tags: ['Events (admin)'],
    summary: 'List every event, including ones that have started',
    description: 'Administrators only. The public list hides events that have started.',
    security: bearer,
    request: { query: listQuerySchema },
    responses: {
      200: jsonResponse('A page of events', pageOf(eventSchema), {
        data: [eventExample],
        pagination: paginationExample,
      }),
      400: invalid('A query parameter is invalid', 'page', 'page must be at least 1'),
      401: unauthorized,
      403: forbidden,
    },
  });

  // ---- Bookings ----
  registry.registerPath({
    method: 'post',
    path: '/api/events/{id}/book',
    tags: ['Bookings'],
    summary: 'Book tickets for an event',
    description:
      'Books 1 to 10 tickets for the signed-in user. Seats are taken atomically, so two people can never get the last seat. The price is fixed at booking time. Refused with EVENT_STARTED, EVENT_SOLD_OUT or INSUFFICIENT_SEATS (409).',
    security: bearer,
    request: { params: idParamSchema, body: body(bookSchema) },
    responses: {
      201: jsonResponse('The booking was confirmed', dataOf(bookingSchema), {
        data: bookingExample,
      }),
      400: invalid('The body failed validation', 'tickets', 'Book at least 1 ticket'),
      401: unauthorized,
      404: eventNotFound,
      409: failure(
        'The event has started (EVENT_STARTED), is sold out (EVENT_SOLD_OUT) or has too few seats (INSUFFICIENT_SEATS)',
        'INSUFFICIENT_SEATS',
        'Only 1 seat(s) remaining',
      ),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/bookings/me',
    tags: ['Bookings'],
    summary: 'List my bookings',
    description: "Only the signed-in user's bookings, newest first, with a summary of each event.",
    security: bearer,
    responses: {
      200: jsonResponse("The caller's bookings", dataOf(z.array(bookingSchema)), {
        data: [bookingExample],
      }),
      401: unauthorized,
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/bookings/{id}/cancel',
    tags: ['Bookings'],
    summary: 'Cancel my booking',
    description:
      "Owner only: someone else's booking answers 404, exactly like a booking that does not exist, so its existence is not revealed (administrators included). Refused if it is already cancelled (BOOKING_ALREADY_CANCELLED) or the event has started (EVENT_STARTED). The seats go back exactly once.",
    security: bearer,
    request: { params: idParamSchema },
    responses: {
      200: jsonResponse('The cancelled booking', dataOf(bookingSchema), {
        data: { ...bookingExample, status: 'CANCELLED', cancelledAt: '2026-12-12T09:00:00.000Z' },
      }),
      400: badId,
      401: unauthorized,
      404: failure(
        'No booking with this id belongs to the caller',
        'BOOKING_NOT_FOUND',
        'Booking not found',
      ),
      409: failure(
        'The booking is already cancelled (BOOKING_ALREADY_CANCELLED) or the event has started (EVENT_STARTED)',
        'BOOKING_ALREADY_CANCELLED',
        'This booking is already cancelled',
      ),
    },
  });

  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Event Ticket Booking API',
      version: '1.0.0',
      description: [
        'Browse events, book tickets and cancel them. Administrators manage events and seats.',
        '',
        '**To try protected endpoints:** call `POST /api/auth/login`, copy the `token`, click **Authorize** and paste it.',
        '',
        'Money is in **paise** (100 paise = ₹1). Times are ISO 8601 in UTC. Every success body is `{ "data": ... }`; every error body is `{ "error": { "code", "message", "details?" } }`.',
      ].join('\n'),
    },
  });
}
