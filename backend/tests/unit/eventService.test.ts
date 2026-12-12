import { AppError } from '../../src/errors/AppError';
import { EventHasBookingsError } from '../../src/repositories/EventRepository';
import type { CreateEventInput, UpdateEventInput } from '../../src/schemas/event.schemas';
import { EventService } from '../../src/services/EventService';
import { InMemoryEventRepository } from '../helpers/fakes';

const NOW = new Date('2027-01-10T10:00:00.000Z');
const FUTURE = new Date('2027-02-01T18:00:00.000Z');

function setup() {
  const repository = new InMemoryEventRepository();
  const service = new EventService(repository, () => NOW);
  return { repository, service };
}

const editable: UpdateEventInput = {
  code: 'MUM-ROCK-01',
  name: 'Rock Night',
  venue: 'Jio World Garden',
  category: 'CONCERT',
  startsAt: FUTURE,
  ticketPriceInPaise: 149900,
};

const createInput: CreateEventInput = { ...editable, totalSeats: 500 };
const updateInput: UpdateEventInput = { ...editable, name: 'Rock Night Reloaded' };

describe('EventService.create (T2 2.3, 2.4, 2.5)', () => {
  it('starts with every seat available', async () => {
    const { repository, service } = setup();

    const event = await service.create(createInput);

    expect(event.totalSeats).toBe(500);
    expect(event.seatsAvailable).toBe(500);
    expect(repository.created).toEqual([{ ...createInput, seatsAvailable: 500 }]);
  });

  it('rejects a start time in the past without storing anything', async () => {
    const { repository, service } = setup();
    const past = new Date(NOW.getTime() - 1);

    await expect(service.create({ ...createInput, startsAt: past })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'startsAt', message: expect.any(String) }],
    });
    expect(repository.created).toEqual([]);
  });

  it('rejects a start time of exactly now, because an event starting now has started', async () => {
    const { repository, service } = setup();

    await expect(service.create({ ...createInput, startsAt: NOW })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(repository.created).toEqual([]);
  });

  it('accepts a start time one millisecond after now', async () => {
    const { service } = setup();
    const justAfter = new Date(NOW.getTime() + 1);

    await expect(service.create({ ...createInput, startsAt: justAfter })).resolves.toMatchObject({
      startsAt: justAfter,
    });
  });

  it('turns a duplicate code into 409 EVENT_CODE_EXISTS', async () => {
    const { repository, service } = setup();
    repository.seed({ code: 'MUM-ROCK-01' });

    await expect(service.create(createInput)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_CODE_EXISTS',
    });
  });

  it('lets an unexpected repository failure through untouched', async () => {
    const { repository, service } = setup();
    const failure = new Error('connection lost');
    repository.create = async () => {
      throw failure;
    };

    const outcome = await service.create(createInput).catch((error: unknown) => error);

    expect(outcome).toBe(failure);
    expect(outcome).not.toBeInstanceOf(AppError);
  });
});

