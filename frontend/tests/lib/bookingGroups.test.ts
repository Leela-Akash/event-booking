import { canCancelBooking, groupBookings } from '../../src/lib/bookingGroups';
import { DAY_MS, NOW } from '../msw/factories';
import { bookingAt, cancelled, ref } from '../msw/bookingsHandlers';

const NOW_MS = NOW.getTime();
const names = (bookings: { event: { name: string } }[]) => bookings.map((b) => b.event.name);

describe('groupBookings', () => {
  it('puts a confirmed booking for an event that is ahead in "upcoming"', () => {
    const ahead = bookingAt('Ahead', DAY_MS);

    expect(groupBookings([ahead], NOW_MS)).toEqual({ upcoming: [ahead], past: [] });
  });

  it('puts a confirmed booking for an event that has started in "past"', () => {
    const started = bookingAt('Started', -DAY_MS);

    expect(groupBookings([started], NOW_MS)).toEqual({ upcoming: [], past: [started] });
  });

  it('counts an event that starts at this very instant as started', () => {
    const now = bookingAt('Now', 0);

    expect(groupBookings([now], NOW_MS).past).toEqual([now]);
    expect(groupBookings([now], NOW_MS - 1).upcoming).toEqual([now]);
  });

  it('puts a cancelled booking in "past" whether its event is ahead or behind', () => {
    const futureCancelled = cancelled(bookingAt('Future', 5 * DAY_MS));
    const pastCancelled = cancelled(bookingAt('Gone', -5 * DAY_MS));

    const { upcoming, past } = groupBookings([futureCancelled, pastCancelled], NOW_MS);

    expect(upcoming).toEqual([]);
    expect(past).toHaveLength(2);
  });

  it('lists the soonest event first in "upcoming"', () => {
    const later = bookingAt('Later', 10 * DAY_MS, { bookingReference: ref(1) });
    const soon = bookingAt('Soon', 2 * DAY_MS, { bookingReference: ref(2) });
    const latest = bookingAt('Latest', 30 * DAY_MS, { bookingReference: ref(3) });

    expect(names(groupBookings([later, soon, latest], NOW_MS).upcoming)).toEqual([
      'Soon',
      'Later',
      'Latest',
    ]);
  });

  it('lists the latest event first in "past", cancelled and started together', () => {
    const started = bookingAt('Yesterday', -DAY_MS);
    const longAgo = bookingAt('Long ago', -5 * DAY_MS);
    const cancelledAhead = cancelled(bookingAt('Cancelled ahead', 40 * DAY_MS));
    const cancelledBehind = cancelled(bookingAt('Cancelled behind', -2 * DAY_MS));

    const { past } = groupBookings([longAgo, cancelledBehind, started, cancelledAhead], NOW_MS);

    expect(names(past)).toEqual(['Cancelled ahead', 'Yesterday', 'Cancelled behind', 'Long ago']);
  });

  it('puts two bookings for the same moment in the order they came, which is newest booked first', () => {
    const first = bookingAt('Same', DAY_MS, { bookingReference: ref(1) });
    const second = { ...first, id: 'other', bookingReference: ref(2) };

    expect(groupBookings([first, second], NOW_MS).upcoming.map((b) => b.bookingReference)).toEqual([
      ref(1),
      ref(2),
    ]);
  });

  it('does not change the list it was given', () => {
    const input = [bookingAt('B', 3 * DAY_MS), bookingAt('A', DAY_MS)];
    const copy = [...input];

    groupBookings(input, NOW_MS);

    expect(input).toEqual(copy);
  });

  it('gives two empty groups for no bookings', () => {
    expect(groupBookings([], NOW_MS)).toEqual({ upcoming: [], past: [] });
  });
});

describe('canCancelBooking', () => {
  it('is true for a confirmed booking whose event is ahead', () => {
    expect(canCancelBooking(bookingAt('Ahead', DAY_MS), NOW_MS)).toBe(true);
  });

  it('is false once the event has started, and at the instant it starts', () => {
    expect(canCancelBooking(bookingAt('Started', -1), NOW_MS)).toBe(false);
    expect(canCancelBooking(bookingAt('Now', 0), NOW_MS)).toBe(false);
  });

  it('is false for a booking that is already cancelled', () => {
    expect(canCancelBooking(cancelled(bookingAt('Ahead', DAY_MS)), NOW_MS)).toBe(false);
  });
});
