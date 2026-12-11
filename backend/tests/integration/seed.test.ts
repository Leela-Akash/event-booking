import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { PrismaClient } from '../../src/generated/prisma/client';
import { runSeed } from '../../src/seed/runSeed';
import { buildSeedEvents } from '../../src/seed/seedEvents';
import { createUserWithToken, insertBooking, insertEvent } from '../helpers/factories';
import { createTestContext, resetDatabase } from '../helpers/testApp';

// bcrypt at cost 4 and a few dozen rows: quick, but the database round trips add up.
jest.setTimeout(60_000);

const { prisma, app, container } = createTestContext();

const NOW = new Date();
const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = 'SeedAdmin123';
// A cost of 4 is allowed only because NODE_ENV is "test"; it keeps bcrypt fast in the suite.
const env = {
  NODE_ENV: 'test',
  ADMIN_EMAIL: 'admin@example.com',
  ADMIN_PASSWORD: PASSWORD,
  BCRYPT_ROUNDS: '4',
};

function seed(overrides: NodeJS.ProcessEnv = {}, at: Date = NOW, client: PrismaClient = prisma) {
  return runSeed({ prisma: client, env: { ...env, ...overrides }, clock: () => at });
}

const counts = async () => ({
  users: await prisma.user.count(),
  events: await prisma.event.count(),
  bookings: await prisma.booking.count(),
});

const seededEvents = () =>
  prisma.event.findMany({ where: { code: { startsWith: 'DEMO-' } }, orderBy: { code: 'asc' } });

/** The admin row. Asserts it exists, so a missing admin fails as "expected a row, got null". */
async function adminRow() {
  const row = await prisma.user.findUnique({ where: { email: env.ADMIN_EMAIL } });
  expect(row).not.toBeNull();
  return row!;
}

/**
 * A database client whose event writes always fail, inside or outside a transaction. If the
 * seed is atomic, the admin it wrote before the failing event write must disappear too.
 */
function withFailingEventWrites(client: PrismaClient): PrismaClient {
  const writes = new Set([
    'create',
    'createMany',
    'createManyAndReturn',
    'upsert',
    'update',
    'updateMany',
  ]);
  const guardEvent = (event: object) =>
    new Proxy(event, {
      get(target, prop) {
        if (typeof prop === 'string' && writes.has(prop)) {
          return () => {
            throw new Error('simulated event write failure');
          };
        }
        const value = Reflect.get(target, prop);
        return typeof value === 'function'
          ? (value as (...args: unknown[]) => unknown).bind(target)
          : value;
      },
    });
  const guardTx = (tx: object) =>
    new Proxy(tx, {
      get(target, prop) {
        const value = Reflect.get(target, prop);
        if (prop === 'event') return guardEvent(value as object);
        return typeof value === 'function'
          ? (value as (...args: unknown[]) => unknown).bind(target)
          : value;
      },
    });
  return new Proxy(client, {
    get(target, prop) {
      const value = Reflect.get(target, prop);
      if (prop === 'event') return guardEvent(value as object);
      if (prop === '$transaction') {
        return (work: unknown, options?: unknown) =>
          (target.$transaction as (...args: unknown[]) => unknown)(
            typeof work === 'function'
              ? (tx: object) => (work as (tx: object) => unknown)(guardTx(tx))
              : work,
            options,
          );
      }
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
}

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('runSeed creates the admin and the demo events (12.1, 12.2)', () => {
  it('creates an ADMIN from ADMIN_EMAIL and reports it', async () => {
    const summary = await seed();

    const admin = await adminRow();
    expect(admin.role).toBe('ADMIN');
    expect(summary).toEqual({
      admin: 'created',
      eventsCreated: 12,
      eventsExisting: 0,
      expiredNotTouched: [],
    });
  });

  it('stores a bcrypt hash of the password, never the password', async () => {
    await seed();

    const admin = await adminRow();
    expect(admin.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(admin.passwordHash).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, admin.passwordHash)).toBe(true);
  });

  it('leaves the plain password in no column of any row', async () => {
    await seed();

    const rows = await prisma.$queryRaw<Array<{ row: string }>>`
      SELECT to_jsonb(u)::text AS row FROM users u`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.row).not.toContain(PASSWORD);
  });

  it('makes an admin who can log in through the real API', async () => {
    await seed();

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: env.ADMIN_EMAIL, password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body.data.user.role).toBe('ADMIN');
  });

  it('stores all 12 demo events, fully available and at least 14 days ahead', async () => {
    await seed();

    const events = await seededEvents();
    expect(events).toHaveLength(12);
    expect(events.map((event) => event.code)).toEqual(
      buildSeedEvents(NOW)
        .map((event) => event.code)
        .sort(),
    );
    for (const event of events) {
      expect(event.seatsAvailable).toBe(event.totalSeats);
      expect(event.startsAt.getTime() - NOW.getTime()).toBeGreaterThanOrEqual(14 * DAY_MS);
    }
  });
});

