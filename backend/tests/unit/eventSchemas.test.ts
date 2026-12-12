import { bookSchema } from '../../src/schemas/booking.schemas';
import { idParamSchema } from '../../src/schemas/common.schemas';
import {
  addSeatsSchema,
  createEventSchema,
  listQuerySchema,
  searchQuerySchema,
  updateEventSchema,
} from '../../src/schemas/event.schemas';

// The six fields an admin may edit with PUT.
const validUpdate = {
  code: 'MUM-ROCK-01',
  name: 'Rock Night',
  venue: 'Jio World Garden, Mumbai',
  category: 'CONCERT',
  startsAt: '2027-01-20T14:30:00.000Z',
  ticketPriceInPaise: 149900,
};

// Creating an event also sets the seat count, which PUT can never change.
const validCreate = { ...validUpdate, totalSeats: 500 };

type Parsed = {
  success: boolean;
  error?: { issues: Array<{ path: PropertyKey[]; code: string }> };
};

function issuePaths(result: Parsed): string[] {
  return (result.error?.issues ?? []).map((issue) => issue.path.join('.'));
}

describe('createEventSchema (T2 2.2)', () => {
  it('accepts a valid event and turns startsAt into a Date', () => {
    const result = createEventSchema.parse(validCreate);

    expect(result).toEqual({ ...validCreate, startsAt: new Date('2027-01-20T14:30:00.000Z') });
  });

  it('trims the code and uppercases it', () => {
    expect(createEventSchema.parse({ ...validCreate, code: '  mum-rock-01 ' }).code).toBe(
      'MUM-ROCK-01',
    );
  });

  it('trims the name and the venue', () => {
    const result = createEventSchema.parse({
      ...validCreate,
      name: '  Rock Night ',
      venue: ' Hall ',
    });

    expect(result).toMatchObject({ name: 'Rock Night', venue: 'Hall' });
  });

  it('honours a timezone offset: 20:00 at +05:30 is 14:30 UTC', () => {
    const result = createEventSchema.parse({
      ...validCreate,
      startsAt: '2027-01-20T20:00:00+05:30',
    });

    expect(result.startsAt).toEqual(new Date('2027-01-20T14:30:00.000Z'));
  });

  it('leaves the "is it in the future" rule to the service, so a past date is not a schema error', () => {
    const result = createEventSchema.safeParse({
      ...validCreate,
      startsAt: '2020-01-01T00:00:00Z',
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ['price of 0 (a free event)', { ticketPriceInPaise: 0 }],
    ['the maximum price of 10,000,000 paise', { ticketPriceInPaise: 10_000_000 }],
    ['a single seat', { totalSeats: 1 }],
    ['the maximum of 1,000,000 seats', { totalSeats: 1_000_000 }],
    ['every category', { category: 'OTHER' }],
  ])('accepts %s', (_label, override) => {
    expect(createEventSchema.safeParse({ ...validCreate, ...override }).success).toBe(true);
  });

  it.each([
    ['code missing', { code: undefined }, 'code'],
    ['code empty', { code: '   ' }, 'code'],
    ['code too short', { code: 'A' }, 'code'],
    ['code too long', { code: 'A'.repeat(33) }, 'code'],
    ['code with a space inside', { code: 'MUM ROCK' }, 'code'],
    ['code with punctuation', { code: 'MUM!ROCK' }, 'code'],
    ['name missing', { name: undefined }, 'name'],
    ['name only spaces', { name: '   ' }, 'name'],
    ['name too long', { name: 'a'.repeat(151) }, 'name'],
    ['venue missing', { venue: undefined }, 'venue'],
    ['venue only spaces', { venue: '  ' }, 'venue'],
    ['venue too long', { venue: 'a'.repeat(201) }, 'venue'],
    ['category not in the list', { category: 'PARTY' }, 'category'],
    ['category in lower case', { category: 'concert' }, 'category'],
    ['startsAt missing', { startsAt: undefined }, 'startsAt'],
    ['startsAt with no timezone offset', { startsAt: '2027-01-20T14:30:00' }, 'startsAt'],
    ['startsAt that is only a date', { startsAt: '2027-01-20' }, 'startsAt'],
    ['startsAt that is not a date', { startsAt: 'tomorrow evening' }, 'startsAt'],
    ['startsAt that does not exist', { startsAt: '2027-02-30T10:00:00Z' }, 'startsAt'],
    ['price negative', { ticketPriceInPaise: -1 }, 'ticketPriceInPaise'],
    ['price fractional', { ticketPriceInPaise: 99.5 }, 'ticketPriceInPaise'],
    ['price sent as a string', { ticketPriceInPaise: '100' }, 'ticketPriceInPaise'],
    ['price above 10,000,000 paise', { ticketPriceInPaise: 10_000_001 }, 'ticketPriceInPaise'],
    ['price null', { ticketPriceInPaise: null }, 'ticketPriceInPaise'],
    ['seats zero', { totalSeats: 0 }, 'totalSeats'],
    ['seats negative', { totalSeats: -10 }, 'totalSeats'],
    ['seats fractional', { totalSeats: 10.5 }, 'totalSeats'],
    ['seats sent as a string', { totalSeats: '100' }, 'totalSeats'],
    ['seats above 1,000,000', { totalSeats: 1_000_001 }, 'totalSeats'],
  ])('rejects: %s', (_label, override, field) => {
    const result = createEventSchema.safeParse({ ...validCreate, ...override });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain(field);
  });

  it.each(['seatsAvailable', 'id', 'createdAt', 'role'])(
    'rejects the unknown key %s instead of ignoring it',
    (key) => {
      const result = createEventSchema.safeParse({ ...validCreate, [key]: 5 });

      expect(result.success).toBe(false);
      expect(result.error?.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'unrecognized_keys', keys: [key] }),
        ]),
      );
    },
  );
});

