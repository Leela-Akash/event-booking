import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createBookingController } from '../../src/controllers/booking.controller';
import { PrismaBookingRepository } from '../../src/repositories/prisma/PrismaBookingRepository';
import { PrismaEventRepository } from '../../src/repositories/prisma/PrismaEventRepository';
import { PrismaTransactionRunner } from '../../src/repositories/prisma/PrismaTransactionRunner';
import { BookingService } from '../../src/services/BookingService';
import { generateBookingReference } from '../../src/utils/bookingReference';
import { systemClock } from '../../src/utils/clock';
import {
  createUserWithToken,
  hoursFromNow,
  insertBooking,
  insertEvent,
  type TestUser,
} from '../helpers/factories';
import { createAppWith, createTestContext, resetDatabase } from '../helpers/testApp';

const context = createTestContext();
const { prisma, app, container } = context;

// Fails on the read that follows a successful seat restore, so the restore has to be undone
// together with the cancel.
class ReadFailsAfterRestoreEventRepository extends PrismaEventRepository {
  override async findById(): Promise<never> {
    throw new Error('read failed after the seats were restored');
  }
}

let user: TestUser;
let other: TestUser;
let admin: TestUser;

const cancel = (token: string | undefined, bookingId: string) => {
  const req = request(app).post(`/api/bookings/${bookingId}/cancel`);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

/** Books through the real endpoint, so seats and the booking row stay consistent. */
async function bookTickets(token: string, eventId: string, tickets: number) {
  const response = await request(app)
    .post(`/api/events/${eventId}/book`)
    .set('Authorization', `Bearer ${token}`)
    .send({ tickets });
  expect(response.status).toBe(201);
  return response.body.data as { id: string; bookingReference: string };
}

const myBookings = (token: string) =>
  request(app).get('/api/bookings/me').set('Authorization', `Bearer ${token}`);

const seatsOf = async (eventId: string) =>
  (await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).seatsAvailable;

const bookingRow = (id: string) => prisma.booking.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  await resetDatabase(prisma);
  user = await createUserWithToken(prisma, container, 'USER');
  other = await createUserWithToken(prisma, container, 'USER');
  admin = await createUserWithToken(prisma, container, 'ADMIN');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/bookings/:id/cancel by the owner (T5 5.3)', () => {
  it('answers 200 with the booking as CANCELLED and a summary of its event', async () => {
    const event = await insertEvent(prisma, { ticketPriceInPaise: 49900 });
    const booked = await bookTickets(user.token, event.id, 3);

    const response = await cancel(user.token, booked.id);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: {
        id: booked.id,
        bookingReference: booked.bookingReference,
        tickets: 3,
        unitPriceInPaise: 49900,
        totalPriceInPaise: 149700,
        status: 'CANCELLED',
        bookedAt: expect.any(String),
        cancelledAt: expect.any(String),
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

  it('keeps the row as CANCELLED with its time and its price snapshot, and deletes nothing', async () => {
    const event = await insertEvent(prisma, { ticketPriceInPaise: 49900 });
    const booked = await bookTickets(user.token, event.id, 3);

    await cancel(user.token, booked.id);

    expect(await bookingRow(booked.id)).toMatchObject({
      userId: user.id,
      eventId: event.id,
      status: 'CANCELLED',
      cancelledAt: expect.any(Date),
      tickets: 3,
      unitPriceInPaise: 49900,
      totalPriceInPaise: 149700,
    });
    expect(await prisma.booking.count()).toBe(1);
  });

  it('gives back exactly the booked seats and leaves the total alone', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });
    const booked = await bookTickets(user.token, event.id, 3);
    expect(await seatsOf(event.id)).toBe(97);

    await cancel(user.token, booked.id);

    const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row).toMatchObject({ seatsAvailable: 100, totalSeats: 100 });
  });

  it('cancels one of two bookings on the same event and gives back only its seats', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });
    const small = await bookTickets(user.token, event.id, 2);
    const large = await bookTickets(user.token, event.id, 3);
    expect(await seatsOf(event.id)).toBe(95);

    const response = await cancel(user.token, small.id);

    expect(response.status).toBe(200);
    expect(await seatsOf(event.id)).toBe(97);
    expect(await bookingRow(small.id)).toMatchObject({ status: 'CANCELLED' });
    expect(await bookingRow(large.id)).toMatchObject({ status: 'CONFIRMED', cancelledAt: null });
  });

  it('leaves no trace of the user or event id or the seat counts in the response', async () => {
    const event = await insertEvent(prisma);
    const booked = await bookTickets(user.token, event.id, 1);

    const response = await cancel(user.token, booked.id);

    // Without this, an error body would pass the checks below vacuously.
    expect(response.status).toBe(200);
    expect(response.body.data.event.id).toBe(event.id);
    const body = JSON.stringify(response.body);
    expect(body).not.toContain(user.id);
    expect(body).not.toContain('userId');
    expect(body).not.toContain('seatsAvailable');
    expect(body).not.toContain('totalSeats');
  });

  it('shows the cancelled booking in GET /api/bookings/me as CANCELLED, next to a live one', async () => {
    const event = await insertEvent(prisma);
    const cancelled = await bookTickets(user.token, event.id, 2);
    const kept = await bookTickets(user.token, event.id, 1);
    await cancel(user.token, cancelled.id);

    const response = await myBookings(user.token);

    expect(response.status).toBe(200);
    const byId = new Map(
      response.body.data.map((booking: { id: string }) => [booking.id, booking]),
    ) as Map<string, { status: string; cancelledAt: string | null }>;
    expect(byId.get(cancelled.id)).toMatchObject({
      status: 'CANCELLED',
      cancelledAt: expect.any(String),
    });
    expect(byId.get(kept.id)).toMatchObject({ status: 'CONFIRMED', cancelledAt: null });
  });
});

