import { z } from 'zod';

// SKELETON: accepts anything shaped roughly right. It trims nothing, normalises nothing,
// coerces nothing and ignores unknown keys. Replaced in the GREEN commit.
export const createEventSchema = z.looseObject({
  code: z.string(),
  name: z.string(),
  venue: z.string(),
  category: z.string(),
  startsAt: z.string(),
  ticketPriceInPaise: z.number(),
  totalSeats: z.number(),
});

export const updateEventSchema = z.looseObject({
  code: z.string(),
  name: z.string(),
  venue: z.string(),
  category: z.string(),
  startsAt: z.string(),
  ticketPriceInPaise: z.number(),
});

export const listQuerySchema = z.looseObject({});

export const searchQuerySchema = z.looseObject({});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
export type SearchQuery = z.infer<typeof searchQuerySchema>;
