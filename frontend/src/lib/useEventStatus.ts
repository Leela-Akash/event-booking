import { useSyncExternalStore } from 'react';
import type { ApiEvent } from '../services/types';
import { eventStatus, type EventStatus } from './eventStatus';
import { subscribeToTicker } from './ticker';

/** An event's status, kept current as time passes: it turns "started" at the start, with no reload. */
export function useEventStatus(
  event: Pick<ApiEvent, 'startsAt' | 'seatsAvailable' | 'totalSeats'>,
): EventStatus {
  return useSyncExternalStore(subscribeToTicker, () => eventStatus(event, Date.now()));
}
