import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BookingItem } from '../components/booking/BookingItem';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { groupBookings } from '../lib/bookingGroups';
import { useNow } from '../lib/useNow';
import { usePageTitle } from '../lib/usePageTitle';
import { ApiError } from '../services/apiError';
import { listMyBookings } from '../services/bookingService';
import type { Booking } from '../services/types';

type Outcome = { status: 'failed'; message: string } | { status: 'ready'; bookings: Booking[] };

type Load = { status: 'loading' } | Outcome;

/**
 * The signed-in user's bookings as tickets, upcoming first, each cancellable while its event is
 * ahead. A cancelled ticket moves to "Past and cancelled" from the cancel's own reply; when the
 * server refuses, the page says so in its words and reads the list again.
 */
export default function BookingsPage() {
  usePageTitle('My bookings');
  const now = useNow();
  const [attempt, setAttempt] = useState(0);
  // Asking again after a refusal: the tickets stay on screen while the new answer comes.
  const [refresh, setRefresh] = useState(0);
  // The answer is kept with the request it answers, so a new attempt is "loading" with no extra state.
  const requestKey = String(attempt);
  const [answer, setAnswer] = useState<{ key: string; outcome: Outcome } | null>(null);
  const load: Load = answer?.key === requestKey ? answer.outcome : { status: 'loading' };

  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const focusAfterMove = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // True while a read of the list is on its way. An answer that left before a cancel was made would
  // put the cancelled ticket back, so a cancel that lands during a read asks for a fresh one.
  const reading = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    reading.current = true;
    listMyBookings({ signal: controller.signal }).then(
      (bookings) => {
        if (!controller.signal.aborted) {
          reading.current = false;
          setAnswer({ key: requestKey, outcome: { status: 'ready', bookings } });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        reading.current = false;
        const message =
          error instanceof ApiError ? error.message : 'Something went wrong loading your bookings.';
        // A refresh that fails leaves the list that is already there; only a first answer can fail the page.
        setAnswer((previous) =>
          previous?.key === requestKey && previous.outcome.status === 'ready'
            ? previous
            : { key: requestKey, outcome: { status: 'failed', message } },
        );
      },
    );
    return () => controller.abort();
  }, [requestKey, refresh]);

  // The cancelled ticket has moved to another list, so the button the cursor was on is gone.
  useEffect(() => {
    const id = focusAfterMove.current;
    if (id === null) return;
    focusAfterMove.current = null;
    document.getElementById(`booking-${id}`)?.focus();
  }, [answer]);

  const cancelled = useCallback((booking: Booking) => {
    setNotice(null);
    setAnnouncement(`Booking ${booking.bookingReference} cancelled`);
    focusAfterMove.current = booking.id;
    setAnswer((previous) =>
      previous?.outcome.status === 'ready'
        ? {
            key: previous.key,
            outcome: {
              status: 'ready',
              bookings: previous.outcome.bookings.map((each) =>
                each.id === booking.id ? booking : each,
              ),
            },
          }
        : previous,
    );
    if (reading.current) setRefresh((count) => count + 1);
  }, []);

  const refused = useCallback((message: string) => {
    setNotice(message);
    setRefresh((count) => count + 1);
    // The question the cursor was in is being removed; without this it falls to the page body.
    heading.current?.focus();
  }, []);

  const bookings = load.status === 'ready' ? load.bookings : [];
  const { upcoming, past } = groupBookings(bookings, now);

  const list = (heading: string, id: string, group: Booking[]) => (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="font-display text-3xl font-semibold">
        {heading}
      </h2>
      {group.length === 0 ? (
        <p className="mt-3 text-ink-2">No upcoming bookings.</p>
      ) : (
        <ul className="bookings mt-5">
          {group.map((booking) => (
            <li
              key={booking.id}
              id={`booking-${booking.id}`}
              aria-label={`Booking ${booking.bookingReference}`}
              tabIndex={-1}
              className="bookings__item"
            >
              <BookingItem booking={booking} onCancelled={cancelled} onRefused={refused} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <section className="mx-auto max-w-6xl px-5 py-10">
      <h1 ref={heading} tabIndex={-1} className="font-display text-5xl font-semibold outline-none">
        My bookings
      </h1>
      <p className="mt-2 text-ink-2">Your tickets. Cancel one any time before its event starts.</p>

      {/* In the page from the start and empty, so what it later says is announced. */}
      <p role="status" aria-label="Booking updates" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {notice ? (
        <div className="mt-6 max-w-xl">
          <Alert>{notice}</Alert>
        </div>
      ) : null}

      {load.status === 'loading' ? (
        <div role="status" aria-label="Loading" className="mt-6">
          <p className="label">Loading your bookings…</p>
        </div>
      ) : null}

      {load.status === 'failed' ? (
        <div className="mt-6 grid max-w-xl gap-4">
          <Alert>{load.message}</Alert>
          <div>
            <Button variant="secondary" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </Button>
          </div>
        </div>
      ) : null}

      {load.status === 'ready' && bookings.length === 0 ? (
        <div className="mt-8 max-w-xl">
          <h2 className="font-display text-3xl font-semibold">No bookings yet</h2>
          <p className="mt-2 text-ink-2">When you book an event, its ticket will be kept here.</p>
          <Link to="/events" className="btn mt-4" data-variant="primary">
            Browse events
          </Link>
        </div>
      ) : null}

      {load.status === 'ready' && bookings.length > 0 ? (
        <>
          {list('Upcoming', 'bookings-upcoming', upcoming)}
          {past.length > 0 ? list('Past and cancelled', 'bookings-past', past) : null}
        </>
      ) : null}
    </section>
  );
}
