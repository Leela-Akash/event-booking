import { eventStatus } from '../../src/lib/eventStatus';
import { afterNow, makeEvent, NOW } from '../msw/factories';

const now = NOW.getTime();
const HOUR = 3_600_000;

function status(overrides: Parameters<typeof makeEvent>[0], at = now) {
  return eventStatus(makeEvent(overrides), at);
}

describe('eventStatus: available and sold out', () => {
  it('is available with plenty of seats left and a start ahead', () => {
    expect(status({ totalSeats: 500, seatsAvailable: 358, startsAt: afterNow(HOUR) })).toBe(
      'available',
    );
  });

  it('is sold out with no seats left', () => {
    expect(status({ totalSeats: 500, seatsAvailable: 0, startsAt: afterNow(HOUR) })).toBe(
      'soldout',
    );
  });
});

describe('eventStatus: started', () => {
  it('is started once the start time has passed', () => {
    expect(status({ startsAt: afterNow(-1) })).toBe('started');
  });

  it('is started at the exact start instant', () => {
    expect(status({ startsAt: afterNow(0) })).toBe('started');
  });

  it('is still available one millisecond before the start', () => {
    expect(status({ startsAt: afterNow(1) })).toBe('available');
  });

  it('is "started" before "sold out" when both are true, because the booking is closed either way', () => {
    expect(status({ startsAt: afterNow(-HOUR), seatsAvailable: 0 })).toBe('started');
  });

  it('uses the time it is given, not the clock', () => {
    const event = makeEvent({ startsAt: afterNow(HOUR) });
    expect(eventStatus(event, now)).toBe('available');
    expect(eventStatus(event, now + HOUR)).toBe('started');
  });
});

describe('eventStatus: low on seats', () => {
  it.each([
    ['10 of 500: 10 seats or fewer, and also under 10%', 500, 10, 'low'],
    ['12 of 500: not 10 or fewer, but under 10% of 500 (50)', 500, 12, 'low'],
    ['50 of 500: exactly 10%', 500, 50, 'low'],
    ['51 of 500: just over 10%', 500, 51, 'available'],
    ['1 of 500', 500, 1, 'low'],
    ['11 of 25: over 10 seats and over 10%', 25, 11, 'available'],
    ['10 of 25: 10 seats is always low, even though it is 40%', 25, 10, 'low'],
    ['5 of 5: a small event is low from the start', 5, 5, 'low'],
    ['100 of 1000: exactly 10%', 1000, 100, 'low'],
    ['101 of 1000', 1000, 101, 'available'],
    ['50 of 505: 10% is 50.5', 505, 50, 'low'],
    ['51 of 505', 505, 51, 'available'],
  ])('%s', (_what, totalSeats, seatsAvailable, expected) => {
    expect(status({ totalSeats, seatsAvailable, startsAt: afterNow(HOUR) })).toBe(expected);
  });

  it('is sold out, not low, at zero', () => {
    expect(status({ totalSeats: 500, seatsAvailable: 0, startsAt: afterNow(HOUR) })).toBe(
      'soldout',
    );
  });
});
