import { formatDate } from '../../src/lib/dates';

// The suite runs in Asia/Kolkata (tests/globalSetup.ts), UTC+5:30 with no daylight saving.
describe('formatDate', () => {
  it("writes just the date in the viewer's zone: weekday, day, month, year", () => {
    expect(formatDate('2026-12-19T14:00:00.000Z')).toBe('Sat, 19 Dec 2026');
  });

  it('moves to the next calendar day when the local time passes midnight', () => {
    // 19:00 UTC is 00:30 the next morning in India.
    expect(formatDate('2026-12-19T19:00:00.000Z')).toBe('Sun, 20 Dec 2026');
  });

  it('does not pad the day', () => {
    expect(formatDate('2026-12-05T10:00:00.000Z')).toBe('Sat, 5 Dec 2026');
  });
});
