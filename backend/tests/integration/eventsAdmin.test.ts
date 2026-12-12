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

let admin: TestUser;
let user: TestUser;

const asAdmin = (req: request.Test) => req.set('Authorization', `Bearer ${admin.token}`);
const asUser = (req: request.Test) => req.set('Authorization', `Bearer ${user.token}`);

// The six fields PUT may carry.
const validUpdate = {
  code: 'MUM-ROCK-01',
  name: 'Rock Night',
  venue: 'Jio World Garden, Mumbai',
  category: 'CONCERT',
  startsAt: '2099-01-20T14:30:00.000Z',
  ticketPriceInPaise: 149900,
};
// Creating also sets the seat count.
const validEvent = { ...validUpdate, totalSeats: 500 };

beforeEach(async () => {
  await resetDatabase(prisma);
  admin = await createUserWithToken(prisma, container, 'ADMIN');
  user = await createUserWithToken(prisma, container, 'USER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/events (T2 2.10)', () => {
  it('lets an admin create an event: 201, uppercase trimmed code, every seat available', async () => {
    const response = await asAdmin(
      request(app)
        .post('/api/events')
        .send({ ...validEvent, code: '  mum-rock-01 ' }),
    );

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      data: {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        code: 'MUM-ROCK-01',
        name: 'Rock Night',
        venue: 'Jio World Garden, Mumbai',
        category: 'CONCERT',
        startsAt: '2099-01-20T14:30:00.000Z',
        ticketPriceInPaise: 149900,
        totalSeats: 500,
        seatsAvailable: 500,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });
    const row = await prisma.event.findUniqueOrThrow({ where: { id: response.body.data.id } });
    expect(row).toMatchObject({ code: 'MUM-ROCK-01', totalSeats: 500, seatsAvailable: 500 });
  });

  it('stores a start time given with an offset as the same instant in UTC', async () => {
    const response = await asAdmin(
      request(app)
        .post('/api/events')
        .send({ ...validEvent, startsAt: '2099-01-20T20:00:00+05:30' }),
    );

    expect(response.status).toBe(201);
    expect(response.body.data.startsAt).toBe('2099-01-20T14:30:00.000Z');
  });

  it('can create a free event', async () => {
    const response = await asAdmin(
      request(app)
        .post('/api/events')
        .send({ ...validEvent, ticketPriceInPaise: 0 }),
    );

    expect(response.status).toBe(201);
    expect(response.body.data.ticketPriceInPaise).toBe(0);
  });
});

describe('POST /api/events access and validation (T2 2.11)', () => {
  it('refuses a normal user with 403 and creates nothing', async () => {
    const response = await asUser(request(app).post('/api/events').send(validEvent));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await prisma.event.count()).toBe(0);
  });

  it('refuses a request with no token with 401', async () => {
    const response = await request(app).post('/api/events').send(validEvent);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(await prisma.event.count()).toBe(0);
  });

  it('refuses a garbage token with 401', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', 'Bearer not.a.token')
      .send(validEvent);

    expect(response.status).toBe(401);
  });

  it.each([
    ['an empty body', {}, 'code'],
    ['a negative price', { ...validEvent, ticketPriceInPaise: -1 }, 'ticketPriceInPaise'],
    ['zero seats', { ...validEvent, totalSeats: 0 }, 'totalSeats'],
    ['fractional seats', { ...validEvent, totalSeats: 10.5 }, 'totalSeats'],
    ['an unknown category', { ...validEvent, category: 'PARTY' }, 'category'],
    ['a start time in the past', { ...validEvent, startsAt: '2020-01-01T00:00:00Z' }, 'startsAt'],
    [
      'a start time with no timezone',
      { ...validEvent, startsAt: '2099-01-20T14:30:00' },
      'startsAt',
    ],
    ['a name of only spaces', { ...validEvent, name: '   ' }, 'name'],
    ['seatsAvailable smuggled in', { ...validEvent, seatsAvailable: 5 }, 'seatsAvailable'],
    ['an id smuggled in', { ...validEvent, id: randomUUID() }, 'id'],
  ])('answers 400 VALIDATION_ERROR for %s and creates nothing', async (_label, body, field) => {
    const response = await asAdmin(request(app).post('/api/events').send(body));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field })]),
    );
    expect(await prisma.event.count()).toBe(0);
  });
});

