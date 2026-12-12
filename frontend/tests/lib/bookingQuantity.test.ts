import {
  bookingTotal,
  clampQuantity,
  MAX_TICKETS_PER_BOOKING,
  maxTicketsFor,
} from '../../src/lib/bookingQuantity';

describe('MAX_TICKETS_PER_BOOKING', () => {
  it('is 10, the same cap the backend enforces', () => {
    expect(MAX_TICKETS_PER_BOOKING).toBe(10);
  });
});

describe('maxTicketsFor', () => {
  it.each([
    [500, 10],
    [11, 10],
    [10, 10],
    [9, 9],
    [4, 4],
    [1, 1],
    [0, 0],
    [-3, 0],
  ])('with %i seats left, at most %i tickets', (seats, most) => {
    expect(maxTicketsFor(seats)).toBe(most);
  });
});

describe('clampQuantity', () => {
  it.each([
    // [wanted, seats left, result]
    [5, 500, 5],
    [1, 500, 1],
    [10, 500, 10],
    [11, 500, 10],
    [250, 500, 10],
    [0, 500, 1],
    [-2, 500, 1],
    [7, 4, 4],
    [3, 4, 3],
    [3, 1, 1],
  ])('wanting %i with %i seats left gives %i', (wanted, seats, result) => {
    expect(clampQuantity(wanted, seats)).toBe(result);
  });

  it('gives 0 when no seat is left, because there is nothing to choose', () => {
    expect(clampQuantity(1, 0)).toBe(0);
    expect(clampQuantity(5, 0)).toBe(0);
  });
});

describe('bookingTotal', () => {
  it.each([
    [2, 149_900, 299_800],
    [3, 79_950, 239_850],
    [1, 1, 1],
    [10, 0, 0],
    [10, 149_900, 1_499_000],
  ])('%i tickets at %i paise cost %i paise', (tickets, unit, total) => {
    expect(bookingTotal(tickets, unit)).toBe(total);
  });

  it('stays a whole number of paise, so money is never a fraction', () => {
    expect(Number.isInteger(bookingTotal(7, 33_333))).toBe(true);
  });
});
