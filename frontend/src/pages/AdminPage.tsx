import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { AddSeatsDialog } from '../components/admin/AddSeatsDialog';
import { AdminEventRow } from '../components/admin/AdminEventRow';
import { EventFormDialog } from '../components/admin/EventFormDialog';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Pagination } from '../components/ui/Pagination';
import { usePageTitle } from '../lib/usePageTitle';
import { listAllEvents } from '../services/adminEventService';
import type { Page } from '../services/apiClient';
import { ApiError } from '../services/apiError';
import type { ApiEvent } from '../services/types';

type Outcome = { status: 'failed'; message: string } | { status: 'ready'; page: Page<ApiEvent> };

type Load = { status: 'loading' } | Outcome;

type Dialog =
  { kind: 'create' } | { kind: 'edit'; event: ApiEvent } | { kind: 'seats'; event: ApiEvent };

const PAGE_NUMBER = /^[1-9]\d{0,8}$/;

/** The address for a page of the table: the first page has no "page" at all. */
const pageSearch = (page: number): Record<string, string> =>
  page > 1 ? { page: String(page) } : {};

/** A control that is gone, or disabled, cannot hold the cursor. */
const canTakeFocus = (element: HTMLElement | null): element is HTMLElement =>
  element !== null &&
  element.isConnected &&
  !(element instanceof HTMLButtonElement && element.disabled);

/**
 * The administrator's event table: every event, past ones too, with create, edit, add seats and
 * delete. After a change the table is read again in place, with the rows kept on screen.
 */
