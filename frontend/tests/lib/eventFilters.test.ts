import {
  EMPTY_FILTERS,
  filtersFromSearchParams,
  filtersToSearchParams,
  searchQueryFrom,
  validateEventFilters,
  type EventFilters,
} from '../../src/lib/eventFilters';

const filters = (overrides: Partial<EventFilters> = {}): EventFilters => ({
  ...EMPTY_FILTERS,
  ...overrides,
});

describe('filtersFromSearchParams', () => {
  it('is the empty filters, on the first page, for an address with nothing in it', () => {
    expect(filtersFromSearchParams(new URLSearchParams())).toEqual(EMPTY_FILTERS);
  });

  it('reads every filter from its short name in the address', () => {
    const params = new URLSearchParams(
      'q=jazz&category=THEATRE&from=2026-12-20&to=2026-12-31&min=500&max=2000&page=3',
    );

    expect(filtersFromSearchParams(params)).toEqual({
      name: 'jazz',
      category: 'THEATRE',
      from: '2026-12-20',
      to: '2026-12-31',
      minPrice: '500',
      maxPrice: '2000',
      page: 3,
    });
  });

  it('ignores a category that does not exist', () => {
    expect(filtersFromSearchParams(new URLSearchParams('category=OPERA')).category).toBe('');
    expect(filtersFromSearchParams(new URLSearchParams('category=theatre')).category).toBe('');
  });

  it.each(['abc', '0', '-2', '1.5', '', '1e3', ' 2'])(
    'goes to the first page for page=%j, which is not a page number',
    (page) => {
      expect(filtersFromSearchParams(new URLSearchParams({ page })).page).toBe(1);
    },
  );
});

describe('filtersToSearchParams', () => {
  it('leaves everything empty out, and the first page', () => {
    expect(filtersToSearchParams(EMPTY_FILTERS).toString()).toBe('');
  });

  it('writes the filters that are set, under their short names', () => {
    const params = filtersToSearchParams(
      filters({
        name: 'jazz',
        category: 'THEATRE',
        from: '2026-12-20',
        to: '2026-12-31',
        minPrice: '500',
        maxPrice: '2000',
        page: 3,
      }),
    );

    expect(Object.fromEntries(params)).toEqual({
      q: 'jazz',
      category: 'THEATRE',
      from: '2026-12-20',
      to: '2026-12-31',
      min: '500',
      max: '2000',
      page: '3',
    });
  });

  it('trims the name, and leaves a name of only spaces out', () => {
    expect(filtersToSearchParams(filters({ name: '  jazz  ' })).get('q')).toBe('jazz');
    expect(filtersToSearchParams(filters({ name: '   ' })).has('q')).toBe(false);
  });

  it('survives a trip out to the address and back', () => {
    const original = filters({ name: 'rock & roll', category: 'CONCERT', minPrice: '0', page: 2 });

    expect(filtersFromSearchParams(filtersToSearchParams(original))).toEqual(original);
  });
});

