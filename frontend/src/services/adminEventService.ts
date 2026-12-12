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

const PLACEHOLDER: ApiEvent = {
  id: '',
  code: '',
  name: '',
  venue: '',
  category: 'OTHER',
  startsAt: '',
  ticketPriceInPaise: 0,
  totalSeats: 0,
  seatsAvailable: 0,
  createdAt: '',
  updatedAt: '',
};

/** Every event, past ones too, soonest first, a page at a time. Skeleton: an empty page. */
export function listAllEvents(
  query: { page?: number } = {},
  options: { signal?: AbortSignal } = {},
): Promise<Page<ApiEvent>> {
  void query;
  void options;
  return Promise.resolve({
    data: [],
    pagination: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
  });
}

/** Creates an event with every seat available. Skeleton: a placeholder, not a rejection. */
export function createEvent(
  input: NewEventInput,
  options: { signal?: AbortSignal } = {},
): Promise<ApiEvent> {
  void input;
  void options;
  void apiClient;
  return Promise.resolve(PLACEHOLDER);
}

/** Changes an event's details. The seat counts cannot be sent. */
export function updateEvent(
  id: string,
  input: EventInput,
  options: { signal?: AbortSignal } = {},
): Promise<ApiEvent> {
  void id;
  void input;
  void options;
  return Promise.resolve(PLACEHOLDER);
}

/** Deletes an event that has no bookings. Skeleton: resolves without asking the server. */
export function deleteEvent(id: string, options: { signal?: AbortSignal } = {}): Promise<void> {
  void id;
  void options;
  return Promise.resolve();
}

/** Adds seats to an event that has not started: both the total and the seats left grow. */
export function addSeats(
  id: string,
  seats: number,
  options: { signal?: AbortSignal } = {},
): Promise<ApiEvent> {
  void id;
  void seats;
  void options;
  return Promise.resolve(PLACEHOLDER);
}
