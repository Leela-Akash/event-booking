import { z } from 'zod';
import { EVENT_CATEGORIES, MAX_TOTAL_SEATS } from '../types/event';

// Prices are integer paise, capped so that price x 10 tickets fits comfortably in an Int.
const MAX_PRICE_IN_PAISE = 10_000_000;
export const DEFAULT_PAGE_SIZE = 12;
export const MAX_PAGE_SIZE = 50;

// An instant with an explicit timezone (Z or +05:30), turned into a Date. A time with no
// offset is ambiguous (the server cannot know whose clock it means), so it is refused.
const instant = z.iso
  .datetime({ offset: true, error: 'Must be an ISO 8601 date and time with a timezone offset' })
  .transform((value) => new Date(value));

// Trimmed first, so a value that is only spaces fails the length check.
const text = (label: string, max: number) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

// Normalised to upper case so codes are unique whatever the letter case typed.
const code = z
  .string({ error: 'Code is required' })
  .trim()
  .toUpperCase()
  .min(3, 'Code must be at least 3 characters')
  .max(32, 'Code must be at most 32 characters')
  .regex(/^[A-Z0-9][A-Z0-9_-]*$/, 'Code may only contain letters, digits, - and _');

const editableFields = {
  code,
  name: text('Name', 150),
  venue: text('Venue', 200),
  category: z.enum(EVENT_CATEGORIES, {
    error: `Category must be one of ${EVENT_CATEGORIES.join(', ')}`,
  }),
  startsAt: instant,
  ticketPriceInPaise: z
    .int({ error: 'Price must be a whole number of paise' })
    .min(0, 'Price cannot be negative')
    .max(MAX_PRICE_IN_PAISE, `Price must be at most ${MAX_PRICE_IN_PAISE} paise`),
};

// Strict: totalSeats and seatsAvailable are not editable fields. Sending them is a 400, so
// seats can only change through add-seats and can never be overwritten by an update.
export const updateEventSchema = z.strictObject(editableFields);

export const createEventSchema = z.strictObject({
  ...editableFields,
  totalSeats: z
    .int({ error: 'Total seats must be a whole number' })
    .min(1, 'An event needs at least 1 seat')
    .max(MAX_TOTAL_SEATS, `Total seats must be at most ${MAX_TOTAL_SEATS}`),
});

// One addition is capped well below the event limit, so a typo cannot add millions of seats.
const MAX_SEATS_PER_ADDITION = 100_000;

// Strict: an extra key such as totalSeats or seatsAvailable is a 400, so only `seats` can ever
// decide how the counts move.
export const addSeatsSchema = z.strictObject({
  seats: z
    .int({ error: 'Seats must be a whole number' })
    .min(1, 'Add at least 1 seat')
    .max(MAX_SEATS_PER_ADDITION, `Add at most ${MAX_SEATS_PER_ADDITION} seats at a time`),
});

// Query strings arrive as text. Only plain digits are accepted, so 1.5, -1, 1e3 and the
// empty string are refused before any conversion happens.
const wholeNumber = (label: string) =>
  z
    .string()
    .regex(/^\d+$/, `${label} must be a whole number`)
    .transform(Number)
    .pipe(z.int({ error: `${label} is too large` }));

// The price columns are 32-bit integers and the repository passes the filter straight into the
// query, so a larger number fails in the database and used to come back as a 500. An event never
// costs more than MAX_PRICE_IN_PAISE, so a filter this high matches nothing or everything anyway.
const MAX_INT32 = 2_147_483_647;
const priceFilter = (label: string) =>
  z
    .string()
    .regex(/^\d+$/, `${label} must be a whole number`)
    .transform(Number)
    .pipe(
      z
        .number({ error: `${label} must be at most ${MAX_INT32}` })
        .max(MAX_INT32, `${label} must be at most ${MAX_INT32}`),
    );

const pagination = {
  page: wholeNumber('page').pipe(z.int().min(1, 'page must be at least 1')).default(1),
  pageSize: wholeNumber('pageSize')
    .pipe(
      z
        .int()
        .min(1, 'pageSize must be at least 1')
        .max(MAX_PAGE_SIZE, `pageSize must be at most ${MAX_PAGE_SIZE}`),
    )
    .default(DEFAULT_PAGE_SIZE),
};

/** GET /events and GET /admin/events: pagination only. */
export const listQuerySchema = z.strictObject(pagination);

/** GET /events/search. Prices are in paise, like everywhere else in the API. */
export const searchQuerySchema = z
  .strictObject({
    name: text('name', 100).optional(),
    venue: text('venue', 100).optional(),
    category: z.enum(EVENT_CATEGORIES).optional(),
    from: instant.optional(),
    to: instant.optional(),
    minPrice: priceFilter('minPrice').optional(),
    maxPrice: priceFilter('maxPrice').optional(),
    ...pagination,
  })
  .superRefine((query, context) => {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      context.addIssue({
        code: 'custom',
        path: ['maxPrice'],
        message: 'maxPrice must not be less than minPrice',
      });
    }
    if (query.from && query.to && query.from.getTime() > query.to.getTime()) {
      context.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'to must not be before from',
      });
    }
  });

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type AddSeatsInput = z.infer<typeof addSeatsSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
export type SearchQuery = z.infer<typeof searchQuerySchema>;
