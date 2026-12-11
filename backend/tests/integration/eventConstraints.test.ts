import { randomUUID } from 'node:crypto';
import { databaseError } from '../helpers/dbErrors';
import { createTestContext, resetDatabase } from '../helpers/testApp';

const { prisma } = createTestContext();

const CHECK_VIOLATION = '23514';
const FOREIGN_KEY_VIOLATION = '23503';

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

interface EventRow {
  totalSeats?: number;
  seatsAvailable?: number;
  priceInPaise?: number;
}

/** A raw INSERT, bypassing every application rule, so only the database can refuse it. */
function insertEvent({
  totalSeats = 100,
  seatsAvailable = 100,
  priceInPaise = 149900,
}: EventRow = {}) {
  const id = randomUUID();
  const insert = prisma.$executeRaw`
    INSERT INTO events
      (id, code, name, venue, category, starts_at, ticket_price_in_paise,
       total_seats, seats_available, updated_at)
    VALUES
      (${id}, ${'CODE-' + id.slice(0, 8)}, 'Rock Night', 'Jio World Garden',
       'CONCERT'::"EventCategory", '2027-06-01T12:00:00Z'::timestamptz, ${priceInPaise},
       ${totalSeats}, ${seatsAvailable}, now())`;
  return { id, insert };
}

describe('events CHECK constraints (T2 2.1)', () => {
  describe('rows the database must accept', () => {
    it.each([
      ['an ordinary event', {}],
      ['a free event', { priceInPaise: 0 }],
      ['a sold-out event (no seats available)', { seatsAvailable: 0 }],
      ['an event with every seat still available', { totalSeats: 50, seatsAvailable: 50 }],
    ])('accepts %s', async (_label, row) => {
      await expect(insertEvent(row).insert).resolves.toBe(1);
    });
  });

  describe('rows the database must refuse', () => {
    it.each([
      [
        'no seats at all (total_seats = 0)',
        { totalSeats: 0, seatsAvailable: 0 },
        'events_total_seats_positive',
      ],
      ['negative seats available', { seatsAvailable: -1 }, 'events_seats_available_non_negative'],
      [
        'more seats available than exist',
        { totalSeats: 100, seatsAvailable: 101 },
        'events_seats_available_within_total',
      ],
      ['a negative ticket price', { priceInPaise: -1 }, 'events_ticket_price_non_negative'],
    ])('refuses %s', async (_label, row, constraint) => {
      await expect(databaseError(insertEvent(row).insert)).resolves.toEqual({
        code: CHECK_VIOLATION,
        message: expect.stringContaining(constraint),
      });
    });

    // A negative total cannot isolate one rule: there is no valid seats_available for it, so
    // it always breaks several, and PostgreSQL names whichever it evaluates first. The
    // zero-total case above isolates events_total_seats_positive.
    it('refuses negative total seats, whichever of the seat rules it trips first', async () => {
      await expect(
        databaseError(insertEvent({ totalSeats: -5, seatsAvailable: 0 }).insert),
      ).resolves.toEqual({
        code: CHECK_VIOLATION,
        message: expect.stringMatching(
          /events_(total_seats_positive|seats_available_within_total|seats_available_non_negative)/,
        ),
      });
    });
  });

  describe('updates, which is where a booking bug would strike', () => {
    it('refuses to take more seats than are left, so overselling cannot be committed', async () => {
      const { id, insert } = insertEvent({ totalSeats: 10, seatsAvailable: 3 });
      await insert;

      const oversell = prisma.$executeRaw`
        UPDATE events SET seats_available = seats_available - 5 WHERE id = ${id}`;

      await expect(databaseError(oversell)).resolves.toEqual({
        code: CHECK_VIOLATION,
        message: expect.stringContaining('events_seats_available_non_negative'),
      });
      const [row] = await prisma.$queryRaw<Array<{ seats_available: number }>>`
        SELECT seats_available FROM events WHERE id = ${id}`;
      expect(row?.seats_available).toBe(3);
    });

    it('refuses to restore more seats than the event has', async () => {
      const { id, insert } = insertEvent({ totalSeats: 10, seatsAvailable: 9 });
      await insert;

      const overRestore = prisma.$executeRaw`
        UPDATE events SET seats_available = seats_available + 2 WHERE id = ${id}`;

      await expect(databaseError(overRestore)).resolves.toEqual({
        code: CHECK_VIOLATION,
        message: expect.stringContaining('events_seats_available_within_total'),
      });
    });
  });
});

describe('foreign keys use Restrict, so booking history cannot be orphaned (T2 2.18)', () => {
  async function eventWithBooking() {
    const user = await prisma.user.create({
      data: { name: 'Akash', email: 'akash@example.com', passwordHash: 'x', role: 'USER' },
    });
    const { id: eventId, insert } = insertEvent();
    await insert;
    await prisma.booking.create({
      data: {
        bookingReference: 'EB-TESTREFERENCE001',
        userId: user.id,
        eventId,
        tickets: 1,
        unitPriceInPaise: 149900,
        totalPriceInPaise: 149900,
      },
    });
    return { userId: user.id, eventId };
  }

  it('refuses to delete an event that has a booking', async () => {
    const { eventId } = await eventWithBooking();

    const deletion = prisma.$executeRaw`DELETE FROM events WHERE id = ${eventId}`;

    await expect(databaseError(deletion)).resolves.toEqual({
      code: FOREIGN_KEY_VIOLATION,
      message: expect.stringContaining('bookings_event_id_fkey'),
    });
    expect(await prisma.event.count()).toBe(1);
  });

  it('refuses to delete a user who has a booking', async () => {
    const { userId } = await eventWithBooking();

    const deletion = prisma.$executeRaw`DELETE FROM users WHERE id = ${userId}`;

    await expect(databaseError(deletion)).resolves.toEqual({
      code: FOREIGN_KEY_VIOLATION,
      message: expect.stringContaining('bookings_user_id_fkey'),
    });
    expect(await prisma.user.count()).toBe(1);
  });

  it('still deletes an event that has no bookings', async () => {
    const { id, insert } = insertEvent();
    await insert;

    await expect(prisma.$executeRaw`DELETE FROM events WHERE id = ${id}`).resolves.toBe(1);
  });
});
