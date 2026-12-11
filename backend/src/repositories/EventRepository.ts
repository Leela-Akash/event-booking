import type { Event, EventCategory } from '../types/event';

export interface NewEvent {
  code: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPriceInPaise: number;
  totalSeats: number;
  seatsAvailable: number;
}

/** The fields an admin may edit. Seats are deliberately absent. */
export interface EventChanges {
  code: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPriceInPaise: number;
}

export interface EventFilters {
  name?: string;
  venue?: string;
  category?: EventCategory;
  from?: Date;
  to?: Date;
  minPrice?: number;
  maxPrice?: number;
}

export interface EventSearch {
  /** Only events starting strictly after this instant. Omitted means every event. */
  startsAfter?: Date;
  filters: EventFilters;
  page: number;
  pageSize: number;
}

export interface EventPage {
  items: Event[];
  /** Matches across all pages, not just this one. */
  total: number;
}

/** Thrown by a repository when the event code is taken, whatever the database. */
export class DuplicateEventCodeError extends Error {
  constructor() {
    super('Event code already exists');
    this.name = 'DuplicateEventCodeError';
  }
}

/** Thrown by a repository when a booking still points at the event being deleted. */
export class EventHasBookingsError extends Error {
  constructor() {
    super('Event has bookings');
    this.name = 'EventHasBookingsError';
  }
}

export interface EventRepository {
  /** Rejects with DuplicateEventCodeError if the code exists. */
  create(data: NewEvent): Promise<Event>;
  /** Resolves null if the event no longer exists. Rejects with DuplicateEventCodeError. */
  update(id: string, changes: EventChanges): Promise<Event | null>;
  findById(id: string): Promise<Event | null>;
  hasBookings(id: string): Promise<boolean>;
  /** Rejects with EventHasBookingsError if a booking exists. */
  delete(id: string): Promise<void>;
  /** Sorted by start time, then id, so pages are stable. */
  search(query: EventSearch): Promise<EventPage>;
}
