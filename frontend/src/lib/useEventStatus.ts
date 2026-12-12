import type { ApiEvent } from '../services/types';
import type { EventStatus } from './eventStatus';

/** An event's status, kept current as time passes (it turns "started" at the start). Skeleton: always available. */
export function useEventStatus(
  event: Pick<ApiEvent, 'startsAt' | 'seatsAvailable' | 'totalSeats'>,
): EventStatus {
  void event;
  return 'available';
}
