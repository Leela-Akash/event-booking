import type { EventCategory } from '../types/event';

/** One demo event, before it is stored. Seats available start equal to totalSeats. */
export interface SeedEvent {
  code: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPriceInPaise: number;
  totalSeats: number;
}

// SKELETON: no events. Replaced in the GREEN commit of the seed group.
export function buildSeedEvents(now: Date): SeedEvent[] {
  void now;
  return [];
}
