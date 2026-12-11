import type { PrismaClient } from '../../generated/prisma/client';
import type { Booking, BookingWithEvent } from '../../types/booking';
import { type BookingRepository, type NewBooking } from '../BookingRepository';
import type { Tx } from '../TransactionRunner';
import { clientFor } from './PrismaTransactionRunner';

export class PrismaBookingRepository implements BookingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(data: NewBooking, tx?: Tx): Promise<Booking> {
    // The status defaults to CONFIRMED in the schema, and cancelledAt stays null.
    return clientFor(this.prisma, tx).booking.create({ data });
  }

  // SKELETON: finds nothing. Replaced in the GREEN commit of the cancellation HTTP group.
  async findById(): Promise<Booking | null> {
    return null;
  }

  // SKELETON: cancels nothing. Replaced in the GREEN commit of the cancellation HTTP group.
  async cancelIfConfirmed(): Promise<boolean> {
    return false;
  }

  async findByUser(userId: string): Promise<BookingWithEvent[]> {
    return this.prisma.booking.findMany({
      where: { userId },
      // The id breaks ties, so bookings made in the same millisecond keep a stable order.
      orderBy: [{ bookedAt: 'desc' }, { id: 'desc' }],
      // An explicit allow-list: no userId, eventId or seat counts can reach the response.
      select: {
        id: true,
        bookingReference: true,
        tickets: true,
        unitPriceInPaise: true,
        totalPriceInPaise: true,
        status: true,
        bookedAt: true,
        cancelledAt: true,
        event: {
          select: {
            id: true,
            code: true,
            name: true,
            venue: true,
            category: true,
            startsAt: true,
          },
        },
      },
    });
  }
}
