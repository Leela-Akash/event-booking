import { apiClient, type Page } from './apiClient';
import type { ApiEvent, EventCategory } from './types';

/** What an administrator can set on an event. Seats are not here: they change only by adding. */
export interface EventInput {
  code: string;
  name: string;
  venue: string;
  category: EventCategory;
  /** An ISO 8601 instant with an offset, such as "2026-12-20T14:00:00.000Z". */
  startsAt: string;
  ticketPriceInPaise: number;
}

export interface NewEventInput extends EventInput {
  totalSeats: number;
}

/** Every event, past ones too, soonest first, a page at a time. The first page needs no query. */
export function listAllEvents(
  query: { page?: number } = {},
  options: { signal?: AbortSignal } = {},
): Promise<Page<ApiEvent>> {
  return apiClient.getPage<ApiEvent>('/admin/events', {
    query: { page: query.page !== undefined && query.page > 1 ? query.page : undefined },
    signal: options.signal,
  });
}

/** Creates an event with every seat available. */
export function createEvent(
  input: NewEventInput,
  options: { signal?: AbortSignal } = {},
): Promise<ApiEvent> {
  return apiClient.post<ApiEvent>('/events', { body: input, signal: options.signal });
}

/**
 * Changes an event's details. The server requires all six fields on every update and checks the
 * start is in the future each time. The seat counts cannot be sent.
 */
export function updateEvent(
  id: string,
  input: EventInput,
  options: { signal?: AbortSignal } = {},
): Promise<ApiEvent> {
  return apiClient.put<ApiEvent>(`/events/${encodeURIComponent(id)}`, {
    body: input,
    signal: options.signal,
  });
}

/** Deletes an event that has no bookings. */
export function deleteEvent(id: string, options: { signal?: AbortSignal } = {}): Promise<void> {
  return apiClient.delete(`/events/${encodeURIComponent(id)}`, { signal: options.signal });
}

/** Adds seats to an event that has not started: both the total and the seats left grow. */
export function addSeats(
  id: string,
  seats: number,
  options: { signal?: AbortSignal } = {},
): Promise<ApiEvent> {
  return apiClient.post<ApiEvent>(`/events/${encodeURIComponent(id)}/add-seats`, {
    body: { seats },
    signal: options.signal,
  });
}
