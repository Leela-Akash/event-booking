import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  createUserWithToken,
  hoursFromNow,
  insertBooking,
  insertEvent,
  type TestUser,
} from '../helpers/factories';
import { createTestContext, resetDatabase } from '../helpers/testApp';

const { prisma, app, container } = createTestContext();

let user: TestUser;
let other: TestUser;
let admin: TestUser;

function book(token: string | undefined, eventId: string, body: unknown = { tickets: 1 }) {
  const req = request(app)
    .post(`/api/events/${eventId}/book`)
    .type('json')
    .send(typeof body === 'string' ? body : JSON.stringify(body));
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
}

const myBookings = (token: string) =>
  request(app).get('/api/bookings/me').set('Authorization', `Bearer ${token}`);

const seatsOf = async (eventId: string) =>
  (await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).seatsAvailable;

beforeEach(async () => {
  await resetDatabase(prisma);
  user = await createUserWithToken(prisma, container, 'USER');
  other = await createUserWithToken(prisma, container, 'USER');
  admin = await createUserWithToken(prisma, container, 'ADMIN');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/events/:id/book (T3 3.6, 3.7)', () => {
  it('creates a confirmed booking and answers 201 with the booking and a summary of the event', async () => {
    const event = await insertEvent(prisma, { ticketPriceInPaise: 49900 });

    const response = await book(user.token, event.id, { tickets: 3 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      data: {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        bookingReference: expect.stringMatching(/^EB-[0-9A-HJKMNP-TV-Z]{16}$/),
        tickets: 3,
        unitPriceInPaise: 49900,
        totalPriceInPaise: 149700,
        status: 'CONFIRMED',
        bookedAt: expect.any(String),
        cancelledAt: null,
        event: {
          id: event.id,
          code: event.code,
          name: event.name,
          venue: event.venue,
          category: event.category,
          startsAt: event.startsAt.toISOString(),
        },
      },
    });
  });

  it('stores the booking against the caller and the event', async () => {
    const event = await insertEvent(prisma);

    const response = await book(user.token, event.id, { tickets: 2 });

    const row = await prisma.booking.findUniqueOrThrow({ where: { id: response.body.data.id } });
    expect(row).toMatchObject({
      userId: user.id,
      eventId: event.id,
      tickets: 2,
      status: 'CONFIRMED',
      cancelledAt: null,
      bookingReference: response.body.data.bookingReference,
    });
  });

  it('takes exactly the booked seats and leaves the total alone', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });

    await book(user.token, event.id, { tickets: 3 });

    const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row).toMatchObject({ seatsAvailable: 97, totalSeats: 100 });
  });

  it('charges tickets times the price: 3 tickets at ₹499 is ₹1,497.00 (149700 paise)', async () => {
    const event = await insertEvent(prisma, { ticketPriceInPaise: 49900 });

    const response = await book(user.token, event.id, { tickets: 3 });

    const row = await prisma.booking.findUniqueOrThrow({ where: { id: response.body.data.id } });
    expect(row).toMatchObject({ unitPriceInPaise: 49900, totalPriceInPaise: 149700 });
  });

  it('lets an admin book like anyone else', async () => {
    const event = await insertEvent(prisma);

    const response = await book(admin.token, event.id, { tickets: 1 });

    expect(response.status).toBe(201);
  });

  it('leaves no trace of the user or event id, or the seat counts, in the response', async () => {
    const event = await insertEvent(prisma);

    const response = await book(user.token, event.id, { tickets: 1 });

    // Without this, an error body would pass the checks below vacuously.
    expect(response.status).toBe(201);
    expect(response.body.data.event.id).toBe(event.id);
    const body = JSON.stringify(response.body);
    expect(body).not.toContain(user.id);
    expect(body).not.toContain('seatsAvailable');
    expect(body).not.toContain('totalSeats');
    expect(body).not.toContain('userId');
  });
});

