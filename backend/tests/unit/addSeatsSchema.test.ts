import { addSeatsSchema } from '../../src/schemas/event.schemas';

describe('addSeatsSchema accepts (T6 6.1)', () => {
  it.each([1, 5, 50, 99_999, 100_000])('a whole number of seats: %s', (seats) => {
    const result = addSeatsSchema.safeParse({ seats });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ seats });
  });
});

describe('addSeatsSchema rejects (T6 6.1)', () => {
  it.each([
    ['zero', { seats: 0 }],
    ['one negative seat', { seats: -1 }],
    ['five negative seats', { seats: -5 }],
    ['a fraction', { seats: 2.5 }],
    ['a string of digits', { seats: '10' }],
    ['null', { seats: null }],
    ['a boolean', { seats: true }],
    ['NaN', { seats: Number.NaN }],
    ['infinity', { seats: Number.POSITIVE_INFINITY }],
    ['one more than the limit of 100000', { seats: 100_001 }],
    ['a missing seats field', {}],
    ['an extra key beside seats', { seats: 5, totalSeats: 1000 }],
    ['an extra key trying to set the available seats', { seats: 5, seatsAvailable: 1 }],
    ['an array instead of an object', [5]],
    ['a bare number instead of an object', 5],
  ])('%s', (_label, body) => {
    const result = addSeatsSchema.safeParse(body);

    expect(result.success).toBe(false);
  });

  it('names the seats field in the error, so a client knows what to fix', () => {
    const result = addSeatsSchema.safeParse({ seats: 0 });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain('seats');
  });
});
