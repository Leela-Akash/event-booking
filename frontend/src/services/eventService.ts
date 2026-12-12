import type { EventFilters } from '../lib/eventFilters';
import type { Page } from './apiClient';
import type { ApiEvent } from './types';

/**
 * Upcoming events that match the filters, one page of them.
 * Skeleton: answers with an empty page and asks nothing, so a test fails on what it expects.
 */
export function searchEvents(
  filters: EventFilters,
  options: { signal?: AbortSignal } = {},
): Promise<Page<ApiEvent>> {
  void filters;
  void options;
  return Promise.resolve({
    data: [],
    pagination: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
  });
}