export default function AdminPage() {
  usePageTitle('Admin');
  const [params, setParams] = useSearchParams();
  // Plain digits only: Number() also reads "1e21" and "0x10", which the server then refuses.
  const asked = params.get('page') ?? '';
  const page = PAGE_NUMBER.test(asked) ? Number(asked) : 1;

  const [attempt, setAttempt] = useState(0);
  // Asking again after a change or a refusal: the rows stay on screen while the new answer comes.
  const [refresh, setRefresh] = useState(0);
  // The answer is kept with the request it answers, so a new page or attempt is "loading".
  const requestKey = `${page}#${attempt}`;
  const [answer, setAnswer] = useState<{ key: string; outcome: Outcome } | null>(null);
  const load: Load = answer?.key === requestKey ? answer.outcome : { status: 'loading' };

  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusTitle = useRef(false);

  // True while a read of the table is on its way. An answer that left before a delete was made would
  // put the deleted event back, so a delete that lands during a read asks for a fresh one.
  const reading = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    reading.current = true;
    listAllEvents({ page }, { signal: controller.signal }).then(
      (result) => {
        if (!controller.signal.aborted) {
          reading.current = false;
          setAnswer({ key: requestKey, outcome: { status: 'ready', page: result } });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        reading.current = false;
        const message =
          error instanceof ApiError ? error.message : 'Something went wrong loading the events.';
        // A re-read that fails leaves the rows that are already there; only a first answer can fail the page.
        setAnswer((previous) =>
          previous?.key === requestKey && previous.outcome.status === 'ready'
            ? previous
            : { key: requestKey, outcome: { status: 'failed', message } },
        );
      },
    );
    return () => controller.abort();
  }, [page, requestKey, refresh]);

  const open = (next: Dialog) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialog(next);
  };
  const closeDialog = useCallback(() => setDialog(null), []);

  // When a dialog closes the cursor goes back to what opened it, or to the title if that is gone.
  useEffect(() => {
    if (dialog !== null) return;
    const element = opener.current;
    opener.current = null;
    (canTakeFocus(element) ? element : element ? heading.current : null)?.focus();
  }, [dialog]);

  useEffect(() => {
    if (!focusTitle.current) return;
    focusTitle.current = false;
    heading.current?.focus();
  }, [answer]);

  // A message written while a dialog is still open lands in a page that is hidden from a screen
  // reader (aria-hidden and inert), and a live region that changes while hidden is never spoken.
  // So it waits until the dialog has been removed and the page is reachable again.
  const afterDialog = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (dialog !== null || afterDialog.current === null) return;
    const show = afterDialog.current;
    afterDialog.current = null;
    show();
  }, [dialog]);

  const say = useCallback(
    (show: () => void) => {
      if (dialog === null) show();
      else afterDialog.current = show;
      setDialog(null);
      setRefresh((count) => count + 1);
    },
    [dialog],
  );

  const saved = (message: string) =>
    say(() => {
      setNotice(null);
      setAnnouncement(message);
    });

  const refused = useCallback(
    (message: string) => {
      // A refusal from a row (a delete) removes the question the cursor was in, which would drop it
      // to the page body. After a dialog the cursor goes back to what opened it instead.
      if (dialog === null) heading.current?.focus();
      say(() => setNotice(message));
    },
    [say, dialog],
  );

  const deleted = (event: ApiEvent) => {
    setNotice(null);
    setAnnouncement(`Event ${event.name} deleted`);
    focusTitle.current = true;
    setAnswer((previous) =>
      previous?.outcome.status === 'ready'
        ? {
            key: previous.key,
            outcome: {
              status: 'ready',
              page: {
                ...previous.outcome.page,
                data: previous.outcome.page.data.filter((each) => each.id !== event.id),
                pagination: {
                  ...previous.outcome.page.pagination,
                  total: Math.max(0, previous.outcome.page.pagination.total - 1),
                },
              },
            },
          }
        : previous,
    );
    // The last event of a later page is gone: that page is now empty, so go back to the one before
    // it, which has events, rather than telling the admin there are none.
    if (events.length === 1 && page > 1) setParams(pageSearch(page - 1));
    else if (reading.current) setRefresh((count) => count + 1);
  };

  const events = load.status === 'ready' ? load.page.data : [];

  return (
    <section className="mx-auto max-w-6xl px-5 py-10">
      <div className="admin-head">
        <div>
          <h1
            ref={heading}
            tabIndex={-1}
            className="font-display text-5xl font-semibold outline-none"
          >
            Admin
          </h1>
          <p className="mt-2 text-ink-2">Every event, past ones too.</p>
        </div>
        <Button onClick={() => open({ kind: 'create' })}>New event</Button>
      </div>

      {/* In the page from the start and empty, so what it later says is announced. */}
      <p role="status" aria-label="Admin updates" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {notice ? (
        <div className="mt-6 max-w-xl">
          <Alert>{notice}</Alert>
        </div>
      ) : null}

      {load.status === 'loading' ? (
        <div role="status" aria-label="Loading" className="mt-6">
          <p className="label">Loading events…</p>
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

      {load.status === 'ready' && events.length === 0 && load.page.pagination.total > 0 ? (
        // The address asks for a page past the last one: there are events, just none here.
        <div className="mt-8 max-w-xl">
          <h2 className="font-display text-3xl font-semibold">There are no events on this page</h2>
          <p className="mt-2 text-ink-2">The others are on earlier pages.</p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => setParams(pageSearch(1))}>
              Go to the first page
            </Button>
          </div>
        </div>
      ) : null}

      {load.status === 'ready' && events.length === 0 && load.page.pagination.total === 0 ? (
        <div className="mt-8 max-w-xl">
          <h2 className="font-display text-3xl font-semibold">No events yet</h2>
          <p className="mt-2 text-ink-2">Create the first one with New event.</p>
        </div>
      ) : null}

      {load.status === 'ready' && events.length > 0 ? (
        <>
          <div className="admin-table-wrap mt-8">
            <table className="admin-table">
              <caption className="sr-only">All events</caption>
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col">Starts</th>
                  <th scope="col">Price</th>
                  <th scope="col">Seats</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <AdminEventRow
                    key={event.id}
                    event={event}
                    onEdit={(target) => open({ kind: 'edit', event: target })}
                    onAddSeats={(target) => open({ kind: 'seats', event: target })}
                    onDeleted={deleted}
                    onRefused={refused}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={load.page.pagination.page}
            totalPages={load.page.pagination.totalPages}
            onPage={(next) => setParams(pageSearch(next))}
          />
        </>
      ) : null}

      {dialog?.kind === 'create' ? (
        <EventFormDialog
          onClose={closeDialog}
          onSaved={(event) => saved(`Event ${event.name} created`)}
          onRefused={refused}
        />
      ) : null}
      {dialog?.kind === 'edit' ? (
        <EventFormDialog
          key={dialog.event.id}
          event={dialog.event}
          onClose={closeDialog}
          onSaved={(event) => saved(`Event ${event.name} saved`)}
          onRefused={refused}
        />
      ) : null}
      {dialog?.kind === 'seats' ? (
        <AddSeatsDialog
          key={dialog.event.id}
          event={dialog.event}
          onClose={closeDialog}
          onSaved={(event) => saved(`Seats added to ${event.name}: ${event.totalSeats} in total`)}
          onRefused={refused}
        />
      ) : null}
    </section>
  );
}
