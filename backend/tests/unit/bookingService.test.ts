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
  let counter = 0;
  const service = new BookingService(
    events,
    bookings,
    runner,
    () => NOW,
    () => `EB-REFERENCE${String((counter += 1)).padStart(4, '0')}`,
  );
  return { calls, events, bookings, runner, service };
}

describe('BookingService.book success (T3 3.3)', () => {
  it('returns a confirmed booking priced at tickets times the unit price', async () => {
    const { events, service } = setup();
    const event = events.seed({ ticketPriceInPaise: 49900, startsAt: LATER });

    const booking = await service.book('user-1', event.id, { tickets: 3 });

    expect(booking).toEqual({
      id: expect.any(String),
      bookingReference: 'EB-REFERENCE0001',
      tickets: 3,
      unitPriceInPaise: 49900,
      totalPriceInPaise: 149700,
      status: 'CONFIRMED',
      bookedAt: expect.any(Date),
      cancelledAt: null,
      event: {
        id: event.id,
        code: event.code,
        name: event.name,
        venue: event.venue,
        category: event.category,
        startsAt: LATER,
      },
    });
  });

  it('never exposes the user or event id, the seat counts or the current price on the booking', async () => {
    const { events, service } = setup();
    const event = events.seed({ startsAt: LATER });

    const booking = await service.book('user-1', event.id, { tickets: 1 });

    expect(Object.keys(booking).sort()).toEqual(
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
    expect(Object.keys(booking.event).sort()).toEqual(
      ['category', 'code', 'id', 'name', 'startsAt', 'venue'].sort(),
    );
  });

  it('stores exactly the caller, the event, the quantity and the price snapshot', async () => {
    const { bookings, events, service } = setup();
    const event = events.seed({ ticketPriceInPaise: 25000, startsAt: LATER });

    await service.book('user-7', event.id, { tickets: 4 });

    expect(bookings.created.map((entry) => entry.data)).toEqual([
      {
        bookingReference: 'EB-REFERENCE0001',
        userId: 'user-7',
        eventId: event.id,
        tickets: 4,
        unitPriceInPaise: 25000,
        totalPriceInPaise: 100000,
      },
    ]);
  });

  it('takes the seats: available drops by the quantity and the total is unchanged', async () => {
    const { events, service } = setup();
    const event = events.seed({ totalSeats: 100, seatsAvailable: 100, startsAt: LATER });

    await service.book('user-1', event.id, { tickets: 3 });

    expect(event.seatsAvailable).toBe(97);
    expect(event.totalSeats).toBe(100);
  });

  it('reserves the seats with the injected clock, not the system time', async () => {
    const { events, service } = setup();
    const event = events.seed({ startsAt: LATER });

    await service.book('user-1', event.id, { tickets: 2 });

    expect(events.reservations).toEqual([
      { id: event.id, tickets: 2, now: NOW, tx: expect.anything() },
    ]);
  });

  it('reserves the seats and inserts the booking inside ONE transaction, in that order', async () => {
    const { calls, bookings, events, runner, service } = setup();
    const event = events.seed({ startsAt: LATER });

    await service.book('user-1', event.id, { tickets: 1 });

    expect(calls).toEqual(['begin', 'reserve', 'insert', 'commit']);
    expect(runner.committed).toBe(1);
    expect(events.reservations[0]?.tx).toBe(runner.tx);
    expect(bookings.created[0]?.tx).toBe(runner.tx);
  });

  it('can take the very last seats', async () => {
    const { events, service } = setup();
    const event = events.seed({ totalSeats: 5, seatsAvailable: 2, startsAt: LATER });

    await expect(service.book('user-1', event.id, { tickets: 2 })).resolves.toMatchObject({
      tickets: 2,
    });
    expect(event.seatsAvailable).toBe(0);
  });

  it('succeeds when the quantity equals the seats left exactly, and leaves none', async () => {
    const { events, service } = setup();
    const event = events.seed({ totalSeats: 10, seatsAvailable: 3, startsAt: LATER });

    const booking = await service.book('user-1', event.id, { tickets: 3 });

    expect(booking.tickets).toBe(3);
    expect(event.seatsAvailable).toBe(0);
  });

  it('refuses one ticket more than the seats left, and takes none', async () => {
    const { events, service } = setup();
    const event = events.seed({ totalSeats: 10, seatsAvailable: 3, startsAt: LATER });

    await expect(service.book('user-1', event.id, { tickets: 4 })).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_SEATS',
    });
    expect(event.seatsAvailable).toBe(3);
  });

  it('books a free event for 0 paise', async () => {
    const { events, service } = setup();
    const event = events.seed({ ticketPriceInPaise: 0, startsAt: LATER });

    await expect(service.book('user-1', event.id, { tickets: 3 })).resolves.toMatchObject({
      unitPriceInPaise: 0,
      totalPriceInPaise: 0,
    });
  });

  it('prices each booking at the event price of that moment, so an old booking keeps its price', async () => {
    const { events, service } = setup();
    const event = events.seed({ ticketPriceInPaise: 10000, startsAt: LATER });

    const first = await service.book('user-1', event.id, { tickets: 1 });
    event.ticketPriceInPaise = 20000;
    const second = await service.book('user-1', event.id, { tickets: 1 });

    expect(first.unitPriceInPaise).toBe(10000);
    expect(second.unitPriceInPaise).toBe(20000);
  });
});

