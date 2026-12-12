import type { ApiEvent } from '../../services/types';

interface EventCardProps {
  event: ApiEvent;
  /** Called with the event when the visitor presses "Book tickets". Booking itself is Group D. */
  onBook?: (event: ApiEvent) => void;
}

/** One event as a small poster. Skeleton: renders nothing. */
export function EventCard(props: EventCardProps) {
  void props;
  return null;
}
