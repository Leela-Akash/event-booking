import type { ApiEvent } from '../services/types';

/** What a visitor can do with an event right now. */
export type EventStatus = 'available' | 'low' | 'soldout' | 'started';

type StatusInput = Pick<ApiEvent, 'startsAt' | 'seatsAvailable' | 'totalSeats'>;

/**
 * Started (booking is closed from the moment it begins), sold out, low on seats (10 seats or
 * fewer, or 10 percent of the capacity or fewer, whichever is more), or available.
 * Skeleton: everything is available.
 */
export function eventStatus(event: StatusInput, nowMs: number): EventStatus {
  void event;
  void nowMs;
  return 'available';
}
