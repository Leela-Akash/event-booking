import type { EventCategory } from '../services/types';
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

export const EMPTY_FILTERS: EventFilters = {
  name: '',
  category: '',
  from: '',
  to: '',
  minPrice: '',
  maxPrice: '',
  page: 1,
};

/** Reads the filters out of the address (`?q=jazz&category=THEATRE&page=2`). Skeleton: no filters. */
export function filtersFromSearchParams(params: URLSearchParams): EventFilters {
  void params;
  return EMPTY_FILTERS;
}

/** Writes the filters into an address, leaving out whatever is empty or the first page. Skeleton: nothing. */
export function filtersToSearchParams(filters: EventFilters): URLSearchParams {
  void filters;
  return new URLSearchParams();
}

/** The mistakes a visitor can make in the form, caught before a request. Skeleton: finds nothing wrong. */
export function validateEventFilters(filters: EventFilters): FieldErrors<FilterField> {
  void filters;
  return {};
}

/** The query string for GET /events/search: only what is set, prices in paise, dates as instants. Skeleton: empty. */
export function searchQueryFrom(filters: EventFilters): Record<string, string | number> {
  void filters;
  return {};
}
