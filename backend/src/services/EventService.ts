import type { EventPage, EventRepository } from '../repositories/EventRepository';
import type {
  CreateEventInput,
  ListQuery,
  SearchQuery,
  UpdateEventInput,
} from '../schemas/event.schemas';
import type { Event } from '../types/event';
import type { Paginated } from '../types/pagination';
import type { Clock } from '../utils/clock';

function paginate(page: EventPage, query: { page: number; pageSize: number }): Paginated<Event> {
  return {
    items: page.items,
    pagination: { page: query.page, pageSize: query.pageSize, total: page.total, totalPages: 0 },
  };
}

// SKELETON: passes everything straight to the repository. It checks nothing, translates no
// errors, starts no seats available, and lists every event rather than only upcoming ones.
// Replaced in the GREEN commit.
export class EventService {
  constructor(
    private readonly events: EventRepository,
    protected readonly clock: Clock,
  ) {}

  async create(input: CreateEventInput): Promise<Event> {
    return this.events.create({ ...input, seatsAvailable: 0 });
  }

  async update(id: string, input: UpdateEventInput): Promise<Event> {
    return (await this.events.update(id, input)) as Event;
  }

  async delete(id: string): Promise<void> {
    await this.events.delete(id);
  }

  async listUpcoming(query: ListQuery): Promise<Paginated<Event>> {
    return paginate(await this.events.search({ filters: {}, ...query }), query);
  }

  async search(query: SearchQuery): Promise<Paginated<Event>> {
    const { page, pageSize, ...filters } = query;
    return paginate(await this.events.search({ filters, page, pageSize }), query);
  }

  async listAll(query: ListQuery): Promise<Paginated<Event>> {
    return paginate(await this.events.search({ filters: {}, ...query }), query);
  }
}
