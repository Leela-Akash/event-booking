import {
  DuplicateEventCodeError,
  EventHasBookingsError,
  type EventChanges,
  type EventPage,
  type EventRepository,
  type EventSearch,
  type NewEvent,
} from '../../src/repositories/EventRepository';
import {
  DuplicateEmailError,
  type NewUser,
  type UserRepository,
} from '../../src/repositories/UserRepository';
import type { TokenSigner } from '../../src/services/AuthService';
import type { Event } from '../../src/types/event';
import type { User } from '../../src/types/user';
import type { PasswordHasher } from '../../src/utils/passwordHasher';

/** What FakeHasher produces for a password. Never equal to the plaintext. */
export function fakeHashOf(plain: string): string {
  return `fake$${Array.from(plain).reverse().join('')}`;
}

export class FakeHasher implements PasswordHasher {
  readonly hashCalls: string[] = [];
  readonly hashOutputs: string[] = [];
  readonly compareCalls: Array<{ plain: string; hash: string }> = [];

  async hash(plain: string): Promise<string> {
    this.hashCalls.push(plain);
    const output = fakeHashOf(plain);
    this.hashOutputs.push(output);
    return output;
  }

  async compare(plain: string, hash: string): Promise<boolean> {
    this.compareCalls.push({ plain, hash });
    return hash === fakeHashOf(plain);
  }
}

export class InMemoryUserRepository implements UserRepository {
  readonly users: User[] = [];
  /** Exactly what the service asked the repository to store. */
  readonly created: NewUser[] = [];
  /** Set to make the next create() reject with this error (for failure-path tests). */
  failNextCreateWith: Error | null = null;

  async create(data: NewUser): Promise<User> {
    if (this.failNextCreateWith) {
      const error = this.failNextCreateWith;
      this.failNextCreateWith = null;
      throw error;
    }
    if (this.users.some((user) => user.email === data.email)) {
      throw new DuplicateEmailError();
    }
    const at = new Date('2027-01-01T00:00:00.000Z');
    const user: User = {
      id: `user-${this.users.length + 1}`,
      ...data,
      createdAt: at,
      updatedAt: at,
    };
    this.users.push(user);
    this.created.push(data);
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(id: string): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  /** Simulates the account disappearing after a token was issued. */
  remove(id: string): void {
    const index = this.users.findIndex((user) => user.id === id);
    if (index >= 0) this.users.splice(index, 1);
  }
}

/**
 * In-memory EventRepository. It enforces code uniqueness like the database does, and records
 * what the service asked for. Search filtering is not simulated: that is the real repository's
 * job and is tested against PostgreSQL.
 */
export class InMemoryEventRepository implements EventRepository {
  readonly events: Event[] = [];
  readonly created: NewEvent[] = [];
  readonly updates: Array<{ id: string; changes: EventChanges }> = [];
  readonly deletedIds: string[] = [];
  readonly searches: EventSearch[] = [];
  /** What search() returns as its total, so pagination maths can be tested. */
  searchTotal = 0;
  private readonly withBookings = new Set<string>();
  failNextDeleteWith: Error | null = null;
  failNextUpdateWith: Error | null = null;

  /** Puts an event straight into the store, as if it already existed. */
  seed(partial: Partial<Event> = {}): Event {
    const at = new Date('2027-01-01T00:00:00.000Z');
    const event: Event = {
      id: `event-${this.events.length + 1}`,
      code: `CODE-${this.events.length + 1}`,
      name: 'Rock Night',
      venue: 'Jio World Garden',
      category: 'CONCERT',
      startsAt: new Date('2027-06-01T12:00:00.000Z'),
      ticketPriceInPaise: 149900,
      totalSeats: 100,
      seatsAvailable: 100,
      createdAt: at,
      updatedAt: at,
      ...partial,
    };
    this.events.push(event);
    return event;
  }

  /** Makes hasBookings(id) true and delete(id) reject, like the foreign key does. */
  giveBooking(eventId: string): void {
    this.withBookings.add(eventId);
  }

  async create(data: NewEvent): Promise<Event> {
    if (this.events.some((event) => event.code === data.code)) {
      throw new DuplicateEventCodeError();
    }
    this.created.push(data);
    return this.seed(data);
  }

  async update(id: string, changes: EventChanges): Promise<Event | null> {
    if (this.failNextUpdateWith) {
      const error = this.failNextUpdateWith;
      this.failNextUpdateWith = null;
      throw error;
    }
    const event = this.events.find((candidate) => candidate.id === id);
    if (!event) return null;
    if (this.events.some((other) => other.id !== id && other.code === changes.code)) {
      throw new DuplicateEventCodeError();
    }
    this.updates.push({ id, changes });
    Object.assign(event, changes);
    return event;
  }

  async findById(id: string): Promise<Event | null> {
    return this.events.find((event) => event.id === id) ?? null;
  }

  async hasBookings(id: string): Promise<boolean> {
    return this.withBookings.has(id);
  }

  async delete(id: string): Promise<void> {
    if (this.failNextDeleteWith) {
      const error = this.failNextDeleteWith;
      this.failNextDeleteWith = null;
      throw error;
    }
    if (this.withBookings.has(id)) throw new EventHasBookingsError();
    this.deletedIds.push(id);
    const index = this.events.findIndex((event) => event.id === id);
    if (index >= 0) this.events.splice(index, 1);
  }

  async search(query: EventSearch): Promise<EventPage> {
    this.searches.push(query);
    return { items: [...this.events], total: this.searchTotal };
  }
}

export class FakeTokenSigner implements TokenSigner {
  readonly signed: Array<Pick<User, 'id' | 'role'>> = [];

  sign(user: Pick<User, 'id' | 'role'>): { token: string; expiresInSeconds: number } {
    this.signed.push(user);
    return { token: `token-for-${user.id}-${user.role}`, expiresInSeconds: 3600 };
  }
}