describe('BookingService.book refusals (T3 3.4)', () => {
  const afterRefusal = (setupResult: ReturnType<typeof setup>) => {
    expect(setupResult.bookings.created).toEqual([]);
    expect(setupResult.runner.committed).toBe(0);
    expect(setupResult.runner.rolledBack).toBe(1);
  };

  it('answers 404 EVENT_NOT_FOUND for an event that does not exist', async () => {
    const context = setup();

    await expect(
      context.service.book('user-1', 'no-such-event', { tickets: 1 }),
    ).rejects.toMatchObject({ status: 404, code: 'EVENT_NOT_FOUND' });
    afterRefusal(context);
  });

  it('answers 409 EVENT_STARTED for an event that started earlier', async () => {
    const context = setup();
    const event = context.events.seed({ startsAt: new Date(NOW.getTime() - 60_000) });

    await expect(context.service.book('user-1', event.id, { tickets: 1 })).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });
    expect(event.seatsAvailable).toBe(100);
    afterRefusal(context);
  });

  it('counts an event starting exactly now as started', async () => {
    const context = setup();
    const event = context.events.seed({ startsAt: NOW });

    await expect(context.service.book('user-1', event.id, { tickets: 1 })).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });
    afterRefusal(context);
  });

  it('accepts an event starting one millisecond from now', async () => {
    const context = setup();
    const event = context.events.seed({ startsAt: new Date(NOW.getTime() + 1) });

    await expect(context.service.book('user-1', event.id, { tickets: 1 })).resolves.toMatchObject({
      tickets: 1,
    });
  });

  it('reports a started event as started even when it is also sold out', async () => {
    const context = setup();
    const event = context.events.seed({
      startsAt: new Date(NOW.getTime() - 1),
      seatsAvailable: 0,
    });

    await expect(context.service.book('user-1', event.id, { tickets: 1 })).rejects.toMatchObject({
      code: 'EVENT_STARTED',
    });
  });

  it('answers 409 EVENT_SOLD_OUT when no seats are left', async () => {
    const context = setup();
    const event = context.events.seed({ seatsAvailable: 0, startsAt: LATER });

    await expect(context.service.book('user-1', event.id, { tickets: 1 })).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_SOLD_OUT',
    });
    afterRefusal(context);
  });

  it('answers 409 INSUFFICIENT_SEATS and says how many are left', async () => {
    const context = setup();
    const event = context.events.seed({ seatsAvailable: 2, startsAt: LATER });

    await expect(context.service.book('user-1', event.id, { tickets: 3 })).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_SEATS',
      message: expect.stringContaining('2'),
    });
    expect(event.seatsAvailable).toBe(2);
    afterRefusal(context);
  });

  it('does not commit when the booking insert itself fails, and passes the error on', async () => {
    const context = setup();
    const event = context.events.seed({ startsAt: LATER });
    const failure = new Error('connection lost');
    context.bookings.failNextCreateWith = failure;

    await expect(context.service.book('user-1', event.id, { tickets: 1 })).rejects.toBe(failure);
    expect(context.runner.committed).toBe(0);
    expect(context.runner.rolledBack).toBe(1);
  });
});

describe('BookingService.listMine (T3 3.5)', () => {
  it("asks the repository for the caller's bookings only", async () => {
    const { bookings, service } = setup();

    await service.listMine('user-9');

    expect(bookings.findByUserCalls).toEqual(['user-9']);
  });

  it('returns the caller’s bookings and nobody else’s', async () => {
    const { events, service } = setup();
    const event = events.seed({ startsAt: LATER });
    await service.book('user-1', event.id, { tickets: 1 });
    await service.book('user-2', event.id, { tickets: 2 });
    await service.book('user-1', event.id, { tickets: 3 });

    const mine = await service.listMine('user-1');

    expect(mine.map((booking) => booking.tickets).sort()).toEqual([1, 3]);
  });

  it('returns an empty list for someone with no bookings', async () => {
    const { service } = setup();

    await expect(service.listMine('nobody')).resolves.toEqual([]);
  });

  it('does not open a transaction just to read', async () => {
    const { calls, service } = setup();

    await service.listMine('user-1');

    expect(calls).toEqual([]);
  });
});
