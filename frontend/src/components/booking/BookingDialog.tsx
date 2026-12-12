import type { ApiEvent, Booking } from '../../services/types';

interface BookingDialogProps {
  /** The event being booked. The page passes its newest copy, so the limits follow the seats left. */
  event: ApiEvent;
  /** Called when the dialog should go away: Cancel, Escape, or Done after a booking. */
  onClose: () => void;
  /** Called once with the confirmed booking, so the page can refresh its seat counts. */
  onBooked?: (booking: Booking) => void;
  /** Called when the server refused because the event changed (sold out, started, fewer seats, gone). */
  onRefused?: () => void;
}

/**
 * The dialog for booking tickets: choose how many, see the total, confirm, then see the ticket.
 * Skeleton: renders nothing.
 */
export function BookingDialog(props: BookingDialogProps) {
  void props;
  return null;
}
