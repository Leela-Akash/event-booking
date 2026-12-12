import request from 'supertest';
import {
  createUserWithToken,
  hoursFromNow,
  insertEvent,
  type TestUser,
} from '../helpers/factories';
import { createTestContext, resetDatabase } from '../helpers/testApp';

const { prisma, app, container } = createTestContext();

let user: TestUser;
let admin: TestUser;

const asUser = (path: string) =>
  request(app).get(path).set('Authorization', `Bearer ${user.token}`);

const ids = (response: request.Response): string[] =>
  response.body.data.map((event: { id: string }) => event.id);

beforeEach(async () => {
  await resetDatabase(prisma);
  user = await createUserWithToken(prisma, container, 'USER');
  admin = await createUserWithToken(prisma, container, 'ADMIN');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /api/events (T2 2.14)', () => {
  it('lists upcoming events soonest first and hides events that have started', async () => {
    const later = await insertEvent(prisma, { code: 'LATER', startsAt: hoursFromNow(72) });
    const sooner = await insertEvent(prisma, { code: 'SOONER', startsAt: hoursFromNow(2) });
    await insertEvent(prisma, { code: 'STARTED', startsAt: hoursFromNow(-1) });

    const response = await asUser('/api/events');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual([sooner.id, later.id]);
    expect(response.body.pagination).toEqual({ page: 1, pageSize: 12, total: 2, totalPages: 1 });
  });

  it('returns the full event, seats included', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 37 });

    const response = await asUser('/api/events');

    expect(response.body.data[0]).toEqual({
      id: event.id,
      code: event.code,
      name: 'Rock Night',
      venue: 'Jio World Garden, Mumbai',
      category: 'CONCERT',
      startsAt: event.startsAt.toISOString(),
      ticketPriceInPaise: 149900,
      totalSeats: 100,
      seatsAvailable: 37,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
  });

  it('keeps pages stable: events starting together are ordered by id', async () => {
    const startsAt = hoursFromNow(10);
    const b = await insertEvent(prisma, { id: 'bbbbbbbb-0000-4000-8000-000000000000', startsAt });
    const a = await insertEvent(prisma, { id: 'aaaaaaaa-0000-4000-8000-000000000000', startsAt });
    const c = await insertEvent(prisma, { id: 'cccccccc-0000-4000-8000-000000000000', startsAt });

    const page1 = await asUser('/api/events?pageSize=2&page=1');
    const page2 = await asUser('/api/events?pageSize=2&page=2');

    expect([...ids(page1), ...ids(page2)]).toEqual([a.id, b.id, c.id]);
  });

  it('paginates and reports totals; a page past the end is empty, not an error', async () => {
    for (let i = 1; i <= 5; i += 1) {
      await insertEvent(prisma, { code: `P-${i}`, startsAt: hoursFromNow(i) });
    }

    const second = await asUser('/api/events?page=2&pageSize=2');
    const beyond = await asUser('/api/events?page=9&pageSize=2');

    expect(second.body.data).toHaveLength(2);
    expect(second.body.pagination).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
    expect(beyond.status).toBe(200);
    expect(beyond.body.data).toEqual([]);
    expect(beyond.body.pagination).toEqual({ page: 9, pageSize: 2, total: 5, totalPages: 3 });
  });

  it('returns an empty list when there are no events', async () => {
    const response = await asUser('/api/events');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [],
      pagination: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
    });
  });

  it('is open to admins as well as users', async () => {
    const response = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${admin.token}`);

    expect(response.status).toBe(200);
  });

  it('refuses a request with no token with 401', async () => {
    const response = await request(app).get('/api/events');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it.each([
    ['a page size above 50', 'pageSize=51'],
    ['page 0', 'page=0'],
    ['a page that is not a number', 'page=abc'],
    ['an unknown parameter', 'sort=price'],
    ['a search filter, which belongs to /search', 'name=rock'],
  ])('answers 400 VALIDATION_ERROR for %s', async (_label, query) => {
    const response = await asUser(`/api/events?${query}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/events/search (T2 2.15)', () => {
  beforeEach(async () => {
    await insertEvent(prisma, {
      code: 'ROCK',
      name: 'Rock Night',
      venue: 'Jio World Garden, Mumbai',
      category: 'CONCERT',
      startsAt: new Date('2099-03-10T12:00:00.000Z'),
      ticketPriceInPaise: 150000,
    });
    await insertEvent(prisma, {
      code: 'JAZZ',
      name: 'Jazz Evening',
      venue: 'Blue Frog, Delhi',
      category: 'CONCERT',
      startsAt: new Date('2099-04-10T12:00:00.000Z'),
      ticketPriceInPaise: 50000,
    });
    await insertEvent(prisma, {
      code: 'TECH',
      name: 'Rockstar Tech Summit',
      venue: 'HICC, Hyderabad',
      category: 'CONFERENCE',
      startsAt: new Date('2099-05-10T12:00:00.000Z'),
      ticketPriceInPaise: 250000,
    });
  });

  const codes = async (query: string): Promise<string[]> => {
    const response = await asUser(`/api/events/search?${query}`);
    expect(response.status).toBe(200);
    const rows = await prisma.event.findMany({
      where: { id: { in: ids(response) } },
      select: { id: true, code: true },
    });
    return ids(response).map((id) => rows.find((row) => row.id === id)?.code ?? 'MISSING');
  };

  it('finds by part of the name, ignoring letter case', async () => {
    expect(await codes('name=ROCK')).toEqual(['ROCK', 'TECH']);
    expect(await codes('name=jazz')).toEqual(['JAZZ']);
    expect(await codes('name=ight')).toEqual(['ROCK']);
  });

  it('finds by part of the venue, ignoring letter case', async () => {
    expect(await codes('venue=delhi')).toEqual(['JAZZ']);
    expect(await codes('venue=GARDEN')).toEqual(['ROCK']);
  });

  it('treats % and _ as ordinary characters, not wildcards', async () => {
    await insertEvent(prisma, { code: 'PCT', name: 'Fifty% Off Night' });

    expect(await codes('name=%25')).toEqual(['PCT']);
    expect(await codes('name=_')).toEqual([]);
  });

  it('filters by category', async () => {
    expect(await codes('category=CONFERENCE')).toEqual(['TECH']);
    expect(await codes('category=CONCERT')).toEqual(['ROCK', 'JAZZ']);
    expect(await codes('category=SPORTS')).toEqual([]);
  });

  it('filters by start time with inclusive edges', async () => {
    expect(await codes('from=2099-04-10T12:00:00Z')).toEqual(['JAZZ', 'TECH']);
    expect(await codes('to=2099-04-10T12:00:00Z')).toEqual(['ROCK', 'JAZZ']);
    expect(await codes('from=2099-04-10T12:00:00Z&to=2099-04-10T12:00:00Z')).toEqual(['JAZZ']);
  });

  it('understands a timezone offset in from and to', async () => {
    // 17:30 at +05:30 is exactly 12:00 UTC.
    expect(await codes('from=2099-04-10T17:30:00%2B05:30&to=2099-04-10T17:30:00%2B05:30')).toEqual([
      'JAZZ',
    ]);
  });

  it('filters by price in paise with inclusive edges', async () => {
    expect(await codes('minPrice=150000')).toEqual(['ROCK', 'TECH']);
    expect(await codes('maxPrice=150000')).toEqual(['ROCK', 'JAZZ']);
    expect(await codes('minPrice=50000&maxPrice=50000')).toEqual(['JAZZ']);
    expect(await codes('minPrice=1&maxPrice=49999')).toEqual([]);
  });

  it('combines filters with AND', async () => {
    expect(await codes('name=rock&category=CONCERT&maxPrice=200000')).toEqual(['ROCK']);
    expect(await codes('name=rock&category=CONCERT&maxPrice=100')).toEqual([]);
  });

  it('with no filters lists every upcoming event, soonest first', async () => {
    expect(await codes('')).toEqual(['ROCK', 'JAZZ', 'TECH']);
  });

  it('paginates the matches and reports the total of all matches', async () => {
    const response = await asUser('/api/events/search?category=CONCERT&pageSize=1&page=2');

    expect(response.body.data).toHaveLength(1);
    expect(response.body.pagination).toEqual({ page: 2, pageSize: 1, total: 2, totalPages: 2 });
  });

  it('returns an empty list, not an error, when nothing matches', async () => {
    const response = await asUser('/api/events/search?name=nothing-like-this');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [],
      pagination: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
    });
  });

  it.each([
    ['minPrice above maxPrice', 'minPrice=500&maxPrice=100'],
    ['from after to', 'from=2099-06-01T00:00:00Z&to=2099-01-01T00:00:00Z'],
    ['an unknown category', 'category=PARTY'],
    ['a fractional price', 'minPrice=1.5'],
    ['a date with no timezone', 'from=2099-01-01T00:00:00'],
    ['an unknown parameter', 'minprice=100'],
  ])('answers 400 VALIDATION_ERROR for %s', async (_label, query) => {
    const response = await asUser(`/api/events/search?${query}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('refuses a request with no token with 401', async () => {
    const response = await request(app).get('/api/events/search?name=rock');

    expect(response.status).toBe(401);
  });
});

describe('search never returns events that have started (T2 2.16)', () => {
  it('hides a started event even when it matches every filter', async () => {
    await insertEvent(prisma, {
      code: 'STARTED',
      name: 'Rock Night',
      venue: 'Jio World Garden, Mumbai',
      category: 'CONCERT',
      startsAt: hoursFromNow(-2),
      ticketPriceInPaise: 100000,
    });
    const upcoming = await insertEvent(prisma, {
      code: 'UPCOMING',
      name: 'Rock Night',
      venue: 'Jio World Garden, Mumbai',
      category: 'CONCERT',
      startsAt: hoursFromNow(2),
      ticketPriceInPaise: 100000,
    });

    const response = await asUser(
      `/api/events/search?name=rock&venue=garden&category=CONCERT&minPrice=1&maxPrice=200000&from=${encodeURIComponent(
        hoursFromNow(-24).toISOString(),
      )}&to=${encodeURIComponent(hoursFromNow(24).toISOString())}`,
    );

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual([upcoming.id]);
    expect(response.body.pagination.total).toBe(1);
  });

  it('hides a started event from a search whose date range covers only the past', async () => {
    await insertEvent(prisma, { startsAt: hoursFromNow(-3) });

    const response = await asUser(
      `/api/events/search?from=${encodeURIComponent(hoursFromNow(-24).toISOString())}`,
    );

    expect(response.body.data).toEqual([]);
  });
});

// The columns are 32-bit integers and the repository hands these numbers to the database as they
// are, so a price filter above 2,147,483,647 used to fail inside the query and
// come back as a 500. It is the caller's mistake, so it must be a 400.
describe('integers the database cannot hold (32-bit limit)', () => {
  const asAdminUser = (path: string) =>
    request(app).get(path).set('Authorization', `Bearer ${admin.token}`);

  it.each([
    ['minPrice above 2,147,483,647', 'search', 'minPrice=3000000000', 'minPrice'],
    ['maxPrice above 2,147,483,647', 'search', 'maxPrice=2147483648', 'maxPrice'],
    ['a huge maxPrice', 'search', 'maxPrice=99999999999', 'maxPrice'],
  ])('answers 400 VALIDATION_ERROR, not 500, for %s', async (_label, where, query, field) => {
    const path = {
      search: `/api/events/search?${query}`,
      list: `/api/events?${query}`,
      admin: `/api/admin/events?${query}`,
    }[where]!;

    const response = await asAdminUser(path);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field })]),
    );
  });

  it('still answers 200 at the limit: maxPrice 2,147,483,647 finds the event, minPrice finds none', async () => {
    const event = await insertEvent(prisma, { code: 'LIMIT-1' });

    const atMax = await asUser('/api/events/search?maxPrice=2147483647');
    const atMin = await asUser('/api/events/search?minPrice=2147483647');

    expect(atMax.status).toBe(200);
    expect(ids(atMax)).toEqual([event.id]);
    expect(atMin.status).toBe(200);
    expect(atMin.body.data).toEqual([]);
  });

  it('does not touch page: an offset past 32 bits is an empty page with a 200, not a database error', async () => {
    // Checked, not assumed: the driver sends the offset as a 64-bit number, so no limit is needed.
    await insertEvent(prisma, { code: 'LIMIT-2' });

    const response = await asUser('/api/events/search?page=999999999&pageSize=50');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination).toMatchObject({ page: 999999999, pageSize: 50, total: 1 });
  });
});
