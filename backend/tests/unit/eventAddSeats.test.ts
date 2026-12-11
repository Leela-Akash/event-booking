import { AppError } from '../../src/errors/AppError';
import { EventService } from '../../src/services/EventService';
import { InMemoryEventRepository } from '../helpers/fakes';

const NOW = new Date('2027-01-10T10:00:00.000Z');
const LATER = new Date('2027-02-01T18:00:00.000Z');

function setup() {
  const repository = new InMemoryEventRepository();
  const service = new EventService(repository, () => NOW);
  return { repository, service };
}

describe('EventService.addSeats success (T6 6.2)', () => {
  it('raises the total and the available seats by the same amount and returns the event', async () => {
    const { repository, service } = setup();
    const event = repository.seed({ totalSeats: 100, seatsAvailable: 40, startsAt: LATER });

    const updated = await service.addSeats(event.id, { seats: 50 });

    expect(updated.totalSeats).toBe(150);
    expect(updated.seatsAvailable).toBe(90);
    expect(updated.id).toBe(event.id);
  });

  it('asks the repository for exactly that increment, once, with the injected clock', async () => {
    const { repository, service } = setup();
    const event = repository.seed({ startsAt: LATER });

    await service.addSeats(event.id, { seats: 7 });

    expect(repository.additions).toEqual([{ id: event.id, seats: 7, now: NOW }]);
  });

  it('still adds seats when the event starts one millisecond after now', async () => {
    const { repository, service } = setup();
    const event = repository.seed({
      totalSeats: 10,
      seatsAvailable: 10,
      startsAt: new Date(NOW.getTime() + 1),
    });

    const updated = await service.addSeats(event.id, { seats: 5 });

    expect(updated.totalSeats).toBe(15);
  });
});

describe('EventService.addSeats refusals (T6 6.2)', () => {
  it('answers 404 EVENT_NOT_FOUND for an event that does not exist', async () => {
    const { repository, service } = setup();

    await expect(service.addSeats('event-999', { seats: 5 })).rejects.toMatchObject({
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });

    expect(repository.events).toEqual([]);
  });

  it('answers 409 EVENT_STARTED for an event that has started, and changes nothing', async () => {
    const { repository, service } = setup();
    const event = repository.seed({
      totalSeats: 100,
      seatsAvailable: 40,
      startsAt: new Date(NOW.getTime() - 60_000),
    });

    await expect(service.addSeats(event.id, { seats: 50 })).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });

    expect(event.totalSeats).toBe(100);
    expect(event.seatsAvailable).toBe(40);
  });

  it('counts an event starting exactly now as started', async () => {
    const { repository, service } = setup();
    const event = repository.seed({ startsAt: NOW });

    await expect(service.addSeats(event.id, { seats: 5 })).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });
  });

  it('fails as a plain error, not a 409, if nothing changed for a reason the service cannot find', async () => {
    const { repository, service } = setup();
    const event = repository.seed({ totalSeats: 100, seatsAvailable: 40, startsAt: LATER });
    repository.refuseNextAddSeats = true;

    const error = await service.addSeats(event.id, { seats: 5 }).catch((caught: unknown) => caught);

    // The event exists and is ahead, yet the update changed nothing. No rule explains that, so
    // it must surface as a server error, never as a made-up 409 or a silent success.
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(AppError);
    expect(event.totalSeats).toBe(100);
    expect(event.seatsAvailable).toBe(40);
  });
});

describe('EventService.addSeats seat limit of 1,000,000 (T6)', () => {
  it('lets an event reach exactly 1,000,000 seats', async () => {
    const { repository, service } = setup();
    const event = repository.seed({ totalSeats: 999_990, seatsAvailable: 500, startsAt: LATER });

    const updated = await service.addSeats(event.id, { seats: 10 });

    expect(updated.totalSeats).toBe(1_000_000);
    expect(updated.seatsAvailable).toBe(510);
  });

  it('answers 409 SEAT_LIMIT_EXCEEDED for one seat over the limit, and changes nothing', async () => {
    const { repository, service } = setup();
    const event = repository.seed({ totalSeats: 999_995, seatsAvailable: 500, startsAt: LATER });

    await expect(service.addSeats(event.id, { seats: 6 })).rejects.toMatchObject({
      status: 409,
      code: 'SEAT_LIMIT_EXCEEDED',
    });

    expect(event.totalSeats).toBe(999_995);
    expect(event.seatsAvailable).toBe(500);
  });

  it('refuses any addition to an event that is already at the limit', async () => {
    const { repository, service } = setup();
    const event = repository.seed({ totalSeats: 1_000_000, seatsAvailable: 0, startsAt: LATER });

    await expect(service.addSeats(event.id, { seats: 1 })).rejects.toMatchObject({
      status: 409,
      code: 'SEAT_LIMIT_EXCEEDED',
    });
  });

  it('reports EVENT_STARTED, not the limit, when the event has started and is also over it', async () => {
    const { repository, service } = setup();
    const event = repository.seed({
      totalSeats: 1_000_000,
      seatsAvailable: 0,
      startsAt: new Date(NOW.getTime() - 60_000),
    });

    await expect(service.addSeats(event.id, { seats: 1 })).rejects.toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
    });
  });
});
