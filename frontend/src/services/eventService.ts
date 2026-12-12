import { searchQueryFrom, type EventFilters } from '../lib/eventFilters';
import { apiClient, type Page } from './apiClient';
import type { ApiEvent } from './types';

/** Upcoming events that match the filters, one page of them. */
export function searchEvents(
  filters: EventFilters,
  options: { signal?: AbortSignal } = {},
): Promise<Page<ApiEvent>> {
  return apiClient.getPage<ApiEvent>('/events/search', {
    query: searchQueryFrom(filters),
    signal: options.signal,
  });
}
