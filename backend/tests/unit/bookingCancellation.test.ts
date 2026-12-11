import { BookingService } from '../../src/services/BookingService';
import {
  FakeTransactionRunner,
  InMemoryBookingRepository,
  InMemoryEventRepository,
} from '../helpers/fakes';

const NOW = new Date('2027-01-10T10:00:00.000Z');
const LATER = new Date('2027-02-01T18:00:00.000Z');

function setup() {
  const calls: string[] = [];
  const events = new InMemoryEventRepository(calls);
  const bookings = new InMemoryBookingRepository(events, calls);
  const runner = new FakeTransactionRunner(calls);
  const service = new BookingService(
    events,
    bookings,
    runner,
    () => NOW,
    () => 'EB-NOTUSEDHERE0000',
  );
  return { calls, events, bookings, runner, service };
}

/** An event with 4 seats held by one booking of 4 tickets, owned by "owner". */
function withBooking(overrides: { startsAt?: Date; status?: 'CONFIRMED' | 'CANCELLED' } = {}) {
  const context = setup();
  const event = context.events.seed({
    totalSeats: 100,
    seatsAvailable: 96,
    startsAt: overrides.startsAt ?? LATER,
  });
  const booking = context.bookings.seed({
    userId: 'owner',
    eventId: event.id,
    tickets: 4,
    status: overrides.status ?? 'CONFIRMED',
  });
  return { ...context, event, booking };
}

/** The parts of a refusal a client can see. */
function shapeOf(value: unknown) {
  const { status, code, message } = value as { status?: number; code?: string; message?: string };
  return { status, code, message };
}

describe('BookingService.cancel success (T5 5.1)', () => {
  it('returns the booking as CANCELLED, stamped with the injected clock', async () => {
    const { booking, service } = withBooking();

    const cancelled = await service.cancel('owner', booking.id);

    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancelledAt).toEqual(NOW);
    expect(cancelled.id).toBe(booking.id);
    expect(cancelled.bookingReference).toBe(booking.bookingReference);
  });

  it('gives back exactly the seats of the booking and leaves the total alone', async () => {
    const { booking, event, service } = withBooking();

    await service.cancel('owner', booking.id);

    expect(event.seatsAvailable).toBe(100);
    expect(event.totalSeats).toBe(100);
  });

  it('cancels and restores inside ONE transaction, in that order, with the same handle', async () => {
    const { calls, bookings, booking, event, events, runner, service } = withBooking();

    await service.cancel('owner', booking.id);

    expect(calls).toEqual(['begin', 'cancel', 'restore', 'commit']);
    expect(bookings.cancellations).toEqual([
      { id: booking.id, userId: 'owner', now: NOW, tx: runner.tx },
    ]);
    expect(events.restorations).toEqual([{ id: event.id, tickets: 4, now: NOW, tx: runner.tx }]);
    expect(runner.committed).toBe(1);
  });

  it('rolls the whole cancellation back when giving the seats back fails', async () => {
    const { booking, events, runner, service } = withBooking();
    events.failNextRestoreWith = new Error('database went away');

    await expect(service.cancel('owner', booking.id)).rejects.toThrow('database went away');

    expect(runner.rolledBack).toBe(1);
    expect(runner.committed).toBe(0);
  });

  it('returns only the allow-listed fields: no user id, event id or seat counts', async () => {
    const { booking, service } = withBooking();

    const cancelled = await service.cancel('owner', booking.id);

    // Without this, a view of the wrong booking state would pass the key checks below.
    expect(cancelled.status).toBe('CANCELLED');
    expect(Object.keys(cancelled).sort()).toEqual(
      [
        'bookedAt',
        'bookingReference',
        'cancelledAt',
        'event',
        'id',
        'status',
        'tickets',
        'totalPriceInPaise',
        'unitPriceInPaise',
      ].sort(),
    );
    expect(Object.keys(cancelled.event).sort()).toEqual(
      ['category', 'code', 'id', 'name', 'startsAt', 'venue'].sort(),
    );
  });

  it('still cancels when the event starts one millisecond after now', async () => {
    const { booking, event, service } = withBooking({
      startsAt: new Date(NOW.getTime() + 1),
    });

    const cancelled = await service.cancel('owner', booking.id);

    expect(cancelled.status).toBe('CANCELLED');
    expect(event.seatsAvailable).toBe(100);
  });
});

