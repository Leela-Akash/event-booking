import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  createUserWithToken,
  hoursFromNow,
  insertEvent,
  type TestUser,
} from '../helpers/factories';
import { createTestContext, resetDatabase } from '../helpers/testApp';

// Ten simultaneous requests share a small connection pool, so they take a while.
jest.setTimeout(60_000);

const { prisma, app, container } = createTestContext();

let user: TestUser;
let admin: TestUser;

function addSeats(token: string | undefined, eventId: string, body: unknown = { seats: 1 }) {
  const req = request(app)
    .post(`/api/events/${eventId}/add-seats`)
    .type('json')
    .send(typeof body === 'string' ? body : JSON.stringify(body));
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
}

const seatsOf = async (eventId: string) => {
  const row = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  return { totalSeats: row.totalSeats, seatsAvailable: row.seatsAvailable };
};

beforeEach(async () => {
  await resetDatabase(prisma);
  user = await createUserWithToken(prisma, container, 'USER');
  admin = await createUserWithToken(prisma, container, 'ADMIN');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/events/:id/add-seats by an admin (T6 6.3)', () => {
  it('adds the seats to both counts and answers 200 with the event', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 40 });

    const response = await addSeats(admin.token, event.id, { seats: 50 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: {
        id: event.id,
        code: event.code,
        name: event.name,
        venue: event.venue,
        category: event.category,
        startsAt: event.startsAt.toISOString(),
        ticketPriceInPaise: event.ticketPriceInPaise,
        totalSeats: 150,
        seatsAvailable: 90,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 150, seatsAvailable: 90 });
  });

  it('keeps seatsAvailable equal to totalSeats minus confirmed tickets on an event with bookings', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });
    for (const tickets of [3, 2]) {
      const booked = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${user.token}`)
        .send({ tickets });
      expect(booked.status).toBe(201);
    }

    const response = await addSeats(admin.token, event.id, { seats: 50 });

    expect(response.status).toBe(200);
    // 150 seats, 5 tickets sold, 145 free.
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 150, seatsAvailable: 145 });
  });

  it('makes the new seats bookable: a sold-out event sells again', async () => {
    const event = await insertEvent(prisma, { totalSeats: 1, seatsAvailable: 1 });
    const book = () =>
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${user.token}`)
        .send({ tickets: 2 });
    const refused = await book();
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('INSUFFICIENT_SEATS');

    const added = await addSeats(admin.token, event.id, { seats: 2 });
    const retry = await book();

    expect(added.status).toBe(200);
    expect(retry.status).toBe(201);
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 3, seatsAvailable: 1 });
  });

  it('adds exactly 50 when 10 admins add 5 seats at the same moment', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => addSeats(admin.token, event.id, { seats: 5 })),
    );

    expect(responses.map((response) => response.status)).toEqual(Array(10).fill(200));
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 150, seatsAvailable: 150 });
  });
});

