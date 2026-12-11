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
