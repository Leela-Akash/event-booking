import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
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

/** Upcoming events: search and filter them, a page at a time. The filters live in the address. */
export default function EventsPage() {
  usePageTitle('Events');
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const filters = useMemo(() => filtersFromSearchParams(new URLSearchParams(search)), [search]);
  const [attempt, setAttempt] = useState(0);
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
        setAnswer({ key: requestKey, outcome: { status: 'failed', message } });
      },
    );
    return () => controller.abort();
  }, [filters, requestKey]);

  const apply = (next: EventFilters) => setParams(filtersToSearchParams(next));
  const clear = () => setParams(new URLSearchParams());
  const events = load.status === 'ready' ? load.page.data : [];
  const total = load.status === 'ready' ? load.page.pagination.total : 0;

  return (
    <section className="mx-auto max-w-6xl px-5 py-10">
      <h1 className="font-display text-5xl font-semibold">Events</h1>
      <p className="mt-2 text-ink-2">Pick a night out. Every event here is still ahead of us.</p>

      <div className="mt-8">
        <EventFilterBar applied={filters} onApply={apply} onReset={clear} />
      </div>

      {/* Always in the page, so a change of the count is announced to a screen reader. */}
      <p className="label mt-8" aria-live="polite">
        {load.status === 'ready' && total > 0
          ? `${total} ${total === 1 ? 'event' : 'events'} found`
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

      {load.status === 'ready' && events.length === 0 ? (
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
              <EventCard key={event.id} event={event} />
            ))}
          </div>
          <Pagination
            page={load.page.pagination.page}
            totalPages={load.page.pagination.totalPages}
            onPage={(page) => setParams(filtersToSearchParams({ ...filters, page }))}
          />
        </>
      ) : null}
    </section>
  );
}