describe('POST /api/events/:id/book invalid quantity (T3 3.8)', () => {
  it.each([
    ['zero', '{"tickets":0}'],
    ['negative', '{"tickets":-1}'],
    ['a fraction', '{"tickets":1.5}'],
    ['a string', '{"tickets":"2"}'],
    ['null', '{"tickets":null}'],
    ['more than 10', '{"tickets":11}'],
    ['missing', '{}'],
    ['an extra key trying to set the price', '{"tickets":2,"totalPriceInPaise":1}'],
    ['an extra key trying to book for someone else', '{"tickets":2,"userId":"someone"}'],
    ['an array instead of an object', '[2]'],
  ])('answers 400 VALIDATION_ERROR for %s and changes nothing', async (_label, body) => {
    const event = await insertEvent(prisma, { totalSeats: 50, seatsAvailable: 50 });

    const response = await book(user.token, event.id, body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await seatsOf(event.id)).toBe(50);
    expect(await prisma.booking.count()).toBe(0);
  });
});

describe('POST /api/events/:id/book availability (T3 3.9, 3.10)', () => {
  it('answers 409 INSUFFICIENT_SEATS when asking for more than are left, and takes none', async () => {
    const event = await insertEvent(prisma, { totalSeats: 10, seatsAvailable: 2 });

    const response = await book(user.token, event.id, { tickets: 3 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INSUFFICIENT_SEATS');
    expect(await seatsOf(event.id)).toBe(2);
    expect(await prisma.booking.count()).toBe(0);
  });

  it('succeeds when asking for exactly the seats left, and leaves none', async () => {
    const event = await insertEvent(prisma, { totalSeats: 10, seatsAvailable: 3 });

    const response = await book(user.token, event.id, { tickets: 3 });

    expect(response.status).toBe(201);
    expect(await seatsOf(event.id)).toBe(0);
  });

  it('refuses one ticket more than the seats left', async () => {
    const event = await insertEvent(prisma, { totalSeats: 10, seatsAvailable: 3 });

    const response = await book(user.token, event.id, { tickets: 4 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INSUFFICIENT_SEATS');
    expect(await seatsOf(event.id)).toBe(3);
  });

  it('sells the last seat, then answers EVENT_SOLD_OUT to the next buyer', async () => {
    const event = await insertEvent(prisma, { totalSeats: 1, seatsAvailable: 1 });

    const first = await book(user.token, event.id, { tickets: 1 });
    const second = await book(other.token, event.id, { tickets: 1 });

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('EVENT_SOLD_OUT');
    expect(await seatsOf(event.id)).toBe(0);
    expect(await prisma.booking.count()).toBe(1);
  });
});

describe('POST /api/events/:id/book started events (T3 3.11)', () => {
  it('answers 409 EVENT_STARTED for an event that has started, and takes no seats', async () => {
    const event = await insertEvent(prisma, { startsAt: hoursFromNow(-1) });

    const response = await book(user.token, event.id, { tickets: 1 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    expect(await seatsOf(event.id)).toBe(100);
    expect(await prisma.booking.count()).toBe(0);
  });

  it('reports EVENT_STARTED, not sold out, for a started event with no seats', async () => {
    const event = await insertEvent(prisma, { startsAt: hoursFromNow(-1), seatsAvailable: 0 });

    const response = await book(user.token, event.id, { tickets: 1 });

    expect(response.body.error.code).toBe('EVENT_STARTED');
  });
});

describe('POST /api/events/:id/book errors (T3 3.12)', () => {
  it('answers 404 EVENT_NOT_FOUND for a well-formed id that does not exist', async () => {
    const response = await book(user.token, randomUUID(), { tickets: 1 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const response = await book(user.token, 'not-a-uuid', { tickets: 1 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('answers 401 without a token, and books nothing', async () => {
    const event = await insertEvent(prisma);

    const response = await book(undefined, event.id, { tickets: 1 });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(await seatsOf(event.id)).toBe(100);
    expect(await prisma.booking.count()).toBe(0);
  });
});

describe('price snapshot (T3 3.13, BR9)', () => {
  it('keeps the price an earlier booking paid when an admin raises the price afterwards', async () => {
    const event = await insertEvent(prisma, { ticketPriceInPaise: 100000, code: 'SNAP-1' });
    const first = await book(user.token, event.id, { tickets: 2 });

    const raise = await request(app)
      .put(`/api/events/${event.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        code: event.code,
        name: event.name,
        venue: event.venue,
        category: event.category,
        startsAt: event.startsAt.toISOString(),
        ticketPriceInPaise: 250000,
      });
    const second = await book(user.token, event.id, { tickets: 1 });
    const listed = await myBookings(user.token);

    expect(raise.status).toBe(200);
    const byId = new Map(
      listed.body.data.map((booking: { id: string }) => [booking.id, booking]),
    ) as Map<string, { unitPriceInPaise: number; totalPriceInPaise: number }>;
    expect(byId.get(first.body.data.id)).toMatchObject({
      unitPriceInPaise: 100000,
      totalPriceInPaise: 200000,
    });
    expect(byId.get(second.body.data.id)).toMatchObject({
      unitPriceInPaise: 250000,
      totalPriceInPaise: 250000,
    });
  });
});

describe('booking references (T3 3.14)', () => {
  it('gives every booking its own reference, different from its id', async () => {
    const event = await insertEvent(prisma);

    const first = await book(user.token, event.id, { tickets: 1 });
    const second = await book(user.token, event.id, { tickets: 1 });

    expect(first.body.data.bookingReference).not.toBe(second.body.data.bookingReference);
    expect(first.body.data.bookingReference).not.toBe(first.body.data.id);
    expect(first.body.data.bookingReference).toMatch(/^EB-[0-9A-HJKMNP-TV-Z]{16}$/);
  });
});

describe('GET /api/bookings/me (T3 3.15)', () => {
  it("lists only the caller's bookings, newest first, each with its event", async () => {
    const event = await insertEvent(prisma, { name: 'Rock Night', code: 'ROCK' });
    const jazz = await insertEvent(prisma, { name: 'Jazz Evening', code: 'JAZZ' });
    const older = await insertBooking(prisma, {
      userId: user.id,
      eventId: event.id,
      bookedAt: new Date('2027-01-01T10:00:00.000Z'),
    });
    const newer = await insertBooking(prisma, {
      userId: user.id,
      eventId: jazz.id,
      tickets: 2,
      bookedAt: new Date('2027-01-02T10:00:00.000Z'),
    });
    await insertBooking(prisma, { userId: other.id, eventId: event.id });

    const response = await myBookings(user.token);

    expect(response.status).toBe(200);
    expect(response.body.data.map((booking: { id: string }) => booking.id)).toEqual([
      newer.id,
      older.id,
    ]);
    expect(response.body.data[0]).toMatchObject({
      tickets: 2,
      status: 'CONFIRMED',
      event: { id: jazz.id, name: 'Jazz Evening', code: 'JAZZ' },
    });
  });

  it('includes cancelled bookings, marked as cancelled', async () => {
    const event = await insertEvent(prisma);
    await insertBooking(prisma, { userId: user.id, eventId: event.id, status: 'CANCELLED' });

    const response = await myBookings(user.token);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0]).toMatchObject({
      status: 'CANCELLED',
      cancelledAt: expect.any(String),
    });
  });

  it('returns an empty list for someone with no bookings', async () => {
    const response = await myBookings(user.token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [] });
  });

  it('never shows another user’s booking, even for the same event', async () => {
    const event = await insertEvent(prisma);
    await book(other.token, event.id, { tickets: 2 });

    const response = await myBookings(user.token);

    expect(response.body.data).toEqual([]);
  });

  it('does not expose user ids or seat counts', async () => {
    const event = await insertEvent(prisma);
    await insertBooking(prisma, { userId: user.id, eventId: event.id });

    const response = await myBookings(user.token);

    // The list must really contain the booking, or the checks below prove nothing.
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    const body = JSON.stringify(response.body);
    expect(body).not.toContain(user.id);
    expect(body).not.toContain('seatsAvailable');
    expect(body).not.toContain('userId');
  });

  it('answers 401 without a token', async () => {
    const response = await request(app).get('/api/bookings/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });
});
