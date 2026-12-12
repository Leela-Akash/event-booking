import type { Booking } from '../../services/types';

interface TicketCardProps {
  booking: Booking;
}

/**
 * The digital ticket for one booking: the event, when and where, how many, what was paid, the
 * booking reference, and a QR code that holds the reference and nothing else. A cancelled booking
 * is shown as void. Skeleton: renders nothing.
 */
export function TicketCard(props: TicketCardProps) {
  void props;
  return null;
}