describe('POST /api/events/:id/add-seats seat limit of 1,000,000 (T6)', () => {
  it('lets an event reach exactly 1,000,000 seats', async () => {
    const event = await insertEvent(prisma, { totalSeats: 999_950, seatsAvailable: 999_950 });

    const response = await addSeats(admin.token, event.id, { seats: 50 });

    expect(response.status).toBe(200);
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 1_000_000, seatsAvailable: 1_000_000 });
  });

  it('answers 409 SEAT_LIMIT_EXCEEDED for one seat over the limit, and changes nothing', async () => {
    const event = await insertEvent(prisma, { totalSeats: 999_950, seatsAvailable: 999_900 });

    const response = await addSeats(admin.token, event.id, { seats: 51 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SEAT_LIMIT_EXCEEDED');
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 999_950, seatsAvailable: 999_900 });
  });

  it('refuses any addition to an event that is already at the limit', async () => {
    const event = await insertEvent(prisma, { totalSeats: 1_000_000, seatsAvailable: 1_000_000 });

    const response = await addSeats(admin.token, event.id, { seats: 1 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SEAT_LIMIT_EXCEEDED');
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 1_000_000, seatsAvailable: 1_000_000 });
  });

  it('lets only one of two simultaneous additions through when together they pass the limit', async () => {
    // Headroom is 50. Each addition of 30 fits alone; both together would make 1,000,010.
    const event = await insertEvent(prisma, { totalSeats: 999_950, seatsAvailable: 999_950 });

    // Hold the event row locked, so both requests are provably in flight at the same moment.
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

    let settled = false;
    const pending = Promise.all([
      addSeats(admin.token, event.id, { seats: 30 }),
      addSeats(admin.token, event.id, { seats: 30 }),
    ]).finally(() => {
      settled = true;
    });

    // Ask PostgreSQL itself how many backends are waiting on a lock right now.
    let blocked = 0;
    const deadline = Date.now() + 15_000;
    while (blocked < 2 && !settled && Date.now() < deadline) {
      const [row] = await prisma.$queryRaw<Array<{ blocked: number }>>`
        SELECT count(*)::int AS blocked FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      blocked = row?.blocked ?? 0;
      if (blocked < 2) await new Promise((resolve) => setTimeout(resolve, 25));
    }

    release();
    await holder;
    const responses = await pending;

    expect(blocked).toBe(2);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const refused = responses.find((response) => response.status === 409);
    expect(refused?.body.error.code).toBe('SEAT_LIMIT_EXCEEDED');
    // Exactly one addition of 30 landed: never 1,000,010.
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 999_980, seatsAvailable: 999_980 });
  });
});

describe('POST /api/events/:id/add-seats access (T6 6.4)', () => {
  it('answers 403 FORBIDDEN to a USER, and changes nothing', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 40 });

    const response = await addSeats(user.token, event.id, { seats: 50 });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 100, seatsAvailable: 40 });
  });

  it('answers 403 to a USER even for an event that has started: the role is checked first', async () => {
    const event = await insertEvent(prisma, { startsAt: hoursFromNow(-1) });

    const response = await addSeats(user.token, event.id, { seats: 5 });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('answers 401 without a token, and changes nothing', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 40 });

    const response = await addSeats(undefined, event.id, { seats: 50 });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 100, seatsAvailable: 40 });
  });
});

describe('POST /api/events/:id/add-seats validation and errors (T6 6.4)', () => {
  it.each([
    ['zero', '{"seats":0}'],
    ['negative', '{"seats":-5}'],
    ['a fraction', '{"seats":2.5}'],
    ['a string', '{"seats":"10"}'],
    ['null', '{"seats":null}'],
    ['missing', '{}'],
    ['more than 100000', '{"seats":100001}'],
    ['an extra key trying to set the total', '{"seats":5,"totalSeats":1000}'],
    ['an extra key trying to set the available seats', '{"seats":5,"seatsAvailable":1}'],
    ['an array instead of an object', '[5]'],
  ])('answers 400 VALIDATION_ERROR for %s and changes nothing', async (_label, body) => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 40 });

    const response = await addSeats(admin.token, event.id, body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 100, seatsAvailable: 40 });
  });

  it('answers 404 EVENT_NOT_FOUND for a well-formed id that does not exist', async () => {
    const response = await addSeats(admin.token, randomUUID(), { seats: 5 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const response = await addSeats(admin.token, 'not-a-uuid', { seats: 5 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('answers 409 EVENT_STARTED for an event that has started, and changes nothing', async () => {
    const event = await insertEvent(prisma, {
      startsAt: hoursFromNow(-1),
      totalSeats: 100,
      seatsAvailable: 40,
    });

    const response = await addSeats(admin.token, event.id, { seats: 50 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    expect(await seatsOf(event.id)).toEqual({ totalSeats: 100, seatsAvailable: 40 });
  });
});
