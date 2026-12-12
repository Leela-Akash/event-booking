import type { Booking } from '../../services/types';

interface BookingItemProps {
  booking: Booking;
  /** Called with the booking as the server returned it, once it is cancelled. */
  onCancelled: (booking: Booking) => void;
  /**
   * Called with the server's own words when it refused because the booking is no longer as the page
   * thought: already cancelled, the event started, or no such booking. The page looks again.
   */
  onRefused: (message: string) => void;
}

/**
 * One booking in the list: its ticket, and, while it can still be cancelled, a "Cancel booking"
 * button that asks to be sure and then cancels. Skeleton: renders nothing.
 */
export function BookingItem(props: BookingItemProps) {
  void props;
  return null;
}
