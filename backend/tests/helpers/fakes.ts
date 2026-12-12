import type { BookingRepository, NewBooking } from '../../src/repositories/BookingRepository';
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
import type { Tx, TransactionRunner } from '../../src/repositories/TransactionRunner';
import type { TokenSigner } from '../../src/services/AuthService';
import type { Booking, BookingWithEvent } from '../../src/types/booking';
import { MAX_TOTAL_SEATS, type Event } from '../../src/types/event';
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
  readonly reservations: Array<{ id: string; tickets: number; now: Date; tx: Tx | undefined }> = [];
  readonly restorations: Array<{ id: string; tickets: number; now: Date; tx: Tx | undefined }> = [];
  /** Set to make the next restoreSeats() reject with this error. */
  failNextRestoreWith: Error | null = null;
  /** What search() returns as its total, so pagination maths can be tested. */
  searchTotal = 0;
  private readonly withBookings = new Set<string>();
  failNextDeleteWith: Error | null = null;
  failNextUpdateWith: Error | null = null;

  /** Shared with the other fakes so a test can see the order things happened in. */
  constructor(private readonly calls: string[] = []) {}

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

  /** The same conditional rule the SQL applies: the event exists and starts after now. */
  async update(id: string, changes: EventChanges, now: Date): Promise<Event | null> {
    if (this.failNextUpdateWith) {
      const error = this.failNextUpdateWith;
      this.failNextUpdateWith = null;
      throw error;
    }
    const event = this.events.find((candidate) => candidate.id === id);
    if (!event || event.startsAt.getTime() <= now.getTime()) return null;
    if (this.events.some((other) => other.id !== id && other.code === changes.code)) {
      throw new DuplicateEventCodeError();
    }
    this.updates.push({ id, changes });
    Object.assign(event, changes);
    return event;
  }

  /** Every read by id and the transaction handle it was given, if any. */
  readonly findByIdCalls: Array<{ id: string; tx: Tx | undefined }> = [];

  async findById(id: string, tx?: Tx): Promise<Event | null> {
    this.findByIdCalls.push({ id, tx });
    return this.events.find((event) => event.id === id) ?? null;
  }

  /** The same conditional rule the SQL applies: enough seats left, and not started yet. */
  async reserveSeats(id: string, tickets: number, now: Date, tx?: Tx): Promise<boolean> {
    this.calls.push('reserve');
    this.reservations.push({ id, tickets, now, tx });
    const event = this.events.find((candidate) => candidate.id === id);
    if (!event || event.seatsAvailable < tickets || event.startsAt.getTime() <= now.getTime()) {
      return false;
    }
    event.seatsAvailable -= tickets;
    return true;
  }

  async restoreSeats(id: string, tickets: number, now: Date, tx?: Tx): Promise<void> {
    this.calls.push('restore');
    if (this.failNextRestoreWith) {
      const error = this.failNextRestoreWith;
      this.failNextRestoreWith = null;
      throw error;
    }
    this.restorations.push({ id, tickets, now, tx });
    const event = this.events.find((candidate) => candidate.id === id);
    if (event) event.seatsAvailable += tickets;
  }

  readonly additions: Array<{ id: string; seats: number; now: Date }> = [];
  /** Set to make the next addSeats() change nothing and resolve null, whatever the rule says. */
  refuseNextAddSeats = false;

  /**
   * The same conditional rule the SQL applies: the event exists, starts after now, and the new
   * total would not pass the limit.
   */
  async addSeats(id: string, seats: number, now: Date): Promise<Event | null> {
    this.additions.push({ id, seats, now });
    if (this.refuseNextAddSeats) {
      this.refuseNextAddSeats = false;
      return null;
    }
    const event = this.events.find((candidate) => candidate.id === id);
    if (
      !event ||
      event.startsAt.getTime() <= now.getTime() ||
      event.totalSeats + seats > MAX_TOTAL_SEATS
    ) {
      return null;
    }
    event.totalSeats += seats;
    event.seatsAvailable += seats;
    return event;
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

/** A transaction that records how it ended, so tests can see a rollback happen. */
export class FakeTransactionRunner implements TransactionRunner {
  /** The one handle every repository call inside run() receives. */
  readonly tx = { fake: 'transaction' } as unknown as Tx;
  committed = 0;
  rolledBack = 0;

  constructor(private readonly calls: string[] = []) {}

  async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    this.calls.push('begin');
    try {
      const result = await work(this.tx);
      this.committed += 1;
      this.calls.push('commit');
      return result;
    } catch (error) {
      this.rolledBack += 1;
      this.calls.push('rollback');
      throw error;
    }
  }
}

