import { bookSchema } from '../../src/schemas/booking.schemas';

describe('bookSchema (T3 3.1, BR6)', () => {
  it.each([1, 2, 5, 10])('accepts %i tickets and returns exactly { tickets }', (tickets) => {
    expect(bookSchema.parse({ tickets })).toEqual({ tickets });
  });

  it.each([
    ['zero', 0],
    ['a negative number', -1],
    ['a fraction', 1.5],
    ['a tiny fraction above the limit', 10.0001],
    ['one more than the 10 ticket cap', 11],
    ['a huge number', Number.MAX_SAFE_INTEGER],
    ['a number sent as a string', '2'],
    ['a decimal string', '1.5'],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['null', null],
    ['undefined', undefined],
    ['true', true],
    ['an array', [2]],
    ['an object', { value: 2 }],
  ])('rejects tickets given as %s', (_label, tickets) => {
    const result = bookSchema.safeParse({ tickets });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain('tickets');
  });

  it('rejects a body with no tickets', () => {
    expect(bookSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    'userId',
    'eventId',
    'unitPriceInPaise',
    'totalPriceInPaise',
    'status',
    'bookingReference',
  ])('rejects the unknown key %s instead of ignoring it, so a client cannot set it', (key) => {
    const result = bookSchema.safeParse({ tickets: 2, [key]: 'x' });

    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'unrecognized_keys', keys: [key] })]),
    );
  });

  it.each([
    ['a string', '2'],
    ['a number', 2],
    ['null', null],
    ['an array', [2]],
  ])('rejects a body that is %s rather than an object', (_label, body) => {
    expect(bookSchema.safeParse(body).success).toBe(false);
  });
});
