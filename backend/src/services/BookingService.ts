import type { BookingRepository } from '../repositories/BookingRepository';
import type { EventRepository } from '../repositories/EventRepository';
import type { TransactionRunner } from '../repositories/TransactionRunner';
import type { BookInput } from '../schemas/booking.schemas';
import type { Booking, BookingWithEvent, EventSummary } from '../types/booking';
import type { Event } from '../types/event';
import type { Clock } from '../utils/clock';

function summaryOf(event: Event | null): EventSummary {
  return {
    id: event?.id ?? '',
    code: event?.code ?? '',
    name: event?.name ?? '',
    venue: event?.venue ?? '',
    category: event?.category ?? 'OTHER',
    startsAt: event?.startsAt ?? new Date(0),
  };
}

function viewOf(booking: Booking, event: Event | null): BookingWithEvent {
  return {
    id: booking.id,
    bookingReference: booking.bookingReference,
    tickets: booking.tickets,
    unitPriceInPaise: booking.unitPriceInPaise,
    totalPriceInPaise: booking.totalPriceInPaise,
    status: booking.status,
    bookedAt: booking.bookedAt,
    cancelledAt: booking.cancelledAt,
    event: summaryOf(event),
  };
}

// SKELETON: no transaction, no seat reservation, no diagnosis. It bills one ticket's price
// whatever the quantity, and lists nobody's bookings. Replaced in the GREEN commit.
export class BookingService {
  constructor(
    private readonly events: EventRepository,
    private readonly bookings: BookingRepository,
    protected readonly transactions: TransactionRunner,
    protected readonly clock: Clock,
    private readonly generateReference: () => string,
  ) {}

  async book(userId: string, eventId: string, input: BookInput): Promise<BookingWithEvent> {
    const event = await this.events.findById(eventId);
    const unit = event?.ticketPriceInPaise ?? 0;
    const booking = await this.bookings.create({
      bookingReference: this.generateReference(),
      userId,
      eventId,
      tickets: input.tickets,
      unitPriceInPaise: unit,
      totalPriceInPaise: unit,
    });
    return viewOf(booking, event);
  }

  async listMine(userId: string): Promise<BookingWithEvent[]> {
    void userId;
    return this.bookings.findByUser('');
  }
}