describe('updateEventSchema (T2 2.7)', () => {
  it('accepts the six editable fields and normalises them like create', () => {
    const result = updateEventSchema.parse({ ...validUpdate, code: ' mum-rock-01 ' });

    expect(result).toEqual({ ...validUpdate, startsAt: new Date('2027-01-20T14:30:00.000Z') });
  });

  it.each(['totalSeats', 'seatsAvailable'])(
    'rejects %s, so seats can only change through add-seats',
    (key) => {
      const result = updateEventSchema.safeParse({ ...validUpdate, [key]: 999 });

      expect(result.success).toBe(false);
      expect(result.error?.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'unrecognized_keys', keys: [key] }),
        ]),
      );
    },
  );

  it.each(['code', 'name', 'venue', 'category', 'startsAt', 'ticketPriceInPaise'])(
    'requires %s, because PUT replaces the whole editable set',
    (field) => {
      const result = updateEventSchema.safeParse({ ...validUpdate, [field]: undefined });

      expect(result.success).toBe(false);
      expect(issuePaths(result)).toContain(field);
    },
  );

  it('applies the same value rules as create', () => {
    const result = updateEventSchema.safeParse({
      ...validUpdate,
      ticketPriceInPaise: -5,
      startsAt: '2027-01-20',
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(expect.arrayContaining(['ticketPriceInPaise', 'startsAt']));
  });
});

describe('searchQuerySchema (T2 2.9)', () => {
  it('applies the defaults: page 1, pageSize 12, and no filters', () => {
    expect(searchQuerySchema.parse({})).toEqual({ page: 1, pageSize: 12 });
  });

  it('turns query strings into typed values', () => {
    const result = searchQuerySchema.parse({
      name: '  rock ',
      venue: 'Garden',
      category: 'CONCERT',
      from: '2027-01-01T00:00:00Z',
      to: '2027-12-31T23:59:59Z',
      minPrice: '50000',
      maxPrice: '200000',
      page: '3',
      pageSize: '20',
    });

    expect(result).toEqual({
      name: 'rock',
      venue: 'Garden',
      category: 'CONCERT',
      from: new Date('2027-01-01T00:00:00Z'),
      to: new Date('2027-12-31T23:59:59Z'),
      minPrice: 50000,
      maxPrice: 200000,
      page: 3,
      pageSize: 20,
    });
  });

  it('allows minPrice equal to maxPrice and from equal to to', () => {
    const result = searchQuerySchema.safeParse({
      minPrice: '100',
      maxPrice: '100',
      from: '2027-01-01T00:00:00Z',
      to: '2027-01-01T00:00:00Z',
    });

    expect(result.success).toBe(true);
  });

  it('accepts a pageSize of exactly 50', () => {
    expect(searchQuerySchema.parse({ pageSize: '50' }).pageSize).toBe(50);
  });

  it.each([
    ['minPrice above maxPrice', { minPrice: '500', maxPrice: '100' }, 'maxPrice'],
    ['from after to', { from: '2027-06-01T00:00:00Z', to: '2027-01-01T00:00:00Z' }, 'to'],
    ['an unknown category', { category: 'PARTY' }, 'category'],
    ['a lower-case category', { category: 'concert' }, 'category'],
    ['a fractional price', { minPrice: '1.5' }, 'minPrice'],
    ['a negative price', { maxPrice: '-1' }, 'maxPrice'],
    ['a price that is not a number', { minPrice: 'cheap' }, 'minPrice'],
    ['an empty price', { minPrice: '' }, 'minPrice'],
    ['a from with no timezone offset', { from: '2027-01-01T00:00:00' }, 'from'],
    ['a to that is not a date', { to: 'next week' }, 'to'],
    ['an empty name', { name: '   ' }, 'name'],
    ['a name over 100 characters', { name: 'a'.repeat(101) }, 'name'],
    ['page 0', { page: '0' }, 'page'],
    ['a negative page', { page: '-1' }, 'page'],
    ['a fractional page', { page: '1.5' }, 'page'],
    ['pageSize 0', { pageSize: '0' }, 'pageSize'],
    ['pageSize above 50', { pageSize: '51' }, 'pageSize'],
    ['a pageSize that is not a number', { pageSize: 'many' }, 'pageSize'],
  ])('rejects %s', (_label, query, field) => {
    const result = searchQuerySchema.safeParse(query);

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain(field);
  });

  it('rejects an unknown query key instead of ignoring it', () => {
    const result = searchQuerySchema.safeParse({ sort: 'price' });

    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'unrecognized_keys', keys: ['sort'] }),
      ]),
    );
  });
});

