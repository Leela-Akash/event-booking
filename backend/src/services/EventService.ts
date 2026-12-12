import { AppError } from '../errors/AppError';
import {
  DuplicateEventCodeError,
  EventHasBookingsError,
  type EventPage,
  type EventRepository,
  type EventSearch,
} from '../repositories/EventRepository';
import type {
  AddSeatsInput,
  CreateEventInput,
  ListQuery,
  SearchQuery,
  UpdateEventInput,
} from '../schemas/event.schemas';
import { MAX_TOTAL_SEATS, type Event } from '../types/event';
import type { Paginated } from '../types/pagination';
import type { Clock } from '../utils/clock';

const eventNotFound = () => new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
const editStarted = () =>
  new AppError(
    409,
    'EVENT_STARTED',
    'This event has already started, so it can no longer be edited',
  );
const codeExists = () =>
  new AppError(409, 'EVENT_CODE_EXISTS', 'An event with this code already exists');
const hasBookings = () =>
  new AppError(409, 'EVENT_HAS_BOOKINGS', 'This event has bookings and cannot be deleted');

function paginate(page: EventPage, query: { page: number; pageSize: number }): Paginated<Event> {
  return {
    items: page.items,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total: page.total,
      totalPages: Math.ceil(page.total / query.pageSize),
    },
  };
}

export class EventService {
  constructor(
    private readonly events: EventRepository,
    // Injected so "has it started?" is decided by one controllable clock, never new Date().
    private readonly clock: Clock,
  ) {}

  async create(input: CreateEventInput): Promise<Event> {
    this.assertStartsInFuture(input.startsAt);
    try {
      // Every seat is available until someone books one.
      return await this.events.create({ ...input, seatsAvailable: input.totalSeats });
    } catch (error) {
      throw this.translate(error);
    }
  }

  async update(id: string, input: UpdateEventInput): Promise<Event> {
    // Read once, so the checks, the update and its diagnosis agree on what "now" is.
    const now = this.clock();

    // Existence first, so a missing event is never reported as anything else; then whether it
    // has started, so a started event is never reported as a bad date.
    const event = await this.events.findById(id);
    if (!event) throw eventNotFound();
    if (event.startsAt.getTime() <= now.getTime()) throw editStarted();
    this.assertStartsInFuture(input.startsAt);

    let updated: Event | null;
    try {
      // ONE conditional statement: the event still exists and still has not started.
      updated = await this.events.update(id, input, now);
    } catch (error) {
      throw this.translate(error);
    }
    if (updated) return updated;

    // Nothing changed, so it was deleted, or it started, between the lookup and the update.
    const current = await this.events.findById(id);
    if (current && current.startsAt.getTime() <= now.getTime()) throw editStarted();
    throw eventNotFound();
  }

  async delete(id: string): Promise<void> {
    if (!(await this.events.findById(id))) throw eventNotFound();
    // The pre-check gives a clean 409; the repository's foreign-key error covers a booking
    // that arrives after this check.
    if (await this.events.hasBookings(id)) throw hasBookings();
    try {
      await this.events.delete(id);
    } catch (error) {
      throw this.translate(error);
    }
  }

  async addSeats(id: string, input: AddSeatsInput): Promise<Event> {
    // Read once, so the update and its diagnosis agree on what "now" is.
    const now = this.clock();

    // ONE conditional statement: the event exists, has not started, and stays within the seat
    // limit. Check and change cannot be separated, so simultaneous additions all count and two
    // of them cannot together pass the limit.
    const updated = await this.events.addSeats(id, input.seats, now);
    if (updated) return updated;

    // Nothing changed; say why. Missing first, then started, then the limit.
    const event = await this.events.findById(id);
    if (!event) throw eventNotFound();
    if (event.startsAt.getTime() <= now.getTime()) {
      throw new AppError(
        409,
        'EVENT_STARTED',
        'This event has already started, so seats can no longer be added',
      );
    }
    if (event.totalSeats + input.seats > MAX_TOTAL_SEATS) {
      throw new AppError(
        409,
        'SEAT_LIMIT_EXCEEDED',
        `An event can have at most ${MAX_TOTAL_SEATS} seats; this one has ${event.totalSeats}, ` +
          `so at most ${MAX_TOTAL_SEATS - event.totalSeats} more can be added`,
      );
    }
    // The event exists, is ahead and has room, yet nothing changed. No rule explains that, so
    // it is a bug or a broken database: a plain Error, which the handler turns into a 500,
    // never an invented 409 and never a silent success.
    throw new Error(`Adding seats to event ${id} changed nothing and no rule explains why`);
  }

  listUpcoming(query: ListQuery): Promise<Paginated<Event>> {
    return this.find({ ...query, filters: {} }, true);
  }

  search(query: SearchQuery): Promise<Paginated<Event>> {
    const { page, pageSize, ...filters } = query;
    return this.find({ page, pageSize, filters }, true);
  }

  /** Admin view: past events too, so they can still be edited or removed. */
  listAll(query: ListQuery): Promise<Paginated<Event>> {
    return this.find({ ...query, filters: {} }, false);
  }

  // The single place the "upcoming only" rule lives: only the clock decides the cut-off.
  private async find(
    query: Omit<EventSearch, 'startsAfter'>,
    upcomingOnly: boolean,
  ): Promise<Paginated<Event>> {
    const search: EventSearch = upcomingOnly ? { ...query, startsAfter: this.clock() } : query;
    return paginate(await this.events.search(search), query);
  }

  // An event starting exactly now has started, so it is rejected too.
  private assertStartsInFuture(startsAt: Date): void {
    if (startsAt.getTime() <= this.clock().getTime()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        { field: 'startsAt', message: 'Start time must be in the future' },
      ]);
    }
  }

  private translate(error: unknown): unknown {
    if (error instanceof AppError) return error;
    if (error instanceof DuplicateEventCodeError) return codeExists();
    if (error instanceof EventHasBookingsError) return hasBookings();
    return error;
  }
}
