import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { BookingDialog } from '../components/booking/BookingDialog';
import { EventCard } from '../components/events/EventCard';
import { EventFilterBar } from '../components/events/EventFilterBar';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Pagination } from '../components/ui/Pagination';
import {
  filtersFromSearchParams,
  filtersToSearchParams,
  type EventFilters,
} from '../lib/eventFilters';
import { usePageTitle } from '../lib/usePageTitle';
import type { Page } from '../services/apiClient';
import { ApiError } from '../services/apiError';
import { searchEvents } from '../services/eventService';
import type { ApiEvent } from '../services/types';

type Outcome = { status: 'failed'; message: string } | { status: 'ready'; page: Page<ApiEvent> };

type Load = { status: 'loading' } | Outcome;

const hasFilters = (filters: EventFilters) =>
  filters.name.trim() !== '' ||
  filters.category !== '' ||
  filters.from !== '' ||
  filters.to !== '' ||
  filters.minPrice.trim() !== '' ||
  filters.maxPrice.trim() !== '';

/** A control that is gone, or disabled (a card that has just sold out), cannot hold the cursor. */
const canTakeFocus = (element: HTMLElement | null): element is HTMLElement =>
  element !== null &&
  element.isConnected &&
  !(element instanceof HTMLButtonElement && element.disabled);

/** Upcoming events: search and filter them, a page at a time. The filters live in the address. */
export default function EventsPage() {
  usePageTitle('Events');
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const filters = useMemo(() => filtersFromSearchParams(new URLSearchParams(search)), [search]);
  const [attempt, setAttempt] = useState(0);
  // Asking again after a booking: the cards stay on screen while the new answer comes.
  const [refresh, setRefresh] = useState(0);
  const refreshList = useCallback(() => setRefresh((count) => count + 1), []);
  // The answer is kept with the request it answers. Until the answer to the current request has
  // arrived the page is loading, which needs no state to be set the moment a search begins.
  const requestKey = `${search}#${attempt}`;
  const [answer, setAnswer] = useState<{ key: string; outcome: Outcome } | null>(null);
  const load: Load = answer?.key === requestKey ? answer.outcome : { status: 'loading' };

  useEffect(() => {
    const controller = new AbortController();
    searchEvents(filters, { signal: controller.signal }).then(
      (page) => {
        if (!controller.signal.aborted) {
          setAnswer({ key: requestKey, outcome: { status: 'ready', page } });
        }
      },
      (error: unknown) => {
        // A search that was replaced by a newer one was cancelled on purpose: say nothing.
        if (controller.signal.aborted) return;
        const message =
          error instanceof ApiError ? error.message : 'Something went wrong loading the events.';
        // A refresh that fails leaves the list that is already there; only a first answer can fail the page.
        setAnswer((previous) =>
          previous?.key === requestKey && previous.outcome.status === 'ready'
            ? previous
            : { key: requestKey, outcome: { status: 'failed', message } },
        );
      },
    );
    return () => controller.abort();
  }, [filters, requestKey, refresh]);

  // The booking dialog: which event it is for, and where the cursor goes back to when it closes.
  const [booking, setBooking] = useState<ApiEvent | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const openBooking = (event: ApiEvent) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setBooking(event);
  };
  const closeBooking = useCallback(() => setBooking(null), []);
  useEffect(() => {
    if (booking !== null) return;
    const element = opener.current;
    opener.current = null;
    // The card it came from may be gone (the event started) or its button disabled (it sold out); the
    // page title is the next best place.
    (canTakeFocus(element) ? element : element ? heading.current : null)?.focus();
  }, [booking]);

  const apply = (next: EventFilters) => setParams(filtersToSearchParams(next));
  const clear = () => setParams(new URLSearchParams());
  const events = load.status === 'ready' ? load.page.data : [];
  const total = load.status === 'ready' ? load.page.pagination.total : 0;

  return (
    <section className="mx-auto max-w-6xl px-5 py-10">
      <h1 ref={heading} tabIndex={-1} className="font-display text-5xl font-semibold outline-none">
        Events
      </h1>
      <p className="mt-2 text-ink-2">Pick a night out. Every event here is still ahead of us.</p>

      <div className="mt-8">
        <EventFilterBar applied={filters} onApply={apply} onReset={clear} />
      </div>

      {/* Always in the page, so a change of the count is announced to a screen reader. */}
      <p className="label mt-8" aria-live="polite">
        {load.status === 'ready'
          ? total > 0
            ? `${total} ${total === 1 ? 'event' : 'events'} found`
            : 'No events found'
          : ''}
      </p>

      {load.status === 'loading' ? (
        <div role="status" className="mt-4">
          <p className="label">Loading events…</p>
          <div className="results" aria-hidden="true">
            {[0, 1, 2].map((slot) => (
              <div key={slot} className="poster poster--loading" />
            ))}
          </div>
        </div>
      ) : null}

      {load.status === 'failed' ? (
        <div className="mt-4 grid max-w-xl gap-4">
          <Alert>{load.message}</Alert>
          <div>
            <Button variant="secondary" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </Button>
          </div>
        </div>
      ) : null}

      {load.status === 'ready' && events.length === 0 && total > 0 ? (
        // The address asks for a page past the last one (an old bookmark, or events that have since
        // started): there are events, just none here, so the way back to them is offered.
        <div className="mt-4 max-w-xl">
          <h2 className="font-display text-3xl font-semibold">There are no events on this page</h2>
          <p className="mt-2 text-ink-2">
            There {total === 1 ? 'is 1 event' : `are ${total} events`} in all, on earlier pages.
          </p>
          <div className="mt-4">
            <Button
              variant="secondary"
              onClick={() => setParams(filtersToSearchParams({ ...filters, page: 1 }))}
            >
              Go to the first page
            </Button>
          </div>
        </div>
      ) : null}

      {load.status === 'ready' && events.length === 0 && total === 0 ? (
        <div className="mt-4 max-w-xl">
          <h2 className="font-display text-3xl font-semibold">
            {hasFilters(filters) ? 'No events match your search' : 'No upcoming events yet'}
          </h2>
          <p className="mt-2 text-ink-2">
            {hasFilters(filters)
              ? 'Try a different name, or widen the dates and prices.'
              : 'Check back soon: new events are added all the time.'}
          </p>
          {hasFilters(filters) ? (
            <div className="mt-4">
              <Button variant="secondary" onClick={clear}>
                Clear filters
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {load.status === 'ready' && events.length > 0 ? (
        <>
          <div className="results mt-4">
            {events.map((event) => (
              <EventCard key={event.id} event={event} onBook={openBooking} />
            ))}
          </div>
          <Pagination
            page={load.page.pagination.page}
            totalPages={load.page.pagination.totalPages}
            onPage={(page) => setParams(filtersToSearchParams({ ...filters, page }))}
          />
        </>
      ) : null}
      {booking ? (
        <BookingDialog
          // The newest copy of the event, so the limits follow the seats left; the copy it was opened
          // with if the event has since left the list (it started).
          event={
            (load.status === 'ready'
              ? load.page.data.find((e) => e.id === booking.id)
              : undefined) ?? booking
          }
          onClose={closeBooking}
          onBooked={refreshList}
          onRefused={refreshList}
        />
      ) : null}
    </section>
  );
}