describe('EventService.update (T2 2.6)', () => {
  it('applies the six editable fields and returns the updated event', async () => {
    const { repository, service } = setup();
    const existing = repository.seed({ code: 'OLD-CODE' });

    const updated = await service.update(existing.id, updateInput);

    expect(updated).toMatchObject({
      id: existing.id,
      name: 'Rock Night Reloaded',
      code: 'MUM-ROCK-01',
    });
    expect(repository.updates).toEqual([{ id: existing.id, changes: updateInput }]);
  });

  it('never touches the seat counts', async () => {
    const { repository, service } = setup();
    const existing = repository.seed({ totalSeats: 100, seatsAvailable: 40 });

    const updated = await service.update(existing.id, updateInput);

    expect(updated.totalSeats).toBe(100);
    expect(updated.seatsAvailable).toBe(40);
  });

  it('lets an event keep its own code', async () => {
    const { repository, service } = setup();
    const existing = repository.seed({ code: 'MUM-ROCK-01' });

    await expect(service.update(existing.id, updateInput)).resolves.toMatchObject({
      code: 'MUM-ROCK-01',
    });
  });

  it("refuses another event's code with 409 EVENT_CODE_EXISTS", async () => {
    const { repository, service } = setup();
    repository.seed({ code: 'MUM-ROCK-01' });
    const second = repository.seed({ code: 'DEL-JAZZ-02' });

    await expect(service.update(second.id, updateInput)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_CODE_EXISTS',
    });
  });

  it('answers 404 EVENT_NOT_FOUND for an event that does not exist', async () => {
    const { repository, service } = setup();

    await expect(service.update('no-such-event', updateInput)).rejects.toMatchObject({
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });
    expect(repository.updates).toEqual([]);
  });

  it('answers 404 when the event is deleted between the lookup and the update', async () => {
    const { repository, service } = setup();
    const existing = repository.seed();
    repository.update = async () => null;

    await expect(service.update(existing.id, updateInput)).rejects.toMatchObject({
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });
  });

  it('rejects a start time in the past without changing the event', async () => {
    const { repository, service } = setup();
    const existing = repository.seed({ name: 'Unchanged' });

    await expect(
      service.update(existing.id, { ...updateInput, startsAt: new Date(NOW.getTime() - 1) }),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    expect(repository.updates).toEqual([]);
    expect(existing.name).toBe('Unchanged');
  });

  it('rejects a start time of exactly now', async () => {
    const { repository, service } = setup();
    const existing = repository.seed();

    await expect(
      service.update(existing.id, { ...updateInput, startsAt: NOW }),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });

  it('reports a missing event before it judges the date', async () => {
    const { service } = setup();

    await expect(
      service.update('no-such-event', { ...updateInput, startsAt: new Date(0) }),
    ).rejects.toMatchObject({ status: 404, code: 'EVENT_NOT_FOUND' });
  });
});

describe('EventService.update on an event that has started', () => {
  it('refuses with 409 EVENT_STARTED, like adding seats, and changes nothing', async () => {
    const { repository, service } = setup();
    const started = repository.seed({
      name: 'Unchanged',
      startsAt: new Date(NOW.getTime() - 60_000),
    });

    await expect(service.update(started.id, updateInput)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });
    expect(repository.updates).toEqual([]);
    expect(started.name).toBe('Unchanged');
  });

  it('treats an event starting exactly now as started', async () => {
    const { repository, service } = setup();
    const startingNow = repository.seed({ startsAt: NOW });

    await expect(service.update(startingNow.id, updateInput)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });
  });

  it('still edits an event that starts one millisecond from now', async () => {
    const { repository, service } = setup();
    const almost = repository.seed({ startsAt: new Date(NOW.getTime() + 1) });

    await expect(service.update(almost.id, updateInput)).resolves.toMatchObject({
      name: 'Rock Night Reloaded',
    });
  });

  it('says the event has started before it judges the new start time, so the answer is 409, not 400', async () => {
    const { repository, service } = setup();
    const started = repository.seed({ startsAt: new Date(NOW.getTime() - 60_000) });

    await expect(
      service.update(started.id, { ...updateInput, startsAt: new Date(0) }),
    ).rejects.toMatchObject({ status: 409, code: 'EVENT_STARTED' });
  });

  it('cannot move a started event back into the future by editing its start time', async () => {
    const { repository, service } = setup();
    const started = repository.seed({ startsAt: new Date(NOW.getTime() - 60_000) });

    await expect(
      service.update(started.id, { ...updateInput, startsAt: FUTURE }),
    ).rejects.toMatchObject({ status: 409, code: 'EVENT_STARTED' });
    expect(started.startsAt.getTime()).toBe(NOW.getTime() - 60_000);
  });

  it('answers 409 when the event starts between the lookup and the update', async () => {
    const { repository, service } = setup();
    const existing = repository.seed({ startsAt: new Date(NOW.getTime() + 1_000) });
    const started = { ...existing, startsAt: new Date(NOW.getTime() - 1) };
    // The first read sees an upcoming event; by the second the clock has passed its start.
    const reads = [existing, started];
    repository.findById = async () => reads.shift() ?? started;
    // The conditional update matches nothing, because the event has started by then.
    repository.update = async () => null;

    await expect(service.update(existing.id, updateInput)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });
  });
});

