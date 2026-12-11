import request from 'supertest';
import { createBookingController } from '../../src/controllers/booking.controller';
import { PrismaBookingRepository } from '../../src/repositories/prisma/PrismaBookingRepository';
import { PrismaEventRepository } from '../../src/repositories/prisma/PrismaEventRepository';
import { PrismaTransactionRunner } from '../../src/repositories/prisma/PrismaTransactionRunner';
import { BookingService } from '../../src/services/BookingService';
import { systemClock } from '../../src/utils/clock';
import { createUserWithToken, insertEvent, type TestUser } from '../helpers/factories';
import { createAppWith, createTestContext, resetDatabase } from '../helpers/testApp';

// Dozens of simultaneous requests share a small connection pool, so they take a while.
jest.setTimeout(60_000);

const context = createTestContext();
const { prisma, app, container } = context;

const book = (token: string, eventId: string, tickets = 1, target = app) =>
  request(target)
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

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('the requests really are in flight together (T4, replaces the dropped 4.1)', () => {
  it('holds the event row locked and sees every booking request blocked on it at once', async () => {
    const buyers = 6;
    const event = await insertEvent(prisma, { totalSeats: buyers, seatsAvailable: buyers });
    const users = await usersWanted(buyers);

    // A separate transaction takes the row lock and keeps it until we say so.
    let release!: () => void;
    const mayRelease = new Promise<void>((resolve) => (release = resolve));
    let lockTaken!: () => void;
    const locked = new Promise<void>((resolve) => (lockTaken = resolve));
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM events WHERE id = ${event.id} FOR UPDATE`;
        lockTaken();
        await mayRelease;
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
    await locked;

    // Everyone books while the row is locked. Promise.all starts all the requests now.
    const pending = Promise.all(users.map((user) => book(user.token, event.id)));

    // Ask PostgreSQL itself how many backends are waiting on a lock right now.
    let blocked = 0;
    const deadline = Date.now() + 15_000;
    while (blocked < buyers && Date.now() < deadline) {
      const [row] = await prisma.$queryRaw<Array<{ blocked: number }>>`
        SELECT count(*)::int AS blocked FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      blocked = row?.blocked ?? 0;
      if (blocked < buyers) await new Promise((resolve) => setTimeout(resolve, 25));
    }

    release();
    await holder;
    const responses = await pending;

    expect(blocked).toBe(buyers);
    // Once released they run one after another against the same row, and none is lost.
    expect(statuses(responses)).toEqual(Array(buyers).fill(201));
    expect(await inventoryOf(event.id)).toEqual({
      totalSeats: buyers,
      seatsAvailable: 0,
      ticketsSold: buyers,
      bookings: buyers,
    });
  });
});

