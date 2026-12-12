import { EVENT_CATEGORIES, type EventCategory } from '../services/types';
import type { FieldErrors } from './validation';

/** What the discovery form holds. Dates are "YYYY-MM-DD" and prices are whole rupees, as typed. */
export interface EventFilters {
  name: string;
  category: EventCategory | '';
  from: string;
  to: string;
  minPrice: string;
  maxPrice: string;
  page: number;
}

export type FilterField = 'name' | 'category' | 'from' | 'to' | 'minPrice' | 'maxPrice';

/** The order the fields are on the page, which is the order the cursor goes to a mistake. */
export const FILTER_FIELDS: readonly FilterField[] = [
  'name',
  'category',
  'from',
  'to',
  'minPrice',
  'maxPrice',
];

export const EMPTY_FILTERS: EventFilters = {
  name: '',
  category: '',
  from: '',
  to: '',
  minPrice: '',
  maxPrice: '',
  page: 1,
};

const MAX_NAME_LENGTH = 100;
const WHOLE_NUMBER = /^\d{1,9}$/;
/** The largest number the database's 32-bit price column holds; a larger filter value makes the query fail. */
const MAX_PAISE = 2_147_483_647;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The year, month and day of a "YYYY-MM-DD" text, or null when it is not a real calendar day. */
function parseDay(text: string): [number, number, number] | null {
  const match = ISO_DAY.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  const real =
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day;
  return real ? [year, month, day] : null;
}

function isCategory(value: string): value is EventCategory {
  return (EVENT_CATEGORIES as readonly string[]).includes(value);
}

/** Reads the filters out of the address (`?q=jazz&category=THEATRE&page=2`). */
export function filtersFromSearchParams(params: URLSearchParams): EventFilters {
  const category = params.get('category') ?? '';
  const page = params.get('page') ?? '';
  return {
    name: params.get('q') ?? '',
    category: isCategory(category) ? category : '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    minPrice: params.get('min') ?? '',
    maxPrice: params.get('max') ?? '',
    page: /^[1-9]\d{0,8}$/.test(page) ? Number(page) : 1,
  };
}

/** Writes the filters into an address, leaving out whatever is empty or the first page. */
export function filtersToSearchParams(filters: EventFilters): URLSearchParams {
  const params = new URLSearchParams();
  const entries: [string, string][] = [
    ['q', filters.name.trim()],
    ['category', filters.category],
    ['from', filters.from],
    ['to', filters.to],
    ['min', filters.minPrice.trim()],
    ['max', filters.maxPrice.trim()],
    ['page', filters.page > 1 ? String(filters.page) : ''],
  ];
  for (const [key, value] of entries) if (value !== '') params.set(key, value);
  return params;
}

/** The mistakes a visitor can make in the form, caught before a request. */
export function validateEventFilters(filters: EventFilters): FieldErrors<FilterField> {
  const errors: FieldErrors<FilterField> = {};

  // Characters, not UTF-16 units, as the server counts them: an emoji is one.
  if (Array.from(filters.name.trim()).length > MAX_NAME_LENGTH) {
    errors.name = `Search must be at most ${MAX_NAME_LENGTH} characters`;
  }

  const from = filters.from === '' ? null : parseDay(filters.from);
  const to = filters.to === '' ? null : parseDay(filters.to);
  if (filters.from !== '' && !from) errors.from = 'Enter a valid date';
  if (filters.to !== '' && !to) errors.to = 'Enter a valid date';
  if (from && to && filters.to < filters.from) {
    errors.to = 'End date must not be before the start date';
  }

  const min = filters.minPrice.trim();
  const max = filters.maxPrice.trim();
  if (min !== '' && !WHOLE_NUMBER.test(min))
    errors.minPrice = 'Minimum price must be a whole number';
  if (max !== '' && !WHOLE_NUMBER.test(max))
    errors.maxPrice = 'Maximum price must be a whole number';
  if (
    min !== '' &&
    max !== '' &&
    WHOLE_NUMBER.test(min) &&
    WHOLE_NUMBER.test(max) &&
    Number(max) < Number(min)
  ) {
    errors.maxPrice = 'Maximum price must not be less than the minimum';
  }

  return errors;
}

/**
 * The query string for GET /events/search: only what is set, prices in paise, and each date as
 * an instant: the start of the first day to the end of the last, in the viewer's zone. A value
 * that is not usable is left out, so the form's own checks are the only place it is refused.
 */
export function searchQueryFrom(filters: EventFilters): Record<string, string | number> {
  const query: Record<string, string | number> = {};

  const name = filters.name.trim();
  if (name !== '') query.name = name;
  if (filters.category !== '') query.category = filters.category;

  const from = parseDay(filters.from);
  if (from) query.from = new Date(from[0], from[1] - 1, from[2], 0, 0, 0, 0).toISOString();
  const to = parseDay(filters.to);
  if (to) query.to = new Date(to[0], to[1] - 1, to[2], 23, 59, 59, 999).toISOString();

  const min = filters.minPrice.trim();
  const max = filters.maxPrice.trim();
  if (WHOLE_NUMBER.test(min)) query.minPrice = Math.min(Number(min) * 100, MAX_PAISE);
  if (WHOLE_NUMBER.test(max)) query.maxPrice = Math.min(Number(max) * 100, MAX_PAISE);

  query.page = filters.page;
  return query;
}
