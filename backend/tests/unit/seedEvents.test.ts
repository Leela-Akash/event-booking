import { createEventSchema } from '../../src/schemas/event.schemas';
import { buildSeedEvents } from '../../src/seed/seedEvents';
import { EVENT_CATEGORIES } from '../../src/types/event';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAfter = (now: Date, date: Date) => (date.getTime() - now.getTime()) / DAY_MS;

// The venue is written "Venue name, City", so the city is whatever follows the last comma.
const cityOf = (venue: string) => venue.split(',').pop()?.trim() ?? '';

describe('buildSeedEvents catalogue (12.2)', () => {
  it('builds 12 events', () => {
    expect(buildSeedEvents(NOW)).toHaveLength(12);
  });

  it('covers every event category', () => {
    const categories = new Set(buildSeedEvents(NOW).map((event) => event.category));

    expect([...categories].sort()).toEqual([...EVENT_CATEGORIES].sort());
  });

  it('spreads across at least 8 Indian cities', () => {
    const cities = new Set(buildSeedEvents(NOW).map((event) => cityOf(event.venue)));

    expect(cities.size).toBeGreaterThanOrEqual(8);
    expect(cities.has('')).toBe(false);
  });

  it('uses stable, unique, normalised codes that start with DEMO-', () => {
    const codes = buildSeedEvents(NOW).map((event) => event.code);

    expect(codes).toHaveLength(12);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^DEMO-[A-Z0-9]+(-[A-Z0-9]+)*$/);
  });

  it('marks every name as demo data, so nobody reads it as a real schedule', () => {
    const names = buildSeedEvents(NOW).map((event) => event.name);

    expect(names).toHaveLength(12);
    for (const name of names) expect(name).toMatch(/\(Demo\)$/);
  });

  it('passes the same validation as an event an admin creates', () => {
    const events = buildSeedEvents(NOW);

    expect(events).toHaveLength(12);
    for (const event of events) {
      const result = createEventSchema.safeParse({
        ...event,
        startsAt: event.startsAt.toISOString(),
      });
      expect(result.error?.issues).toBeUndefined();
      expect(result.success).toBe(true);
    }
  });

  it('prices in whole paise and has a spread of prices and sizes', () => {
    const events = buildSeedEvents(NOW);

    expect(events).toHaveLength(12);
    for (const event of events) expect(Number.isInteger(event.ticketPriceInPaise)).toBe(true);
    expect(new Set(events.map((event) => event.ticketPriceInPaise)).size).toBeGreaterThan(3);
    expect(new Set(events.map((event) => event.totalSeats)).size).toBeGreaterThan(3);
  });
});

describe('buildSeedEvents dates (12.2)', () => {
  it('starts every event at least 14 days after now', () => {
    const events = buildSeedEvents(NOW);

    expect(events).toHaveLength(12);
    for (const event of events) {
      expect(daysAfter(NOW, event.startsAt)).toBeGreaterThanOrEqual(14);
    }
  });

  it('starts every event within 60 days of now, so a demo stays fresh but not endless', () => {
    const events = buildSeedEvents(NOW);

    expect(events).toHaveLength(12);
    for (const event of events) {
      expect(daysAfter(NOW, event.startsAt)).toBeLessThanOrEqual(60);
    }
  });

  it('gives the same events for the same now, and moves every date with now', () => {
    const first = buildSeedEvents(NOW);
    const again = buildSeedEvents(NOW);
    const tenDaysLater = new Date(NOW.getTime() + 10 * DAY_MS);
    const shifted = buildSeedEvents(tenDaysLater);

    expect(first).toHaveLength(12);
    expect(again).toEqual(first);
    expect(shifted.map((event) => event.code)).toEqual(first.map((event) => event.code));
    expect(shifted.map((event) => event.startsAt.getTime() - 10 * DAY_MS)).toEqual(
      first.map((event) => event.startsAt.getTime()),
    );
  });
});