describe('POST /api/events duplicate codes (T2 2.12)', () => {
  it('refuses the same code typed differently, with 409 EVENT_CODE_EXISTS', async () => {
    await asAdmin(
      request(app)
        .post('/api/events')
        .send({ ...validEvent, code: 'DL-01' }),
    );

    const response = await asAdmin(
      request(app)
        .post('/api/events')
        .send({ ...validEvent, code: ' dl-01 ' }),
    );

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_CODE_EXISTS');
    expect(await prisma.event.count()).toBe(1);
  });

  it('lets exactly one of two simultaneous creations with the same code win', async () => {
    const [first, second] = await Promise.all([
      asAdmin(
        request(app)
          .post('/api/events')
          .send({ ...validEvent, code: 'RACE-01' }),
      ),
      asAdmin(
        request(app)
          .post('/api/events')
          .send({ ...validEvent, code: 'RACE-01' }),
      ),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect(await prisma.event.count()).toBe(1);
  });
});

describe('PUT /api/events/:id (T2 2.13)', () => {
  it('replaces the six editable fields and leaves the seats alone', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 40 });

    const response = await asAdmin(
      request(app)
        .put(`/api/events/${event.id}`)
        .send({
          ...validUpdate,
          name: 'Rock Night Reloaded',
          ticketPriceInPaise: 199900,
          category: 'FESTIVAL',
        }),
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: event.id,
      code: 'MUM-ROCK-01',
      name: 'Rock Night Reloaded',
      category: 'FESTIVAL',
      ticketPriceInPaise: 199900,
      totalSeats: 100,
      seatsAvailable: 40,
    });
    const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row).toMatchObject({ name: 'Rock Night Reloaded', totalSeats: 100, seatsAvailable: 40 });
  });

  it('lets an event keep its own code, even typed differently', async () => {
    const event = await insertEvent(prisma, { code: 'MUM-ROCK-01' });

    const response = await asAdmin(
      request(app)
        .put(`/api/events/${event.id}`)
        .send({ ...validUpdate, code: ' mum-rock-01 ' }),
    );

    expect(response.status).toBe(200);
    expect(response.body.data.code).toBe('MUM-ROCK-01');
  });

  it("refuses another event's code with 409 and changes nothing", async () => {
    await insertEvent(prisma, { code: 'MUM-ROCK-01' });
    const other = await insertEvent(prisma, { code: 'DEL-JAZZ-02', name: 'Jazz Evening' });

    const response = await asAdmin(request(app).put(`/api/events/${other.id}`).send(validUpdate));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_CODE_EXISTS');
    const row = await prisma.event.findUniqueOrThrow({ where: { id: other.id } });
    expect(row).toMatchObject({ code: 'DEL-JAZZ-02', name: 'Jazz Evening' });
  });

  it.each(['totalSeats', 'seatsAvailable'])(
    'refuses %s in the body with 400, so seats cannot be edited here',
    async (field) => {
      const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });

      const response = await asAdmin(
        request(app)
          .put(`/api/events/${event.id}`)
          .send({ ...validUpdate, [field]: 999 }),
      );

      expect(response.status).toBe(400);
      expect(response.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
      const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
      expect(row).toMatchObject({ totalSeats: 100, seatsAvailable: 100 });
    },
  );

  it('answers 404 EVENT_NOT_FOUND for an event that does not exist', async () => {
    const response = await asAdmin(
      request(app).put(`/api/events/${randomUUID()}`).send(validUpdate),
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const response = await asAdmin(request(app).put('/api/events/not-a-uuid').send(validUpdate));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a start time in the past with 400 and changes nothing', async () => {
    const event = await insertEvent(prisma, { name: 'Unchanged' });

    const response = await asAdmin(
      request(app)
        .put(`/api/events/${event.id}`)
        .send({ ...validUpdate, startsAt: '2020-01-01T00:00:00Z' }),
    );

    expect(response.status).toBe(400);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).name).toBe(
      'Unchanged',
    );
  });

  it('answers 409 EVENT_STARTED for an event that has started, and changes nothing', async () => {
    const event = await insertEvent(prisma, {
      code: 'STARTED-1',
      name: 'Unchanged',
      startsAt: hoursFromNow(-1),
      ticketPriceInPaise: 1000,
    });

    const response = await asAdmin(request(app).put(`/api/events/${event.id}`).send(validUpdate));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    // The row is exactly as it was: every column, the updated-at stamp included.
    expect(await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).toEqual(event);
  });

  it('answers 409, not 400, for a started event even when the new start time is in the past', async () => {
    const event = await insertEvent(prisma, { name: 'Unchanged', startsAt: hoursFromNow(-1) });

    const response = await asAdmin(
      request(app)
        .put(`/api/events/${event.id}`)
        .send({ ...validUpdate, startsAt: '2020-01-01T00:00:00Z' }),
    );

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
  });

  it('cannot revive a started event by giving it a start time in the future', async () => {
    const event = await insertEvent(prisma, { startsAt: hoursFromNow(-1) });

    const response = await asAdmin(request(app).put(`/api/events/${event.id}`).send(validUpdate));

    expect(response.status).toBe(409);
    const stored = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.startsAt).toEqual(event.startsAt);
  });

  it('still edits an event that starts in an hour (control)', async () => {
    const event = await insertEvent(prisma, { name: 'Before', startsAt: hoursFromNow(1) });

    const response = await asAdmin(
      request(app)
        .put(`/api/events/${event.id}`)
        .send({ ...validUpdate, name: 'After' }),
    );

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe('After');
  });

  it('refuses a normal user with 403 and a missing token with 401', async () => {
    const event = await insertEvent(prisma, { name: 'Unchanged' });
    const put = () => request(app).put(`/api/events/${event.id}`).send(validUpdate);

    expect((await asUser(put())).status).toBe(403);
    expect((await put()).status).toBe(401);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).name).toBe(
      'Unchanged',
    );
  });
});

