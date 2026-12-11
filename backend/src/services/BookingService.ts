import { AppError } from '../errors/AppError';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { EventRepository } from '../repositories/EventRepository';
import type { TransactionRunner, Tx } from '../repositories/TransactionRunner';
import type { BookInput } from '../schemas/booking.schemas';
import type { Booking, BookingWithEvent } from '../types/booking';
import type { Event } from '../types/event';
import type { Clock } from '../utils/clock';

// Built field by field: nothing the API should not show (user id, event id, seat counts, the
// event's current price) can reach a client by being added to a row later.
function viewOf(booking: Booking, event: Event): BookingWithEvent {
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
}

export class BookingService {
  constructor(
    private readonly events: EventRepository,
    private readonly bookings: BookingRepository,
    private readonly transactions: TransactionRunner,
    // Injected so "has it started?" is decided by one controllable clock, never new Date().
    private readonly clock: Clock,
    private readonly generateReference: () => string,
  ) {}

  async book(userId: string, eventId: string, input: BookInput): Promise<BookingWithEvent> {
    const { tickets } = input;
    // Everything below shares one transaction: if any step throws, the seats go back.
    return this.transactions.run(async (tx) => {
      // ONE conditional statement takes the seats: "enough left AND not started". Checking
      // first and writing after would let two buyers both see the last seat.
      const reserved = await this.events.reserveSeats(eventId, tickets, this.clock(), tx);
      if (!reserved) {
        throw await this.explainRefusal(eventId, tickets, tx);
      }

      // Our UPDATE holds the event row's lock, so the price read here cannot be changed by a
      // concurrent edit between the reservation and the snapshot.
      const event = await this.events.findById(eventId, tx);
      if (!event) {
        throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
      }

      const booking = await this.bookings.create(
        {
          bookingReference: this.generateReference(),
          userId,
          eventId,
          tickets,
          // A snapshot: later price edits never change what this booking cost.
          unitPriceInPaise: event.ticketPriceInPaise,
          totalPriceInPaise: tickets * event.ticketPriceInPaise,
        },
        tx,
      );
      return viewOf(booking, event);
    });
  }

  async cancel(userId: string, bookingId: string): Promise<BookingWithEvent> {
    // Cancelling and giving the seats back share one transaction: if either step throws, the
    // booking stays CONFIRMED and the seats stay taken.
    return this.transactions.run(async (tx) => {
      // Read once, so the cancel and the diagnosis below agree on what "now" is.
      const now = this.clock();

      // ONE conditional statement: the caller's, still CONFIRMED, event not started. Of several
      // simultaneous cancels exactly one gets true, so the seats below are restored once.
      const cancelled = await this.bookings.cancelIfConfirmed(bookingId, userId, now, tx);
      if (!cancelled) {
        throw await this.explainCancelRefusal(bookingId, userId, now, tx);
      }

      // Only the winner reaches here. Its row is locked until commit, so these reads are stable.
      const booking = await this.bookings.findById(bookingId, tx);
      if (!booking) {
        throw new Error(`Booking ${bookingId} vanished inside the transaction that cancelled it`);
      }
      await this.events.restoreSeats(booking.eventId, booking.tickets, now, tx);
      const event = await this.events.findById(booking.eventId, tx);
      if (!event) {
        throw new Error(
          `Event ${booking.eventId} vanished while booking ${bookingId} was cancelled`,
        );
      }
      return viewOf(booking, event);
    });
  }

  listMine(userId: string): Promise<BookingWithEvent[]> {
    return this.bookings.findByUser(userId);
  }

  // The cancel changed nothing; say why, inside the same transaction and with the same now.
  // Ownership comes first: someone else's booking looks exactly like a missing one, so a
  // client cannot learn that a booking exists, or what state it is in.
  private async explainCancelRefusal(
    bookingId: string,
    userId: string,
    now: Date,
    tx: Tx,
  ): Promise<Error> {
    const booking = await this.bookings.findById(bookingId, tx);
    if (!booking || booking.userId !== userId) {
      return new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    if (booking.status === 'CANCELLED') {
      return new AppError(409, 'BOOKING_ALREADY_CANCELLED', 'This booking is already cancelled');
    }
    const event = await this.events.findById(booking.eventId, tx);
    if (event && event.startsAt.getTime() <= now.getTime()) {
      return new AppError(
        409,
        'EVENT_STARTED',
        'This event has already started, so the booking can no longer be cancelled',
      );
    }
    // The caller's, CONFIRMED, event ahead, and still nothing changed. No rule explains that,
    // so it is a bug or a broken database: a plain Error, which the handler turns into a 500,
    // never an invented 409 and never a silent success.
    return new Error(`Cancelling booking ${bookingId} changed nothing and no rule explains why`);
  }

  // The reservation changed nothing; read the event to say why. Order matters: a started
  // event is reported as started even if it is also sold out.
  private async explainRefusal(eventId: string, tickets: number, tx: Tx): Promise<AppError> {
    const event = await this.events.findById(eventId, tx);
    if (!event) {
      return new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
    }
    if (event.startsAt.getTime() <= this.clock().getTime()) {
      return new AppError(409, 'EVENT_STARTED', 'This event has already started');
    }
    if (event.seatsAvailable === 0) {
      return new AppError(409, 'EVENT_SOLD_OUT', 'This event is sold out');
    }
    return new AppError(
      409,
      'INSUFFICIENT_SEATS',
      `Only ${event.seatsAvailable} seat(s) remaining, but ${tickets} requested`,
    );
  }
}
