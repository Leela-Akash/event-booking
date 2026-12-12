import { formatCountdown } from '../../src/lib/countdown';

/** Milliseconds from days, hours, minutes and seconds, so a row reads like the sentence it expects. */
const ms = (days = 0, hours = 0, minutes = 0, seconds = 0, millis = 0) =>
  (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000 + millis;

describe('formatCountdown: short, as on a card', () => {
  it.each([
    ['two days four hours and some minutes', ms(2, 4, 30, 15), '2d 4h'],
    ['one day and one hour', ms(1, 1), '1d 1h'],
    ['a month away', ms(30, 23, 59), '30d 23h'],
    ['eleven hours twenty minutes', ms(0, 11, 20, 5), '11h 20m'],
    ['one hour and one minute', ms(0, 1, 1), '1h 1m'],
    ['the last minute of the hour before', ms(0, 23, 59, 59), '23h 59m'],
    ['forty-five minutes', ms(0, 0, 45), '45m'],
    ['one minute exactly', ms(0, 0, 1), '1m'],
    ['59 minutes and 59 seconds', ms(0, 0, 59, 59, 999), '59m'],
  ])('says %s', (_what, remaining, expected) => {
    expect(formatCountdown(remaining)).toBe(expected);
  });

  it.each([
    ['a day and ten minutes: the hours are zero, so only the day is shown', ms(1, 0, 10), '1d'],
    ['exactly 24 hours', ms(0, 24), '1d'],
    ['exactly one hour', ms(0, 1), '1h'],
    ['an hour and 59 seconds', ms(0, 1, 0, 59), '1h'],
    ['exactly three days', ms(3), '3d'],
  ])('leaves out a second unit that is zero: %s', (_what, remaining, expected) => {
    expect(formatCountdown(remaining)).toBe(expected);
  });

  it('is the short form when no style is given', () => {
    expect(formatCountdown(ms(2, 4))).toBe(formatCountdown(ms(2, 4), 'short'));
  });
});

describe('formatCountdown: long, as in a dialog', () => {
  it.each([
    ['two days four hours', ms(2, 4, 30, 15), '2 days 4 hours'],
    ['eleven hours twenty minutes', ms(0, 11, 20, 5), '11 hours 20 minutes'],
    ['forty-five minutes', ms(0, 0, 45), '45 minutes'],
    ['one day one hour', ms(1, 1), '1 day 1 hour'],
    ['one hour one minute', ms(0, 1, 1), '1 hour 1 minute'],
    ['one minute', ms(0, 0, 1), '1 minute'],
    ['a day and ten minutes', ms(1, 0, 10), '1 day'],
    ['exactly one hour', ms(0, 1), '1 hour'],
    ['three days', ms(3), '3 days'],
  ])('says %s', (_what, remaining, expected) => {
    expect(formatCountdown(remaining, 'long')).toBe(expected);
  });
});

describe.each(['short', 'long'] as const)(
  'formatCountdown, %s: the last minute and the start',
  (style) => {
    it.each([
      ['one millisecond', 1],
      ['half a minute', ms(0, 0, 0, 30)],
      ['a millisecond under a minute', ms(0, 0, 1) - 1],
    ])('says "Starting soon" for %s left', (_what, remaining) => {
      expect(formatCountdown(remaining, style)).toBe('Starting soon');
    });

    it.each([
      ['the exact start', 0],
      ['a millisecond after the start', -1],
      ['a day after the start', -ms(1)],
    ])('says "Event started" at %s', (_what, remaining) => {
      expect(formatCountdown(remaining, style)).toBe('Event started');
    });
  },
);
