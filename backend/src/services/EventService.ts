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
import type { Event } from '../types/event';
import type { Paginated } from '../types/pagination';
import type { Clock } from '../utils/clock';

const eventNotFound = () => new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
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
    // Existence first, so a missing event is never reported as a bad date.
    if (!(await this.events.findById(id))) throw eventNotFound();
    this.assertStartsInFuture(input.startsAt);
    try {
      // null means it was deleted between the lookup and the update.
      const updated = await this.events.update(id, input);
      if (!updated) throw eventNotFound();
      return updated;
    } catch (error) {
      throw this.translate(error);
    }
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

  // SKELETON: returns the event untouched. It adds no seats and does not check that the event
  // has not started. Replaced in the GREEN commit of the add-seats group.
  async addSeats(id: string, input: AddSeatsInput): Promise<Event> {
    void input;
    const event = await this.events.findById(id);
    if (!event) throw eventNotFound();
    return event;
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
