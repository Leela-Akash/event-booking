import { z } from 'zod';
import { EVENT_CATEGORIES, type Event } from '../types/event';
import type { Pagination } from '../types/pagination';
import type { PublicUser } from '../types/user';

/**
 * What the API sends back. Request rules are reused from the real validation schemas, but
 * nothing validates a response, so these describe the DTOs by hand. Each `satisfies` below
 * ties the keys to the TypeScript type the services return: a field added to or removed from
 * that type stops this file compiling until the documentation is updated too.
 */
const dateTime = z.iso.datetime();

const eventShape = {
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  venue: z.string(),
  category: z.enum(EVENT_CATEGORIES),
  startsAt: dateTime,
  ticketPriceInPaise: z.int(),
  totalSeats: z.int(),
  seatsAvailable: z.int(),
  createdAt: dateTime,
  updatedAt: dateTime,
} satisfies Record<keyof Event, z.ZodType>;

export const eventSchema = z.object(eventShape).meta({ id: 'Event' });

const eventSummaryShape = {
  id: eventShape.id,
  code: eventShape.code,
  name: eventShape.name,
  venue: eventShape.venue,
  category: eventShape.category,
  startsAt: eventShape.startsAt,
};

export const eventSummarySchema = z.object(eventSummaryShape).meta({ id: 'EventSummary' });

export const bookingSchema = z
  .object({
    id: z.uuid(),
    bookingReference: z.string(),
    tickets: z.int(),
    unitPriceInPaise: z.int(),
    totalPriceInPaise: z.int(),
    status: z.enum(['CONFIRMED', 'CANCELLED']),
    bookedAt: dateTime,
    cancelledAt: dateTime.nullable(),
    event: eventSummarySchema,
  })
  .meta({ id: 'Booking' });

const publicUserShape = {
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  role: z.enum(['USER', 'ADMIN']),
  createdAt: dateTime,
} satisfies Record<keyof PublicUser, z.ZodType>;

export const publicUserSchema = z.object(publicUserShape).meta({ id: 'User' });

const paginationShape = {
  page: z.int(),
  pageSize: z.int(),
  total: z.int(),
  totalPages: z.int(),
} satisfies Record<keyof Pagination, z.ZodType>;

export const paginationSchema = z.object(paginationShape).meta({ id: 'Pagination' });

export const errorResponseSchema = z
  .object({
    error: z.object({
      code: z.string().meta({ description: 'A stable machine-readable code' }),
      message: z.string().meta({ description: 'A message for people' }),
      details: z
        .array(z.object({ field: z.string(), message: z.string() }))
        .optional()
        .meta({ description: 'Present on VALIDATION_ERROR: which fields failed and why' }),
    }),
  })
  .meta({ id: 'ErrorResponse' });

/** `{ data: ... }`: every success body wraps its payload. */
export const dataOf = <T extends z.ZodType>(schema: T) => z.object({ data: schema });

export const pageOf = <T extends z.ZodType>(schema: T) =>
  z.object({ data: z.array(schema), pagination: paginationSchema });

export const loginResultSchema = z
  .object({
    token: z.string().meta({ description: 'JWT to send as "Authorization: Bearer <token>"' }),
    expiresIn: z.int().meta({ description: 'Seconds until the token expires' }),
    user: publicUserSchema,
  })
  .meta({ id: 'LoginResult' });
