import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { canCancelBooking } from '../../lib/bookingGroups';
import { subscribeToTicker } from '../../lib/ticker';
import { ApiError } from '../../services/apiError';
import { cancelBooking } from '../../services/bookingService';
import type { Booking } from '../../services/types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TicketCard } from './TicketCard';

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

const FALLBACK_MESSAGE = 'Something went wrong cancelling the booking. Please try again.';

/**
 * One booking in the list: its ticket, and, while it can still be cancelled, a "Cancel booking"
 * button that asks to be sure and then cancels. The offer is withdrawn the moment the event starts.
 */
export function BookingItem({ booking, onCancelled, onRefused }: BookingItemProps) {
  const canCancel = useSyncExternalStore(subscribeToTicker, () =>
    canCancelBooking(booking, Date.now()),
  );
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const opener = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  // Set when the question closes and the same booking is still there, so the cursor goes back.
  const returnFocus = useRef(false);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (asking) {
      // The safe answer first: a stray Enter keeps the booking.
      keep.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      opener.current?.focus();
    }
  }, [asking]);

  function closeQuestion(giveCursorBack: boolean) {
    returnFocus.current = giveCursorBack;
    setAsking(false);
  }

  async function confirm() {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    // Both answers are about to be disabled, which would drop the cursor to the page: keep it here.
    panel.current?.focus();
    try {
      const cancelled = await cancelBooking(booking.id, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setBusy(false);
      closeQuestion(false);
      onCancelled(cancelled);
    } catch (failure) {
      if (controller.signal.aborted) return;
      setBusy(false);
      if (failure instanceof ApiError && (failure.status === 409 || failure.status === 404)) {
        // The page says it, in the server's words, and looks at the list again.
        closeQuestion(false);
        onRefused(failure.message);
        return;
      }
      setError(failure instanceof ApiError ? failure.message : FALLBACK_MESSAGE);
      closeQuestion(true);
    }
  }

  const tickets = booking.tickets === 1 ? '1 ticket' : `${booking.tickets} tickets`;
  const questionId = `cancel-question-${booking.id}`;

  return (
    <>
      <TicketCard booking={booking} />
      {error ? (
        <div className="booking-actions">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      {canCancel ? (
        <div className="booking-actions">
          {asking ? (
            <div
              ref={panel}
              role="group"
              aria-labelledby={questionId}
              tabIndex={-1}
              className="booking-confirm"
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !busy) {
                  event.stopPropagation();
                  closeQuestion(true);
                }
              }}
            >
              <p id={questionId} className="booking-confirm__question">
                Cancel {tickets} for {booking.event.name}?
              </p>
              <p className="booking-confirm__note">
                The seats go back on sale. This cannot be undone.
              </p>
              <div className="booking-confirm__buttons">
                <Button variant="danger" loading={busy} onClick={() => void confirm()}>
                  Yes, cancel booking
                </Button>
                <Button
                  ref={keep}
                  variant="secondary"
                  disabled={busy}
                  onClick={() => closeQuestion(true)}
                >
                  Keep booking
                </Button>
              </div>
            </div>
          ) : (
            <Button
              ref={opener}
              variant="secondary"
              aria-label={`Cancel booking ${booking.bookingReference}`}
              onClick={() => setAsking(true)}
            >
              Cancel booking
            </Button>
          )}
        </div>
      ) : null}
    </>
  );
}