describe('POST /api/bookings/:id/cancel by someone else (T5 5.4)', () => {
  it("answers 404 BOOKING_NOT_FOUND for another user's booking, and changes nothing", async () => {
    const event = await insertEvent(prisma);
    const booked = await bookTickets(user.token, event.id, 3);

    const response = await cancel(other.token, booked.id);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('BOOKING_NOT_FOUND');
    expect(await bookingRow(booked.id)).toMatchObject({ status: 'CONFIRMED', cancelledAt: null });
    expect(await seatsOf(event.id)).toBe(97);
  });

  it('answers exactly as it does for a booking that does not exist, so nothing leaks', async () => {
    const event = await insertEvent(prisma);
    const booked = await bookTickets(user.token, event.id, 1);

    const notMine = await cancel(other.token, booked.id);
    const missing = await cancel(other.token, randomUUID());

    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('BOOKING_NOT_FOUND');
    expect(notMine.status).toBe(missing.status);
    expect(notMine.body).toEqual(missing.body);
  });

  it("answers 404 to an admin cancelling a user's booking: cancelling is the owner's action", async () => {
    const event = await insertEvent(prisma);
    const booked = await bookTickets(user.token, event.id, 3);

    const response = await cancel(admin.token, booked.id);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('BOOKING_NOT_FOUND');
    expect(await bookingRow(booked.id)).toMatchObject({ status: 'CONFIRMED' });
    expect(await seatsOf(event.id)).toBe(97);
  });

  it("does not reveal that another user's booking is already cancelled", async () => {
    const event = await insertEvent(prisma);
    const booking = await insertBooking(prisma, {
      userId: user.id,
      eventId: event.id,
      status: 'CANCELLED',
    });

    const response = await cancel(other.token, booking.id);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('BOOKING_NOT_FOUND');
  });
});

