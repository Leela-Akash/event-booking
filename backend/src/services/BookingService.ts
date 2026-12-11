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

  // SKELETON: returns the booking untouched. It cancels nothing, restores no seats and does not
  // check the owner. Replaced in the GREEN commit of the BookingService cancellation group.
  async cancel(userId: string, bookingId: string): Promise<BookingWithEvent> {
    void userId;
    const booking = await this.bookings.findById(bookingId);
    if (!booking) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    const event = await this.events.findById(booking.eventId);
    if (!event) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }
    return viewOf(booking, event);
  }

  listMine(userId: string): Promise<BookingWithEvent[]> {
    return this.bookings.findByUser(userId);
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