describe('DELETE /api/events/:id (T2 2.17)', () => {
  it('deletes an event with no bookings: 204 and an empty body', async () => {
    const event = await insertEvent(prisma);

    const response = await asAdmin(request(app).delete(`/api/events/${event.id}`));

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(await prisma.event.count()).toBe(0);
  });

  it.each(['CONFIRMED', 'CANCELLED'] as const)(
    'refuses with 409 EVENT_HAS_BOOKINGS when a %s booking exists, and keeps the event',
    async (status) => {
      const event = await insertEvent(prisma);
      await insertBooking(prisma, { userId: user.id, eventId: event.id, status });

      const response = await asAdmin(request(app).delete(`/api/events/${event.id}`));

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('EVENT_HAS_BOOKINGS');
      expect(await prisma.event.count()).toBe(1);
      expect(await prisma.booking.count()).toBe(1);
    },
  );

  it('answers 404 EVENT_NOT_FOUND for an event that does not exist', async () => {
    const response = await asAdmin(request(app).delete(`/api/events/${randomUUID()}`));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const response = await asAdmin(request(app).delete('/api/events/12345'));

    expect(response.status).toBe(400);
  });

  it('refuses a normal user with 403 and a missing token with 401, deleting nothing', async () => {
    const event = await insertEvent(prisma);

    expect((await asUser(request(app).delete(`/api/events/${event.id}`))).status).toBe(403);
    expect((await request(app).delete(`/api/events/${event.id}`)).status).toBe(401);
    expect(await prisma.event.count()).toBe(1);
  });
});

describe('GET /api/admin/events (T2 2.19)', () => {
  it('lists started events too, which the public list hides, oldest first', async () => {
    const started = await insertEvent(prisma, { startsAt: hoursFromNow(-5), code: 'OLD-1' });
    const upcoming = await insertEvent(prisma, { startsAt: hoursFromNow(5), code: 'NEW-1' });

    const response = await asAdmin(request(app).get('/api/admin/events'));

    expect(response.status).toBe(200);
    expect(response.body.data.map((event: { id: string }) => event.id)).toEqual([
      started.id,
      upcoming.id,
    ]);
    expect(response.body.pagination).toEqual({ page: 1, pageSize: 12, total: 2, totalPages: 1 });
  });

  it('paginates', async () => {
    for (let i = 1; i <= 3; i += 1) {
      await insertEvent(prisma, { code: `PAGE-${i}`, startsAt: hoursFromNow(i) });
    }

    const response = await asAdmin(request(app).get('/api/admin/events?page=2&pageSize=2'));

    expect(response.body.data).toHaveLength(1);
    expect(response.body.pagination).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
  });

  it('refuses a normal user with 403 and a missing token with 401', async () => {
    expect((await asUser(request(app).get('/api/admin/events'))).status).toBe(403);
    expect((await request(app).get('/api/admin/events')).status).toBe(401);
  });
});
