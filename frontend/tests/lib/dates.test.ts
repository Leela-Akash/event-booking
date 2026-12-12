import { dateTile, formatDateTime, formatTime, formatTimeWithZone } from '../../src/lib/dates';

// The suite runs in Asia/Kolkata (tests/globalSetup.ts), UTC+5:30 with no daylight saving.
describe('formatDateTime', () => {
  it("writes an instant in the viewer's own zone, with a 12-hour clock and capital PM", () => {
    expect(formatDateTime('2026-12-19T14:00:00.000Z')).toBe('Sat, 19 Dec 2026, 7:30 PM');
  });

  it('moves to the next calendar day when the local time passes midnight', () => {
    // 19:00 UTC is 00:30 the next morning in India.
    expect(formatDateTime('2026-12-19T19:00:00.000Z')).toBe('Sun, 20 Dec 2026, 12:30 AM');
  });

  it('writes the morning in AM and does not pad the hour', () => {
    expect(formatDateTime('2026-12-19T03:35:00.000Z')).toBe('Sat, 19 Dec 2026, 9:05 AM');
  });
});

describe('formatTime', () => {
  it("writes just the clock time, in the viewer's zone", () => {
    expect(formatTime('2026-12-19T14:00:00.000Z')).toBe('7:30 PM');
    expect(formatTime('2026-12-19T19:00:00.000Z')).toBe('12:30 AM');
  });
});

describe('formatTimeWithZone', () => {
  it('says IST for a viewer in India, so a reviewer abroad is not left guessing', () => {
    expect(formatTimeWithZone('2026-12-19T14:00:00.000Z')).toBe('7:30 PM IST');
    expect(formatTimeWithZone('2026-12-19T19:00:00.000Z')).toBe('12:30 AM IST');
  });

  it.each([
    ['America/New_York', '2026-12-19T14:00:00.000Z', '9:00 AM EST'],
    ['America/New_York', '2026-07-19T14:00:00.000Z', '10:00 AM EDT'],
    ['America/Los_Angeles', '2026-12-19T14:00:00.000Z', '6:00 AM PST'],
    ['Europe/London', '2026-12-19T14:00:00.000Z', '2:00 PM GMT'],
    ['Asia/Kolkata', '2026-12-19T14:00:00.000Z', '7:30 PM IST'],
  ])("says the viewer's own zone name in %s: %s is %s", (zone, iso, expected) => {
    expect(formatTimeWithZone(iso, zone)).toBe(expected);
  });

  it('writes a zone with no short name of its own as an offset', () => {
    expect(formatTimeWithZone('2026-12-19T14:00:00.000Z', 'Asia/Tokyo')).toBe('11:00 PM GMT+9');
  });
});

describe('dateTile', () => {
  it("gives the day, month and weekday as they are in the viewer's zone", () => {
    expect(dateTile('2026-12-19T14:00:00.000Z')).toEqual({
      day: '19',
      month: 'Dec',
      weekday: 'Sat',
    });
  });

  it('does not pad a single-digit day', () => {
    expect(dateTile('2026-12-05T14:00:00.000Z')).toEqual({
      day: '5',
      month: 'Dec',
      weekday: 'Sat',
    });
  });

  it('follows the local calendar day, not the UTC one', () => {
    expect(dateTile('2026-12-19T19:00:00.000Z')).toEqual({
      day: '20',
      month: 'Dec',
      weekday: 'Sun',
    });
  });
});
