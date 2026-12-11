import type { Event } from './event';

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface Booking {
  id: string;
  bookingReference: string;
  userId: string;
  eventId: string;
  tickets: number;
  /** The event price when the booking was made. Later price edits never change it. */
  unitPriceInPaise: number;
  /** tickets x unitPriceInPaise, also enforced by a CHECK constraint. */
  totalPriceInPaise: number;
  status: BookingStatus;
  bookedAt: Date;
  cancelledAt: Date | null;
}

/** The part of an event a booking shows. Deliberately without seats or the current price. */
export type EventSummary = Pick<Event, 'id' | 'code' | 'name' | 'venue' | 'category' | 'startsAt'>;

/** What the API returns for a booking: no user id, and the event embedded as a summary. */
export type BookingWithEvent = Omit<Booking, 'userId' | 'eventId'> & { event: EventSummary };
