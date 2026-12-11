import request from 'supertest';
import {
  createUserWithToken,
  insertBooking,
  insertEvent,
  type TestUser,
} from '../helpers/factories';
import { createTestContext, resetDatabase } from '../helpers/testApp';

// Dozens of simultaneous requests share a small connection pool, so they take a while.
jest.setTimeout(60_000);

const { prisma, app, container } = createTestContext();

const cancel = (token: string, bookingId: string) =>
  request(app).post(`/api/bookings/${bookingId}/cancel`).set('Authorization', `Bearer ${token}`);

const book = (token: string, eventId: string, tickets: number) =>
  request(app)
    .post(`/api/events/${eventId}/book`)
    .set('Authorization', `Bearer ${token}`)
    .send({ tickets });

const usersWanted = (count: number): Promise<TestUser[]> =>
  Promise.all(Array.from({ length: count }, () => createUserWithToken(prisma, container, 'USER')));

const statuses = (responses: request.Response[]) => responses.map((response) => response.status);

/** What the database holds: seats left, and the tickets in confirmed bookings. */
async function inventoryOf(eventId: string) {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const confirmed = await prisma.booking.aggregate({
    where: { eventId, status: 'CONFIRMED' },
    _sum: { tickets: true },
    _count: true,
  });
  return {
    totalSeats: event.totalSeats,
    seatsAvailable: event.seatsAvailable,
    ticketsSold: confirmed._sum.tickets ?? 0,
    bookings: confirmed._count,
  };
}

/**
 * An event of 100 seats where `holders` hold their tickets, plus 40 held by someone else. Seats
 * are left well below the total, so a seat restored twice would show up as a wrong count and
 * not be hidden by the seats_available <= total_seats CHECK.
 */
async function eventHeldBy(holders: Array<{ user: TestUser; tickets: number }>) {
  const other = (await usersWanted(1))[0]!;
  const mine = holders.reduce((sum, holder) => sum + holder.tickets, 0);
  const event = await insertEvent(prisma, {
    totalSeats: 100,
    seatsAvailable: 100 - 40 - mine,
  });
  await insertBooking(prisma, { userId: other.id, eventId: event.id, tickets: 40 });
  const bookings = [];
  for (const holder of holders) {
    bookings.push(
      await insertBooking(prisma, {
        userId: holder.user.id,
        eventId: event.id,
        tickets: holder.tickets,
      }),
    );
  }
  return { event, bookings };
}

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('simultaneous cancels of one booking (T5 5.9)', () => {
  it('lets exactly one of 5 parallel cancels win and gives the seats back once', async () => {
    const [user] = await usersWanted(1);
    const { event, bookings } = await eventHeldBy([{ user: user!, tickets: 3 }]);
    const booking = bookings[0]!;

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => cancel(user!.token, booking.id)),
    );

    expect(statuses(responses).sort()).toEqual([200, 409, 409, 409, 409]);
    const refused = responses.filter((response) => response.status === 409);
    expect(new Set(refused.map((response) => response.body.error.code))).toEqual(
      new Set(['BOOKING_ALREADY_CANCELLED']),
    );
    // 57 free + 3 restored once = 60. Restored five times it would read 72.
    expect(await inventoryOf(event.id)).toEqual({
      totalSeats: 100,
      seatsAvailable: 60,
      ticketsSold: 40,
      bookings: 1,
    });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe(
      'CANCELLED',
    );
  });

  it('really has the 5 cancels in flight together: all wait on the locked booking row', async () => {
    const cancels = 5;
    const [user] = await usersWanted(1);
    const { event, bookings } = await eventHeldBy([{ user: user!, tickets: 3 }]);
    const booking = bookings[0]!;

    // A separate transaction takes the row lock and keeps it until we say so.
    let release!: () => void;
    const mayRelease = new Promise<void>((resolve) => (release = resolve));
    let lockTaken!: () => void;
    const locked = new Promise<void>((resolve) => (lockTaken = resolve));
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${booking.id} FOR UPDATE`;
        lockTaken();
        await mayRelease;
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
    await locked;

    const pending = Promise.all(
      Array.from({ length: cancels }, () => cancel(user!.token, booking.id)),
    );

    // Ask PostgreSQL itself how many backends are waiting on a lock right now.
    let blocked = 0;
    const deadline = Date.now() + 15_000;
    while (blocked < cancels && Date.now() < deadline) {
      const [row] = await prisma.$queryRaw<Array<{ blocked: number }>>`
        SELECT count(*)::int AS blocked FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      blocked = row?.blocked ?? 0;
      if (blocked < cancels) await new Promise((resolve) => setTimeout(resolve, 25));
    }

    release();
    await holder;
    const responses = await pending;

    expect(blocked).toBe(cancels);
    // Released, they run one after another against the same row: one wins, the rest see it.
    expect(statuses(responses).sort()).toEqual([200, 409, 409, 409, 409]);
    expect((await inventoryOf(event.id)).seatsAvailable).toBe(60);
  });
});

