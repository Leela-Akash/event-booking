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

  async findById(id: string, tx?: Tx): Promise<Booking | null> {
    return clientFor(this.prisma, tx).booking.findUnique({ where: { id } });
  }

  async cancelIfConfirmed(id: string, userId: string, now: Date, tx?: Tx): Promise<boolean> {
    // ONE statement: owner, still CONFIRMED and event not started are checked and applied
    // together. A competing cancel waits on the row lock, then re-checks the committed row,
    // sees CANCELLED and matches nothing, so exactly one caller gets true.
    const result = await clientFor(this.prisma, tx).booking.updateMany({
      where: { id, userId, status: 'CONFIRMED', event: { startsAt: { gt: now } } },
      data: { status: 'CANCELLED', cancelledAt: now },
    });
    return result.count === 1;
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