describe('POST /api/bookings/:id/cancel refusals (T5 5.5, 5.6, 5.7)', () => {
  it('answers 409 BOOKING_ALREADY_CANCELLED the second time and gives the seats back only once', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });
    const booked = await bookTickets(user.token, event.id, 3);

    const first = await cancel(user.token, booked.id);
    const second = await cancel(user.token, booked.id);

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('BOOKING_ALREADY_CANCELLED');
    expect(await seatsOf(event.id)).toBe(100);
  });

  it('answers 409 EVENT_STARTED once the event has started, and leaves booking and seats alone', async () => {
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });
    const booked = await bookTickets(user.token, event.id, 3);
    await prisma.event.update({ where: { id: event.id }, data: { startsAt: hoursFromNow(-1) } });

    const response = await cancel(user.token, booked.id);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    expect(await bookingRow(booked.id)).toMatchObject({ status: 'CONFIRMED', cancelledAt: null });
    expect(await seatsOf(event.id)).toBe(97);
  });

  it('answers 404 BOOKING_NOT_FOUND for a well-formed id that does not exist', async () => {
    const response = await cancel(user.token, randomUUID());

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('BOOKING_NOT_FOUND');
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const response = await cancel(user.token, 'not-a-uuid');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('answers 401 without a token, and cancels nothing', async () => {
    const event = await insertEvent(prisma);
    const booked = await bookTickets(user.token, event.id, 3);

    const response = await cancel(undefined, booked.id);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(await bookingRow(booked.id)).toMatchObject({ status: 'CONFIRMED' });
    expect(await seatsOf(event.id)).toBe(97);
  });
});

describe('after a cancellation (T5 5.8)', () => {
  it('frees the seat for someone else: the last seat sells again', async () => {
    const event = await insertEvent(prisma, { totalSeats: 1, seatsAvailable: 1 });
    const first = await bookTickets(user.token, event.id, 1);
    const refused = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ tickets: 1 });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('EVENT_SOLD_OUT');

    const cancelled = await cancel(user.token, first.id);
    const retry = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ tickets: 1 });

    expect(cancelled.status).toBe(200);
    expect(retry.status).toBe(201);
    expect(await seatsOf(event.id)).toBe(0);
  });

  it('lets the same user book again: a new booking with a new reference, the old one stays CANCELLED', async () => {
    const event = await insertEvent(prisma);
    const first = await bookTickets(user.token, event.id, 2);
    await cancel(user.token, first.id);

    const second = await bookTickets(user.token, event.id, 2);

    expect(second.id).not.toBe(first.id);
    expect(second.bookingReference).not.toBe(first.bookingReference);
    expect(await bookingRow(first.id)).toMatchObject({ status: 'CANCELLED' });
    expect(await bookingRow(second.id)).toMatchObject({ status: 'CONFIRMED' });
  });
});

describe('cancelling and restoring seats are one transaction (T5 5.1)', () => {
  it('a failing seat restore rolls back the cancel', async () => {
    // A state that cannot arise through the API: a CONFIRMED booking of 3 tickets on an event
    // that already shows every seat free. Giving the 3 seats back would push seats_available
    // past total_seats, which the CHECK constraint forbids, so the restore fails.
    const event = await insertEvent(prisma, { totalSeats: 10, seatsAvailable: 10 });
    const booking = await insertBooking(prisma, {
      userId: user.id,
      eventId: event.id,
      tickets: 3,
    });
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await cancel(user.token, booking.id);
    logged.mockRestore();

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    // The cancellation was rolled back together with the failed restore.
    expect(await bookingRow(booking.id)).toMatchObject({ status: 'CONFIRMED', cancelledAt: null });
    expect(await seatsOf(event.id)).toBe(10);
  });

  it('a failure after the seats were restored rolls the restore back too', async () => {
    // The restore succeeds, then a later read fails. If the restore had run outside the
    // transaction it would already be committed: the booking would be CONFIRMED yet its seats
    // free. The test above cannot see that, because there the restore itself throws.
    const event = await insertEvent(prisma, { totalSeats: 100, seatsAvailable: 100 });
    const booked = await bookTickets(user.token, event.id, 3);
    const failingApp = createAppWith(context, {
      bookings: createBookingController(
        new BookingService(
          new ReadFailsAfterRestoreEventRepository(prisma),
          new PrismaBookingRepository(prisma),
          new PrismaTransactionRunner(prisma),
          systemClock,
          () => generateBookingReference(),
        ),
      ),
    });
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await request(failingApp)
      .post(`/api/bookings/${booked.id}/cancel`)
      .set('Authorization', `Bearer ${user.token}`);
    logged.mockRestore();

    expect(response.status).toBe(500);
    expect(await bookingRow(booked.id)).toMatchObject({ status: 'CONFIRMED', cancelledAt: null });
    // Still 97 left, not 100: the restore was rolled back with the cancel.
    expect(await seatsOf(event.id)).toBe(97);
  });
});
