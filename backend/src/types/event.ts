/** Mirrors the EventCategory enum in prisma/schema.prisma, without importing Prisma. */
export const EVENT_CATEGORIES = [
  'CONCERT',
  'CONFERENCE',
  'SPORTS',
  'THEATRE',
  'FESTIVAL',
  'OTHER',
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

/** An event never has more seats than this, whether created with them or grown by add-seats. */
export const MAX_TOTAL_SEATS = 1_000_000;

export interface Event {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPriceInPaise: number;
  totalSeats: number;
  seatsAvailable: number;
  createdAt: Date;
  updatedAt: Date;
}
