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
  /** Inside the given transaction when there is one. Resolves null if there is no such booking. */
  findById(id: string, tx?: Tx): Promise<Booking | null>;
  /**
   * Cancels the booking in ONE conditional statement: only if it belongs to `userId`, is still
   * CONFIRMED, and its event starts after `now`. Resolves true if it cancelled it, false if it
   * changed nothing. Because check and change cannot be separated, of several simultaneous
   * cancels exactly one resolves true, so seats are given back once.
   */
  cancelIfConfirmed(id: string, userId: string, now: Date, tx?: Tx): Promise<boolean>;
  /** Only this user's bookings, newest first, each with a summary of its event. */
  findByUser(userId: string): Promise<BookingWithEvent[]>;
}