describe('concurrent booking never oversells (T4 4.2 to 4.4)', () => {
  it('gives the last seat to exactly one of two simultaneous buyers, in 10 rounds', async () => {
    const [first, second] = await usersWanted(2);
    const rounds = 10;

    for (let round = 0; round < rounds; round += 1) {
      const event = await insertEvent(prisma, { totalSeats: 1, seatsAvailable: 1 });

      const responses = await Promise.all([
        book(first!.token, event.id),
        book(second!.token, event.id),
      ]);

      expect(statuses(responses).sort()).toEqual([201, 409]);
      expect(await inventoryOf(event.id)).toEqual({
        totalSeats: 1,
        seatsAvailable: 0,
        ticketsSold: 1,
        bookings: 1,
      });
    }
  });

  it('sells exactly 10 of 10 seats to 25 simultaneous buyers and turns 15 away', async () => {
    const event = await insertEvent(prisma, { totalSeats: 10, seatsAvailable: 10 });
    const users = await usersWanted(25);

    const responses = await Promise.all(users.map((user) => book(user.token, event.id)));

    expect(statuses(responses).filter((status) => status === 201)).toHaveLength(10);
    const refused = responses.filter((response) => response.status === 409);
    expect(refused).toHaveLength(15);
    expect(new Set(refused.map((response) => response.body.error.code))).toEqual(
      new Set(['EVENT_SOLD_OUT']),
    );
    expect(await inventoryOf(event.id)).toEqual({
      totalSeats: 10,
      seatsAvailable: 0,
      ticketsSold: 10,
      bookings: 10,
    });
  });

  it('lets two of four buyers of 2 tickets each take 5 seats, leaving 1', async () => {
    const event = await insertEvent(prisma, { totalSeats: 5, seatsAvailable: 5 });
    const users = await usersWanted(4);

    const responses = await Promise.all(users.map((user) => book(user.token, event.id, 2)));

    expect(statuses(responses).filter((status) => status === 201)).toHaveLength(2);
    const refused = responses.filter((response) => response.status === 409);
    expect(refused).toHaveLength(2);
    expect(new Set(refused.map((response) => response.body.error.code))).toEqual(
      new Set(['INSUFFICIENT_SEATS']),
    );
    expect(await inventoryOf(event.id)).toEqual({
      totalSeats: 5,
      seatsAvailable: 1,
      ticketsSold: 4,
      bookings: 2,
    });
  });

  it('lets one of two buyers of 3 tickets take them on 5 seats, and refuses the other with 2 left', async () => {
    const event = await insertEvent(prisma, { totalSeats: 5, seatsAvailable: 5 });
    const [first, second] = await usersWanted(2);

    const responses = await Promise.all([
      book(first!.token, event.id, 3),
      book(second!.token, event.id, 3),
    ]);

    expect(statuses(responses).sort()).toEqual([201, 409]);
    // Seats remain, just too few for the loser: not sold out, and not a partial booking.
    const refused = responses.find((response) => response.status === 409);
    expect(refused?.body.error.code).toBe('INSUFFICIENT_SEATS');
    expect(await inventoryOf(event.id)).toEqual({
      totalSeats: 5,
      seatsAvailable: 2,
      ticketsSold: 3,
      bookings: 1,
    });
  });

  it('keeps seatsAvailable equal to totalSeats minus confirmed tickets, whatever the mix', async () => {
    const event = await insertEvent(prisma, { totalSeats: 20, seatsAvailable: 20 });
    const quantities = [3, 1, 4, 2, 5, 1, 2, 3, 1, 4, 2, 2, 6, 1, 3, 5, 2, 1, 4, 3];
    const users = await usersWanted(quantities.length);

    const responses = await Promise.all(
      users.map((user, index) => book(user.token, event.id, quantities[index])),
    );

    const inventory = await inventoryOf(event.id);
    const accepted = responses.filter((response) => response.status === 201);
    const soldFromResponses = accepted.reduce(
      (sum, response) => sum + (response.body.data.tickets as number),
      0,
    );
    expect(statuses(responses).every((status) => status === 201 || status === 409)).toBe(true);
    expect(inventory.seatsAvailable).toBeGreaterThanOrEqual(0);
    expect(inventory.ticketsSold).toBe(soldFromResponses);
    expect(inventory.seatsAvailable).toBe(inventory.totalSeats - inventory.ticketsSold);
    expect(inventory.bookings).toBe(accepted.length);
  });
});

describe('a failure after the seats are reserved gives them back', () => {
  it('rolls the reservation back when the booking cannot be saved', async () => {
    // Every booking gets the same reference, so the second insert breaks the unique index
    // AFTER its seats were already reserved in the same transaction.
    const collidingService = new BookingService(
      new PrismaEventRepository(prisma),
      new PrismaBookingRepository(prisma),
      new PrismaTransactionRunner(prisma),
      systemClock,
      () => 'EB-COLLIDINGREF001',
    );
    const collidingApp = createAppWith(context, {
      bookings: createBookingController(collidingService),
    });
    const event = await insertEvent(prisma, { totalSeats: 10, seatsAvailable: 10 });
    const [user] = await usersWanted(1);
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const first = await book(user!.token, event.id, 2, collidingApp);
    const second = await book(user!.token, event.id, 3, collidingApp);
    logged.mockRestore();

    expect(first.status).toBe(201);
    expect(second.status).toBe(500);
    expect(second.body.error.code).toBe('INTERNAL_ERROR');
    // 10 - 2 = 8. If the failed booking had kept its 3 seats this would read 5.
    expect(await inventoryOf(event.id)).toEqual({
      totalSeats: 10,
      seatsAvailable: 8,
      ticketsSold: 2,
      bookings: 1,
    });
  });
});
