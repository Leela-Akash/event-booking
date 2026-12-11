import type { Booking, BookingWithEvent } from '../types/booking';
import type { Tx } from './TransactionRunner';

export interface NewBooking {
  bookingReference: string;
  userId: string;
  eventId: string;
  tickets: number;
  unitPriceInPaise: number;
  totalPriceInPaise: number;
}

export interface BookingRepository {
  /** Inside the given transaction when there is one. The status starts as CONFIRMED. */
  create(data: NewBooking, tx?: Tx): Promise<Booking>;
  /** Only this user's bookings, newest first, each with a summary of its event. */
  findByUser(userId: string): Promise<BookingWithEvent[]>;
}
