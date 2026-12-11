import { z } from 'zod';

// Business assumption, documented in the README: at most 10 tickets in one booking.
export const MAX_TICKETS_PER_BOOKING = 10;

// Strict, so a client cannot send userId, a price or a status. Those are decided by the
// server. z.int() refuses strings, fractions, NaN and Infinity instead of coercing them.
export const bookSchema = z.strictObject({
  tickets: z
    .int({ error: 'Tickets must be a whole number' })
    .min(1, 'Book at least 1 ticket')
    .max(
      MAX_TICKETS_PER_BOOKING,
      `You can book at most ${MAX_TICKETS_PER_BOOKING} tickets at once`,
    ),
});

export type BookInput = z.infer<typeof bookSchema>;
