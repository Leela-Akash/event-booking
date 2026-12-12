import type { EventFilters } from '../lib/eventFilters';
import type { Page } from './apiClient';
import type { ApiEvent } from './types';

/** Upcoming events that match the filters, one page of them. Skeleton: not built yet. */
export function searchEvents(
  filters: EventFilters,
  options: { signal?: AbortSignal } = {},
): Promise<Page<ApiEvent>> {
  void filters;
  void options;
  return Promise.reject(new Error('searchEvents is not implemented yet'));
}