export class InMemoryBookingRepository implements BookingRepository {
  readonly bookings: Array<Booking & { userId: string; eventId: string }> = [];
  readonly created: Array<{ data: NewBooking; tx: Tx | undefined }> = [];
  readonly findByUserCalls: string[] = [];
  readonly cancellations: Array<{ id: string; userId: string; now: Date; tx: Tx | undefined }> = [];
  /** Set to make the next create() reject with this error. */
  failNextCreateWith: Error | null = null;

  constructor(
    private readonly events: InMemoryEventRepository,
    private readonly calls: string[] = [],
  ) {}

  /** Puts a booking straight into the store, as if it had been made earlier. */
  seed(partial: Pick<Booking, 'userId' | 'eventId'> & Partial<Booking>): Booking {
    const tickets = partial.tickets ?? 1;
    const status = partial.status ?? 'CONFIRMED';
    const booking: Booking = {
      id: `booking-${this.bookings.length + 1}`,
      bookingReference: `EB-SEEDED${String(this.bookings.length + 1).padStart(8, '0')}`,
      tickets,
      unitPriceInPaise: 49900,
      totalPriceInPaise: tickets * 49900,
      status,
      bookedAt: new Date('2027-01-05T10:00:00.000Z'),
      cancelledAt: status === 'CANCELLED' ? new Date('2027-01-06T10:00:00.000Z') : null,
      ...partial,
    };
    this.bookings.push(booking);
    return booking;
  }

  /** Every read by id and the transaction handle it was given, if any. */
  readonly findByIdCalls: Array<{ id: string; tx: Tx | undefined }> = [];
  /** Set to make the next cancelIfConfirmed() change nothing and resolve false, whatever the rule says. */
  refuseNextCancel = false;

  async findById(id: string, tx?: Tx): Promise<Booking | null> {
    this.findByIdCalls.push({ id, tx });
    return this.bookings.find((booking) => booking.id === id) ?? null;
  }

  /** The same conditional rule the SQL applies: the owner's, still CONFIRMED, event not started. */
  async cancelIfConfirmed(id: string, userId: string, now: Date, tx?: Tx): Promise<boolean> {
    this.calls.push('cancel');
    this.cancellations.push({ id, userId, now, tx });
    if (this.refuseNextCancel) {
      this.refuseNextCancel = false;
      return false;
    }
    const booking = this.bookings.find((candidate) => candidate.id === id);
    const event = this.events.events.find((candidate) => candidate.id === booking?.eventId);
    if (
      !booking ||
      !event ||
      booking.userId !== userId ||
      booking.status !== 'CONFIRMED' ||
      event.startsAt.getTime() <= now.getTime()
    ) {
      return false;
    }
    booking.status = 'CANCELLED';
    booking.cancelledAt = now;
    return true;
  }

  async create(data: NewBooking, tx?: Tx): Promise<Booking> {
    this.calls.push('insert');
    if (this.failNextCreateWith) {
      const error = this.failNextCreateWith;
      this.failNextCreateWith = null;
      throw error;
    }
    this.created.push({ data, tx });
    const booking: Booking = {
      id: `booking-${this.bookings.length + 1}`,
      ...data,
      status: 'CONFIRMED',
      bookedAt: new Date('2027-01-10T10:00:00.000Z'),
      cancelledAt: null,
    };
    this.bookings.push(booking);
    return booking;
  }

  async findByUser(userId: string): Promise<BookingWithEvent[]> {
    this.findByUserCalls.push(userId);
    return this.bookings
      .filter((booking) => booking.userId === userId)
      .map((booking) => {
        const event = this.events.events.find((candidate) => candidate.id === booking.eventId);
        if (!event) throw new Error('fake booking points at a missing event');
        return {
          id: booking.id,
          bookingReference: booking.bookingReference,
          tickets: booking.tickets,
          unitPriceInPaise: booking.unitPriceInPaise,
          totalPriceInPaise: booking.totalPriceInPaise,
          status: booking.status,
          bookedAt: booking.bookedAt,
          cancelledAt: booking.cancelledAt,
          event: {
            id: event.id,
            code: event.code,
            name: event.name,
            venue: event.venue,
            category: event.category,
            startsAt: event.startsAt,
          },
        };
      });
  }
}

export class FakeTokenSigner implements TokenSigner {
  readonly signed: Array<Pick<User, 'id' | 'role'>> = [];

  sign(user: Pick<User, 'id' | 'role'>): { token: string; expiresInSeconds: number } {
    this.signed.push(user);
    return { token: `token-for-${user.id}-${user.role}`, expiresInSeconds: 3600 };
  }
}
