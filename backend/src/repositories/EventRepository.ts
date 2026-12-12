import type { Event, EventCategory } from '../types/event';
import type { Tx } from './TransactionRunner';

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
  /**
   * Edits the event in ONE conditional statement: only if it exists and starts after `now`.
   * Resolves null if it changed nothing (the event is missing, or has started), so the check
   * and the change cannot be separated by the event starting in between. Rejects with
   * DuplicateEventCodeError.
   */
  update(id: string, changes: EventChanges, now: Date): Promise<Event | null>;
  /** Inside the given transaction when there is one. */
  findById(id: string, tx?: Tx): Promise<Event | null>;
  /**
   * Takes `tickets` seats in ONE conditional statement: only if the event has that many
   * seats left and starts after `now`. Resolves true if it did, false if it changed nothing.
   * The check and the decrement cannot be separated, so two buyers cannot both take the last
   * seat.
   */
  reserveSeats(id: string, tickets: number, now: Date, tx?: Tx): Promise<boolean>;
  /**
   * Gives `tickets` seats back with an atomic increment. Callers do this only after a booking
   * was cancelled by the conditional update, so a booking's seats are restored at most once.
   */
  restoreSeats(id: string, tickets: number, now: Date, tx?: Tx): Promise<void>;
  /**
   * Adds `seats` to BOTH totalSeats and seatsAvailable in ONE statement, only if the event
   * starts after `now` and the new total stays within MAX_TOTAL_SEATS. Resolves the updated
   * event, or null if it changed nothing (the event is missing, has started, or would pass the
   * limit). Atomic increments checked in the same statement, never read-then-write, so
   * simultaneous additions all count and two of them cannot together pass the limit.
   */
  addSeats(id: string, seats: number, now: Date): Promise<Event | null>;
  hasBookings(id: string): Promise<boolean>;
  /** Rejects with EventHasBookingsError if a booking exists. */
  delete(id: string): Promise<void>;
  /** Sorted by start time, then id, so pages are stable. */
  search(query: EventSearch): Promise<EventPage>;
}