describe('runSeed fails safely and writes nothing (12.1)', () => {
  it.each([
    ['ADMIN_EMAIL is missing', { ADMIN_EMAIL: undefined }, 'ADMIN_EMAIL'],
    ['ADMIN_PASSWORD is missing', { ADMIN_PASSWORD: undefined }, 'ADMIN_PASSWORD'],
    ['the password is weak', { ADMIN_PASSWORD: 'weak' }, 'ADMIN_PASSWORD'],
    ['the email is invalid', { ADMIN_EMAIL: 'not-an-email' }, 'ADMIN_EMAIL'],
  ])('when %s: a clear message, no users and no events', async (_label, overrides, variable) => {
    await expect(seed(overrides)).rejects.toThrow(variable);

    expect(await counts()).toEqual({ users: 0, events: 0, bookings: 0 });
  });

  it('refuses when ADMIN_EMAIL belongs to a USER, and promotes and writes nothing', async () => {
    const existing = await prisma.user.create({
      data: { name: 'Akash', email: env.ADMIN_EMAIL, passwordHash: 'existing-hash', role: 'USER' },
    });

    await expect(seed()).rejects.toThrow(/non-admin user/);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
    expect(after).toEqual(existing);
    expect(await counts()).toEqual({ users: 1, events: 0, bookings: 0 });
  });

  it('compares the email the way login does: trimmed and case-insensitive', async () => {
    await prisma.user.create({
      data: { name: 'Akash', email: env.ADMIN_EMAIL, passwordHash: 'existing-hash', role: 'USER' },
    });

    await expect(seed({ ADMIN_EMAIL: '  Admin@Example.COM ' })).rejects.toThrow(/non-admin user/);

    expect(await counts()).toEqual({ users: 1, events: 0, bookings: 0 });
  });

  it('is atomic: if writing the events fails, the admin is not left behind', async () => {
    await expect(seed({}, NOW, withFailingEventWrites(prisma))).rejects.toThrow(
      'simulated event write failure',
    );

    expect(await counts()).toEqual({ users: 0, events: 0, bookings: 0 });
  });
});

describe('runSeed is idempotent (12.1, 12.2)', () => {
  it('gives the same 12 events, with the same ids, when run twice', async () => {
    await seed();
    const first = await seededEvents();

    const summary = await seed();
    const second = await seededEvents();

    expect(first).toHaveLength(12);
    expect(second.map((event) => event.id)).toEqual(first.map((event) => event.id));
    expect(await prisma.event.count()).toBe(12);
    expect(summary).toEqual({
      admin: 'existing',
      eventsCreated: 0,
      eventsExisting: 12,
      expiredNotTouched: [],
    });
  });

  it('leaves one admin with the same hash when run twice', async () => {
    await seed();
    const first = await adminRow();

    await seed();
    const second = await adminRow();

    expect(await prisma.user.count()).toBe(1);
    expect(second).toEqual(first);
  });

  it('cannot rotate the admin password: a different ADMIN_PASSWORD changes nothing', async () => {
    await seed();
    const first = await adminRow();

    await seed({ ADMIN_PASSWORD: 'AnotherPass456' });

    const after = await adminRow();
    expect(after.passwordHash).toBe(first.passwordHash);
    expect(await bcrypt.compare(PASSWORD, after.passwordHash)).toBe(true);
  });
});

describe('runSeed leaves existing data alone (12.2)', () => {
  it('does not touch an existing user or their booking', async () => {
    await seed();
    const [event] = await seededEvents();
    expect(event).toBeDefined();
    const user = await prisma.user.create({
      data: { name: 'Akash', email: 'akash@example.com', passwordHash: 'a-hash', role: 'USER' },
    });
    const booking = await insertBooking(prisma, {
      userId: user.id,
      eventId: event!.id,
      tickets: 2,
    });

    await seed();

    expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toEqual(user);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).toEqual(booking);
    expect(await counts()).toEqual({ users: 2, events: 12, bookings: 1 });
  });

  it('keeps the seats and price of a seeded event that has bookings', async () => {
    await seed();
    const [event] = await seededEvents();
    expect(event).toBeDefined();
    const buyer = await createUserWithToken(prisma, container, 'USER');
    await insertBooking(prisma, { userId: buyer.id, eventId: event!.id, tickets: 3 });
    const changed = await prisma.event.update({
      where: { id: event!.id },
      data: { seatsAvailable: event!.totalSeats - 3, ticketPriceInPaise: 99900 },
    });

    await seed();

    expect(await prisma.event.findUniqueOrThrow({ where: { id: event!.id } })).toEqual(changed);
  });

  it('does not undo an admin edit to a seeded event', async () => {
    await seed();
    const [event] = await seededEvents();
    expect(event).toBeDefined();
    const edited = await prisma.event.update({
      where: { id: event!.id },
      data: { name: 'Renamed by an admin', venue: 'Somewhere else, Pune' },
    });

    await seed();

    expect(await prisma.event.findUniqueOrThrow({ where: { id: event!.id } })).toEqual(edited);
  });

  it('does not touch an event that is not part of the seed', async () => {
    await seed();
    const own = await insertEvent(prisma, {
      code: 'CLUB-NIGHT-1',
      totalSeats: 40,
      seatsAvailable: 7,
    });

    await seed();

    expect(await prisma.event.findUniqueOrThrow({ where: { id: own.id } })).toEqual(own);
    expect(await prisma.event.count()).toBe(13);
  });

  it('leaves a seeded event that has started exactly as it is, bookings included', async () => {
    await seed();
    const before = await seededEvents();
    expect(before).toHaveLength(12);
    const started = before[0]!;
    const buyer = await createUserWithToken(prisma, container, 'USER');
    const booking = await insertBooking(prisma, {
      userId: buyer.id,
      eventId: started.id,
      tickets: 2,
    });
    const later = new Date(started.startsAt.getTime() + 60 * 60 * 1000);
    const expected = before
      .filter((event) => event.startsAt.getTime() <= later.getTime())
      .map((event) => event.code)
      .sort();
    expect(expected).toContain(started.code);

    const summary = await seed({}, later);

    expect(summary.eventsCreated).toBe(0);
    expect(summary.expiredNotTouched.slice().sort()).toEqual(expected);
    expect(await seededEvents()).toEqual(before);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).toEqual(booking);
  });
});