describe('EventService.delete (T2 2.8)', () => {
  it('deletes an event that has no bookings', async () => {
    const { repository, service } = setup();
    const existing = repository.seed();

    await service.delete(existing.id);

    expect(repository.deletedIds).toEqual([existing.id]);
    expect(repository.events).toEqual([]);
  });

  it('refuses with 409 EVENT_HAS_BOOKINGS when a booking exists, and deletes nothing', async () => {
    const { repository, service } = setup();
    const existing = repository.seed();
    repository.giveBooking(existing.id);

    await expect(service.delete(existing.id)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_HAS_BOOKINGS',
    });
    expect(repository.deletedIds).toEqual([]);
    expect(repository.events).toHaveLength(1);
  });

  it('answers 404 EVENT_NOT_FOUND for an event that does not exist', async () => {
    const { repository, service } = setup();

    await expect(service.delete('no-such-event')).rejects.toMatchObject({
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });
    expect(repository.deletedIds).toEqual([]);
  });

  it('gives the same 409 when a booking slips in after the check and the foreign key refuses', async () => {
    const { repository, service } = setup();
    const existing = repository.seed();
    repository.failNextDeleteWith = new EventHasBookingsError();

    await expect(service.delete(existing.id)).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_HAS_BOOKINGS',
    });
  });

  it('lets an unexpected repository failure through untouched', async () => {
    const { repository, service } = setup();
    const existing = repository.seed();
    const failure = new Error('connection lost');
    repository.failNextDeleteWith = failure;

    await expect(service.delete(existing.id)).rejects.toBe(failure);
  });
});

describe('EventService listing and search (T2 2.14, 2.16, 2.19)', () => {
  const query = { page: 2, pageSize: 10 };

  it('lists upcoming events only: asks for events starting after the clock', async () => {
    const { repository, service } = setup();

    await service.listUpcoming(query);

    expect(repository.searches).toEqual([{ startsAfter: NOW, filters: {}, page: 2, pageSize: 10 }]);
  });

  it('searches upcoming events only, passing every filter through', async () => {
    const { repository, service } = setup();
    const from = new Date('2027-03-01T00:00:00.000Z');

    await service.search({ name: 'rock', category: 'CONCERT', from, maxPrice: 200000, ...query });

    expect(repository.searches).toEqual([
      {
        startsAfter: NOW,
        filters: { name: 'rock', category: 'CONCERT', from, maxPrice: 200000 },
        page: 2,
        pageSize: 10,
      },
    ]);
  });

  it('lists every event, started ones included, for the admin list', async () => {
    const { repository, service } = setup();

    await service.listAll(query);

    expect(repository.searches).toHaveLength(1);
    expect(repository.searches[0]).not.toHaveProperty('startsAfter');
  });

  it('reports the page, the page size, the total and the number of pages', async () => {
    const { repository, service } = setup();
    repository.searchTotal = 25;
    repository.seed();

    const result = await service.listUpcoming(query);

    expect(result.items).toHaveLength(1);
    expect(result.pagination).toEqual({ page: 2, pageSize: 10, total: 25, totalPages: 3 });
  });

  it('rounds the page count up and reports 0 pages when nothing matches', async () => {
    const { repository, service } = setup();

    repository.searchTotal = 21;
    expect((await service.search({ page: 1, pageSize: 10 })).pagination.totalPages).toBe(3);

    repository.searchTotal = 0;
    expect((await service.search({ page: 1, pageSize: 10 })).pagination.totalPages).toBe(0);
  });

  it('uses the clock at the moment of each call, not at construction', async () => {
    const repository = new InMemoryEventRepository();
    let now = NOW;
    const service = new EventService(repository, () => now);

    await service.listUpcoming(query);
    now = new Date('2027-01-11T10:00:00.000Z');
    await service.listUpcoming(query);

    expect(repository.searches.map((search) => search.startsAfter)).toEqual([
      NOW,
      new Date('2027-01-11T10:00:00.000Z'),
    ]);
  });
});