describe('searchQueryFrom', () => {
  it('asks for the first page and nothing else when nothing is filtered', () => {
    expect(searchQueryFrom(EMPTY_FILTERS)).toEqual({ page: 1 });
  });

  it('turns every filter into what GET /events/search takes', () => {
    expect(
      searchQueryFrom(
        filters({
          name: '  jazz ',
          category: 'THEATRE',
          from: '2026-12-20',
          to: '2026-12-31',
          minPrice: '500',
          maxPrice: '2000',
          page: 2,
        }),
      ),
    ).toEqual({
      name: 'jazz',
      category: 'THEATRE',
      // The start of the 20th and the end of the 31st, in the viewer's zone (India, UTC+5:30).
      from: '2026-12-19T18:30:00.000Z',
      to: '2026-12-31T18:29:59.999Z',
      // Rupees typed, paise sent.
      minPrice: 50_000,
      maxPrice: 200_000,
      page: 2,
    });
  });

  it('sends a minimum of 0, which is a real filter, and a maximum of 0 for free events only', () => {
    expect(searchQueryFrom(filters({ minPrice: '0', maxPrice: '0' }))).toEqual({
      page: 1,
      minPrice: 0,
      maxPrice: 0,
    });
  });

  it('leaves out a name of only spaces', () => {
    expect(searchQueryFrom(filters({ name: '   ' }))).toEqual({ page: 1 });
  });

  it('never sends a price in paise above what the database column holds (2,147,483,647)', () => {
    // 30,000,000 rupees is 3,000,000,000 paise: past a 32-bit integer, so the server's query
    // would fail with a 500. No event costs anywhere near it, so the limit changes no result.
    expect(searchQueryFrom(filters({ minPrice: '30000000', maxPrice: '999999999' }))).toEqual({
      page: 1,
      minPrice: 2_147_483_647,
      maxPrice: 2_147_483_647,
    });
  });

  it('sends the largest price that fits as it is', () => {
    // 21,474,836 rupees is 2,147,483,600 paise, under the limit.
    expect(searchQueryFrom(filters({ minPrice: '21474836' }))).toEqual({
      page: 1,
      minPrice: 2_147_483_600,
    });
  });
});

describe('validateEventFilters: the length of the search text', () => {
  it('counts characters, as the server does, not UTF-16 units: 100 emoji are allowed, 101 are not', () => {
    expect(validateEventFilters(filters({ name: '😀'.repeat(100) }))).toEqual({});
    expect(validateEventFilters(filters({ name: '😀'.repeat(101) }))).toEqual({
      name: 'Search must be at most 100 characters',
    });
  });
});

describe('validateEventFilters', () => {
  it('finds nothing wrong with no filters, or with sensible ones', () => {
    expect(validateEventFilters(EMPTY_FILTERS)).toEqual({});
    expect(
      validateEventFilters(
        filters({ from: '2026-12-20', to: '2026-12-20', minPrice: '0', maxPrice: '500' }),
      ),
    ).toEqual({});
  });

  it('refuses a maximum price below the minimum, on the maximum', () => {
    expect(validateEventFilters(filters({ minPrice: '500', maxPrice: '100' }))).toEqual({
      maxPrice: 'Maximum price must not be less than the minimum',
    });
  });

  it('refuses an end date before the start date, on the end date', () => {
    expect(validateEventFilters(filters({ from: '2026-12-20', to: '2026-12-19' }))).toEqual({
      to: 'End date must not be before the start date',
    });
  });

  it.each(['abc', '1.5', '-5', '1e3', '12 34', '₹500'])(
    'refuses %j as a price, because only whole rupees are taken',
    (value) => {
      expect(validateEventFilters(filters({ minPrice: value }))).toEqual({
        minPrice: 'Minimum price must be a whole number',
      });
      expect(validateEventFilters(filters({ maxPrice: value }))).toEqual({
        maxPrice: 'Maximum price must be a whole number',
      });
    },
  );

  it('refuses a date that is not a date, which only an edited address can produce', () => {
    expect(validateEventFilters(filters({ from: 'tomorrow' }))).toEqual({
      from: 'Enter a valid date',
    });
    expect(validateEventFilters(filters({ to: '2026-02-30' }))).toEqual({
      to: 'Enter a valid date',
    });
  });

  it('refuses a name longer than the server takes, 100 characters', () => {
    expect(validateEventFilters(filters({ name: 'a'.repeat(100) }))).toEqual({});
    expect(validateEventFilters(filters({ name: 'a'.repeat(101) }))).toEqual({
      name: 'Search must be at most 100 characters',
    });
  });

  it('reports every field that is wrong at once', () => {
    expect(
      validateEventFilters(
        filters({ minPrice: 'x', maxPrice: 'y', from: '2026-12-20', to: '2026-12-01' }),
      ),
    ).toEqual({
      minPrice: 'Minimum price must be a whole number',
      maxPrice: 'Maximum price must be a whole number',
      to: 'End date must not be before the start date',
    });
  });
});
