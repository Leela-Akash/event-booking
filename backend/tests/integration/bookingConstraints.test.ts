import { randomUUID } from 'node:crypto';
import { databaseError } from '../helpers/dbErrors';
import { insertEvent } from '../helpers/factories';
import { createTestContext, resetDatabase } from '../helpers/testApp';

const { prisma } = createTestContext();

const CHECK_VIOLATION = '23514';

let userId: string;
let eventId: string;

beforeEach(async () => {
  await resetDatabase(prisma);
  const user = await prisma.user.create({
    data: { name: 'Akash', email: 'akash@example.com', passwordHash: 'x', role: 'USER' },
  });
  userId = user.id;
  eventId = (await insertEvent(prisma)).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

interface BookingRow {
  tickets?: number;
  unitPriceInPaise?: number;
  totalPriceInPaise?: number;
  status?: 'CONFIRMED' | 'CANCELLED';
  cancelledAt?: string | null;
}

/** A raw INSERT, bypassing every application rule, so only the database can refuse it. */
function insertBooking({
  tickets = 2,
  unitPriceInPaise = 1000,
  totalPriceInPaise = tickets * unitPriceInPaise,
  status = 'CONFIRMED',
  cancelledAt = status === 'CANCELLED' ? '2027-01-01T00:00:00Z' : null,
}: BookingRow = {}) {
  const id = randomUUID();
  const insert = prisma.$executeRaw`
    INSERT INTO bookings
      (id, booking_reference, user_id, event_id, tickets, unit_price_in_paise,
       total_price_in_paise, status, cancelled_at)
    VALUES
      (${id}, ${'EB-' + id.replace(/-/g, '').slice(0, 16).toUpperCase()}, ${userId}, ${eventId},
       ${tickets}, ${unitPriceInPaise}, ${totalPriceInPaise}, ${status}::"BookingStatus",
       ${cancelledAt}::timestamptz)`;
  return { id, insert };
}

describe('bookings CHECK constraints (T3 3.16, T5 5.10)', () => {
  describe('rows the database must accept', () => {
    it.each([
      ['an ordinary confirmed booking', {}],
      ['a booking of a free event', { unitPriceInPaise: 0, totalPriceInPaise: 0 }],
      ['a cancelled booking with its cancellation time', { status: 'CANCELLED' as const }],
      ['the largest booking, 10 tickets', { tickets: 10 }],
    ])('accepts %s', async (_label, row) => {
      await expect(insertBooking(row).insert).resolves.toBe(1);
    });
  });

  describe('rows the database must refuse', () => {
    it.each([
      ['zero tickets', { tickets: 0, totalPriceInPaise: 0 }, 'bookings_tickets_positive'],
      [
        'negative tickets',
        { tickets: -1, unitPriceInPaise: 1000, totalPriceInPaise: -1000 },
        'bookings_tickets_positive',
      ],
      [
        'a negative unit price',
        { tickets: 1, unitPriceInPaise: -5, totalPriceInPaise: -5 },
        'bookings_unit_price_non_negative',
      ],
      [
        'a total that is not tickets times the unit price',
        { tickets: 2, unitPriceInPaise: 1000, totalPriceInPaise: 1999 },
        'bookings_total_matches_tickets',
      ],
      [
        'a confirmed booking that has a cancellation time',
        { status: 'CONFIRMED' as const, cancelledAt: '2027-01-01T00:00:00Z' },
        'bookings_cancelled_at_matches_status',
      ],
      [
        'a cancelled booking with no cancellation time',
        { status: 'CANCELLED' as const, cancelledAt: null },
        'bookings_cancelled_at_matches_status',
      ],
    ])('refuses %s', async (_label, row, constraint) => {
      await expect(databaseError(insertBooking(row).insert)).resolves.toEqual({
        code: CHECK_VIOLATION,
        message: expect.stringContaining(constraint),
      });
    });
  });

  describe('updates', () => {
    it('refuses to cancel a booking without recording when', async () => {
      const { id, insert } = insertBooking();
      await insert;

      const cancel = prisma.$executeRaw`UPDATE bookings SET status = 'CANCELLED' WHERE id = ${id}`;

      await expect(databaseError(cancel)).resolves.toEqual({
        code: CHECK_VIOLATION,
        message: expect.stringContaining('bookings_cancelled_at_matches_status'),
      });
    });

    it('accepts a cancellation that records the time', async () => {
      const { id, insert } = insertBooking();
      await insert;

      const cancel = prisma.$executeRaw`
        UPDATE bookings SET status = 'CANCELLED', cancelled_at = now() WHERE id = ${id}`;

      await expect(cancel).resolves.toBe(1);
    });

    it('refuses to change the ticket count without the total, so a price snapshot cannot drift', async () => {
      const { id, insert } = insertBooking({ tickets: 2 });
      await insert;

      const edit = prisma.$executeRaw`UPDATE bookings SET tickets = 5 WHERE id = ${id}`;

      await expect(databaseError(edit)).resolves.toEqual({
        code: CHECK_VIOLATION,
        message: expect.stringContaining('bookings_total_matches_tickets'),
      });
    });
  });
});