// The database columns are 32-bit integers, and Prisma passes these values straight into the query:
// a number above this fails there, and the caller gets a 500 instead of a 400.
const MAX_INT32 = 2_147_483_647;

describe('searchQuerySchema: integers the database cannot hold (32-bit limit)', () => {
  it.each(['minPrice', 'maxPrice'])('accepts %s of exactly 2,147,483,647', (field) => {
    expect(searchQuerySchema.parse({ [field]: String(MAX_INT32) })[field as 'minPrice']).toBe(
      MAX_INT32,
    );
  });

  it.each([
    ['minPrice', '2147483648'],
    ['minPrice', '3000000000'],
    ['maxPrice', '2147483648'],
    ['maxPrice', '99999999999'],
    ['maxPrice', '99999999999999999999999'],
  ])('rejects %s of %s with a message that says the limit', (field, value) => {
    const result = searchQuerySchema.safeParse({ [field]: value });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain(field);
    expect(JSON.stringify(result.error?.issues)).toContain(`${field} must be at most ${MAX_INT32}`);
  });

  it('leaves page alone: a huge page is an empty page, not a database error, and stays allowed', () => {
    // Checked against the real database: Prisma sends the offset as a 64-bit number, so
    // (page - 1) * pageSize past 32 bits answers 200 with no events (see the integration test).
    expect(searchQuerySchema.parse({ page: '999999999', pageSize: '50' }).page).toBe(999_999_999);
  });
});

describe('integers in a request body are all capped far below 32 bits', () => {
  // Controls: these already hold, and the sweep is here so that a limit removed later is noticed.
  it.each([
    [
      'createEventSchema totalSeats',
      () => createEventSchema.safeParse({ ...validCreate, totalSeats: MAX_INT32 + 1 }),
    ],
    [
      'createEventSchema price',
      () => createEventSchema.safeParse({ ...validCreate, ticketPriceInPaise: MAX_INT32 + 1 }),
    ],
    [
      'updateEventSchema price',
      () => updateEventSchema.safeParse({ ...validUpdate, ticketPriceInPaise: MAX_INT32 + 1 }),
    ],
    ['addSeatsSchema seats', () => addSeatsSchema.safeParse({ seats: MAX_INT32 + 1 })],
    ['bookSchema tickets', () => bookSchema.safeParse({ tickets: MAX_INT32 + 1 })],
  ])('refuses 2,147,483,648 for %s', (_label, parse) => {
    expect(parse().success).toBe(false);
  });
});

describe('listQuerySchema', () => {
  it('accepts only page and pageSize, with the same defaults and limits', () => {
    expect(listQuerySchema.parse({})).toEqual({ page: 1, pageSize: 12 });
    expect(listQuerySchema.parse({ page: '2', pageSize: '50' })).toEqual({
      page: 2,
      pageSize: 50,
    });
    expect(listQuerySchema.safeParse({ pageSize: '51' }).success).toBe(false);
  });

  it('rejects search filters, which belong to /events/search', () => {
    expect(listQuerySchema.safeParse({ name: 'rock' }).success).toBe(false);
  });
});

describe('idParamSchema', () => {
  it('accepts a UUID', () => {
    const id = '3f2b8c1e-9d4a-4e6b-8f3a-1c2d3e4f5a6b';

    expect(idParamSchema.parse({ id })).toEqual({ id });
  });

  it.each(['abc', '', '123', '3f2b8c1e-9d4a-4e6b-8f3a', 'not-a-uuid-at-all-really-not-one-zzzz'])(
    'rejects %p',
    (id) => {
      expect(idParamSchema.safeParse({ id }).success).toBe(false);
    },
  );
});