describe('BookingService.cancel refusals (T5 5.2)', () => {
  it("answers 404 BOOKING_NOT_FOUND for someone else's booking, and changes nothing", async () => {
    const { booking, event, events, service } = withBooking();

    await expect(service.cancel('intruder', booking.id)).rejects.toMatchObject({
      status: 404,
      code: 'BOOKING_NOT_FOUND',
    });

    expect(booking.status).toBe('CONFIRMED');
    expect(booking.cancelledAt).toBeNull();
    expect(event.seatsAvailable).toBe(96);
    expect(events.restorations).toEqual([]);
  });

  it("gives the same answer for someone else's booking as for one that does not exist", async () => {
    const { booking, service } = withBooking();

    const notMine = await service.cancel('intruder', booking.id).catch((error: unknown) => error);
    const missing = await service
      .cancel('intruder', 'booking-999')
      .catch((error: unknown) => error);

    expect(shapeOf(notMine)).toEqual(shapeOf(missing));
    expect(shapeOf(missing)).toMatchObject({ status: 404, code: 'BOOKING_NOT_FOUND' });
  });

  it("does not reveal that someone else's booking is already cancelled", async () => {
    const { booking, service } = withBooking({ status: 'CANCELLED' });

    await expect(service.cancel('intruder', booking.id)).rejects.toMatchObject({
      status: 404,
      code: 'BOOKING_NOT_FOUND',
    });
  });

  it('answers 404 BOOKING_NOT_FOUND for a booking that does not exist', async () => {
    const { events, service } = withBooking();

    await expect(service.cancel('owner', 'booking-999')).rejects.toMatchObject({
      status: 404,
      code: 'BOOKING_NOT_FOUND',
    });

    expect(events.restorations).toEqual([]);
  });

  it('answers 409 BOOKING_ALREADY_CANCELLED for a cancelled booking, and restores nothing', async () => {
    const { booking, event, events, service } = withBooking({ status: 'CANCELLED' });

    await expect(service.cancel('owner', booking.id)).rejects.toMatchObject({
      status: 409,
      code: 'BOOKING_ALREADY_CANCELLED',
    });

    expect(event.seatsAvailable).toBe(96);
    expect(events.restorations).toEqual([]);
  });

  it('cancels once: a second cancel is refused and gives no seats back twice', async () => {
    const { booking, event, events, service } = withBooking();

    await service.cancel('owner', booking.id);
    await expect(service.cancel('owner', booking.id)).rejects.toMatchObject({
      status: 409,
      code: 'BOOKING_ALREADY_CANCELLED',
    });

    expect(event.seatsAvailable).toBe(100);
    expect(events.restorations).toHaveLength(1);
  });

  it('answers 409 EVENT_STARTED once the event has started, and leaves the booking CONFIRMED', async () => {
    const { booking, event, events, service } = withBooking({
      startsAt: new Date(NOW.getTime() - 60_000),
    });

    await expect(service.cancel('owner', booking.id)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });

    expect(booking.status).toBe('CONFIRMED');
    expect(event.seatsAvailable).toBe(96);
    expect(events.restorations).toEqual([]);
  });

  it('counts an event starting exactly now as started', async () => {
    const { booking, service } = withBooking({ startsAt: NOW });

    await expect(service.cancel('owner', booking.id)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });
  });

  it('reports BOOKING_ALREADY_CANCELLED, not EVENT_STARTED, for a cancelled booking on a started event', async () => {
    const { booking, service } = withBooking({
      startsAt: new Date(NOW.getTime() - 60_000),
      status: 'CANCELLED',
    });

    await expect(service.cancel('owner', booking.id)).rejects.toMatchObject({
      status: 409,
      code: 'BOOKING_ALREADY_CANCELLED',
    });
  });
});