describe('simultaneous cancels across bookings (T5 5.9)', () => {
  it('adds back exactly the seats of two different bookings on one event cancelled together', async () => {
    const [user] = await usersWanted(1);
    const { event, bookings } = await eventHeldBy([
      { user: user!, tickets: 3 },
      { user: user!, tickets: 2 },
    ]);

    const responses = await Promise.all(bookings.map((booking) => cancel(user!.token, booking.id)));

    expect(statuses(responses)).toEqual([200, 200]);
    // 55 free + 3 + 2 = 60. A lost update on the restore would leave 57 or 58.
    expect(await inventoryOf(event.id)).toEqual({
      totalSeats: 100,
      seatsAvailable: 60,
      ticketsSold: 40,
      bookings: 1,
    });
  });

  it('gives back every seat when 10 different bookings are cancelled at once', async () => {
    const users = await usersWanted(10);
    const quantities = [1, 2, 3, 4, 1, 2, 3, 4, 1, 2];
    const { event, bookings } = await eventHeldBy(
      users.map((user, index) => ({ user, tickets: quantities[index]! })),
    );

    const responses = await Promise.all(
      bookings.map((booking, index) => cancel(users[index]!.token, booking.id)),
    );

    expect(statuses(responses)).toEqual(Array(10).fill(200));
    // 100 - 40 - 23 = 37 free, plus 23 restored = 60.
    expect(await inventoryOf(event.id)).toEqual({
      totalSeats: 100,
      seatsAvailable: 60,
      ticketsSold: 40,
      bookings: 1,
    });
    expect(await prisma.booking.count({ where: { eventId: event.id, status: 'CANCELLED' } })).toBe(
      10,
    );
  });
});

describe('cancelling while others book (T5 5.9)', () => {
  it('keeps seatsAvailable equal to totalSeats minus confirmed tickets and never oversells', async () => {
    const holders = await usersWanted(5);
    const buyers = await usersWanted(5);
    const event = await insertEvent(prisma, { totalSeats: 10, seatsAvailable: 0 });
    const held = [];
    for (const holder of holders) {
      held.push(await insertBooking(prisma, { userId: holder.id, eventId: event.id, tickets: 2 }));
    }

    const responses = await Promise.all([
      ...held.map((booking, index) => cancel(holders[index]!.token, booking.id)),
      ...buyers.map((buyer) => book(buyer.token, event.id, 2)),
    ]);

    const cancels = responses.slice(0, 5);
    const bookings = responses.slice(5);
    expect(statuses(cancels)).toEqual(Array(5).fill(200));
    // Buyers that ran before enough cancels were done are refused; the rest get seats.
    expect(statuses(bookings).every((status) => status === 201 || status === 409)).toBe(true);
    const accepted = bookings.filter((response) => response.status === 201).length;
    const inventory = await inventoryOf(event.id);
    expect(inventory.seatsAvailable).toBeGreaterThanOrEqual(0);
    expect(inventory.seatsAvailable).toBeLessThanOrEqual(inventory.totalSeats);
    expect(inventory.ticketsSold).toBe(accepted * 2);
    expect(inventory.seatsAvailable).toBe(inventory.totalSeats - inventory.ticketsSold);
    expect(inventory.bookings).toBe(accepted);
  });
});
