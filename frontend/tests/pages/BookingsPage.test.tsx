import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { vi } from 'vitest';
import BookingsPage from '../../src/pages/BookingsPage';
import type { Booking } from '../../src/services/types';
import { DAY_MS, NOW } from '../msw/factories';
import {
  acceptCancels,
  bookingAt,
  cancelled,
  listOf,
  listsOf,
  ref,
  refuseCancels,
} from '../msw/bookingsHandlers';
import { CANCEL_ERRORS } from '../msw/cancelCopy';
import { apiUrl, failure } from '../msw/handlers';
import { server, trackRequests, type RecordedRequest } from '../msw/server';
import { gate } from '../utils/gate';
import { renderRoutes } from '../utils/renderApp';
import { seedSession } from '../utils/session';

// The real QR is a picture; the tickets only need to be found.
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} />,
}));

function renderBookings() {
  seedSession({ token: 'mine-token' });
  return renderRoutes(
    <Routes>
      <Route path="/bookings" element={<BookingsPage />} />
      <Route path="/events" element={<h1>Events page</h1>} />
    </Routes>,
    { route: '/bookings' },
  );
}

const upcomingSection = () => screen.getByRole('region', { name: 'Upcoming' });
const pastSection = () => screen.getByRole('region', { name: 'Past and cancelled' });
const ticketNames = (section: HTMLElement) =>
  within(section)
    .getAllByRole('article')
    .map((article) => article.getAttribute('aria-label'));
const cancelButton = (n: number) =>
  screen.getByRole('button', { name: `Cancel booking ${ref(n)}` });
const yes = () => screen.getByRole('button', { name: 'Yes, cancel booking' });
const updates = () => screen.getByRole('status', { name: 'Booking updates' });
const listCalls = (requests: RecordedRequest[]) =>
  requests.filter((request) => request.url.pathname === '/api/bookings/me');

async function settled() {
  await screen.findAllByRole('article');
}

/** Two bookings to come, ref 1 sooner than ref 2. */
const twoAhead = () => [
  bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1), tickets: 2 }),
  bookingAt('Rock Night', 9 * DAY_MS, { bookingReference: ref(2), tickets: 1 }),
];

/** The same booking as the server sees it a moment later, when its event has started. */
const started = (booking: Booking): Booking => ({
  ...booking,
  event: { ...booking.event, startsAt: new Date(NOW.getTime() - DAY_MS).toISOString() },
});

describe('BookingsPage: what is on the page', () => {
  it('has a heading and a tab title, and asks for the bookings once, with the token', async () => {
    server.use(listOf(...twoAhead()));
    const { requests } = trackRequests();
    renderBookings();
    await settled();

    expect(screen.getByRole('heading', { level: 1, name: 'My bookings' })).toBeInTheDocument();
    expect(document.title).toBe('My bookings · Event Booking');
    const calls = listCalls(requests);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers.get('Authorization')).toBe('Bearer mine-token');
  });

  it('says it is loading, then shows a ticket for each booking', async () => {
    const hold = gate();
    server.use(
      http.get(apiUrl('/bookings/me'), async () => {
        await hold.opened;
        return HttpResponse.json({ data: twoAhead() });
      }),
    );
    renderBookings();

    expect(screen.getByRole('status', { name: 'Loading' })).toHaveTextContent(
      /loading your bookings/i,
    );
    expect(screen.queryByRole('article')).not.toBeInTheDocument();

    hold.open();
    expect(await screen.findAllByRole('article')).toHaveLength(2);
    expect(screen.queryByText(/loading your bookings/i)).not.toBeInTheDocument();
  });

  it('shows the server\'s message when the list cannot be loaded, and "Try again" asks again', async () => {
    server.use(
      http.get(apiUrl('/bookings/me'), () =>
        failure(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.'),
      ),
    );
    const { user } = renderBookings();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again later.',
    );

    server.use(listOf(...twoAhead()));
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says there is nothing yet, and offers the events, when there are no bookings', async () => {
    server.use(listOf());
    renderBookings();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'No bookings yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse events' })).toHaveAttribute('href', '/events');
    expect(screen.queryByRole('region', { name: 'Upcoming' })).not.toBeInTheDocument();
  });

  it('gives every ticket the copy button', async () => {
    server.use(listOf(...twoAhead()));
    renderBookings();
    await settled();

    expect(screen.getAllByRole('button', { name: 'Copy booking reference' })).toHaveLength(2);
  });
});

describe('BookingsPage: upcoming, and past and cancelled', () => {
  it('lists upcoming bookings soonest first, and past and cancelled ones latest first', async () => {
    server.use(
      listOf(
        bookingAt('Later', 10 * DAY_MS, { bookingReference: ref(1) }),
        bookingAt('Yesterday', -DAY_MS, { bookingReference: ref(2) }),
        bookingAt('Soon', 2 * DAY_MS, { bookingReference: ref(3) }),
        cancelled(bookingAt('Cancelled ahead', 40 * DAY_MS, { bookingReference: ref(4) })),
        bookingAt('Long ago', -5 * DAY_MS, { bookingReference: ref(5) }),
      ),
    );
    renderBookings();
    await settled();

    expect(ticketNames(upcomingSection())).toEqual([
      `Ticket ${ref(3)}, confirmed`,
      `Ticket ${ref(1)}, confirmed`,
    ]);
    expect(ticketNames(pastSection())).toEqual([
      `Ticket ${ref(4)}, cancelled`,
      `Ticket ${ref(2)}, confirmed`,
      `Ticket ${ref(5)}, confirmed`,
    ]);
    expect(
      within(upcomingSection()).getByRole('heading', { level: 2, name: 'Upcoming' }),
    ).toBeInTheDocument();
  });

  it('offers to cancel only the bookings that can be cancelled', async () => {
    server.use(
      listOf(
        bookingAt('Ahead', 2 * DAY_MS, { bookingReference: ref(1) }),
        bookingAt('Started', -DAY_MS, { bookingReference: ref(2) }),
        cancelled(bookingAt('Cancelled', 2 * DAY_MS, { bookingReference: ref(3) })),
      ),
    );
    renderBookings();
    await settled();

    expect(screen.getAllByRole('button', { name: /^Cancel booking EB-/ })).toHaveLength(1);
    expect(cancelButton(1)).toBeInTheDocument();
  });

  it('with only past bookings, still shows an "Upcoming" section that says there is nothing', async () => {
    server.use(listOf(bookingAt('Done', -DAY_MS, { bookingReference: ref(1) })));
    renderBookings();
    await settled();

    expect(within(upcomingSection()).getByText('No upcoming bookings.')).toBeInTheDocument();
    expect(within(upcomingSection()).queryByRole('article')).not.toBeInTheDocument();
    expect(ticketNames(pastSection())).toHaveLength(1);
  });

  it('with only upcoming bookings, shows no "Past and cancelled" section', async () => {
    server.use(listOf(...twoAhead()));
    renderBookings();
    await settled();

    expect(screen.queryByRole('region', { name: 'Past and cancelled' })).not.toBeInTheDocument();
  });

  it('puts each booking in a list item named for its reference', async () => {
    server.use(listOf(...twoAhead()));
    renderBookings();
    await settled();

    expect(within(upcomingSection()).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('listitem', { name: `Booking ${ref(1)}` })).toBeInTheDocument();
  });

  it('moves a booking to "past" by itself when its event starts while the page is open', async () => {
    server.use(
      listOf(
        bookingAt('Jazz Night', 5_000, { bookingReference: ref(1) }),
        bookingAt('Rock Night', 9 * DAY_MS, { bookingReference: ref(2) }),
      ),
    );
    renderBookings();
    await settled();
    expect(cancelButton(1)).toBeInTheDocument();

    vi.setSystemTime(new Date(NOW.getTime() + 6_000));

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: `Cancel booking ${ref(1)}` }),
      ).not.toBeInTheDocument(),
    );
    expect(ticketNames(pastSection())).toEqual([`Ticket ${ref(1)}, confirmed`]);
    expect(ticketNames(upcomingSection())).toEqual([`Ticket ${ref(2)}, confirmed`]);
  });
});

describe('BookingsPage: cancelling', () => {
  it('moves the ticket to "past and cancelled" as a void ticket, and says so', async () => {
    const [first, second] = twoAhead();
    server.use(listOf(first!, second!), acceptCancels(first!, second!));
    const { requests } = trackRequests();
    const { user } = renderBookings();
    await settled();

    await user.click(cancelButton(1));
    await user.click(yes());

    await waitFor(() =>
      expect(ticketNames(pastSection())).toEqual([`Ticket ${ref(1)}, cancelled`]),
    );
    expect(ticketNames(upcomingSection())).toEqual([`Ticket ${ref(2)}, confirmed`]);
    expect(updates()).toHaveTextContent(`Booking ${ref(1)} cancelled`);
    // The cancel's own reply is the whole booking, so the list is not asked for again.
    expect(listCalls(requests)).toHaveLength(1);
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
  });

  it('puts the cursor on the moved booking, because the button it was on is gone', async () => {
    const [first, second] = twoAhead();
    server.use(listOf(first!, second!), acceptCancels(first!, second!));
    const { user } = renderBookings();
    await settled();

    await user.click(cancelButton(1));
    await user.click(yes());

    await waitFor(() =>
      expect(screen.getByRole('listitem', { name: `Booking ${ref(1)}` })).toHaveFocus(),
    );
    expect(pastSection()).toContainElement(
      screen.getByRole('listitem', { name: `Booking ${ref(1)}` }),
    );
  });

  it('says nothing until there is news', async () => {
    server.use(listOf(...twoAhead()));
    renderBookings();
    await settled();

    expect(updates()).toBeEmptyDOMElement();
    expect(updates()).toHaveAttribute('aria-live', 'polite');
  });
});

describe('BookingsPage: when the server refuses', () => {
  it.each([
    [
      'already cancelled',
      CANCEL_ERRORS.alreadyCancelled,
      (booking: Booking) => cancelled(booking),
      'cancelled',
    ],
    ['the event has started', CANCEL_ERRORS.eventStarted, started, 'confirmed'],
  ])(
    "says %s in the server's words, looks again, and shows the booking where it now belongs",
    async (_name, refusal, after, status) => {
      const booking = bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1) });
      const other = bookingAt('Rock Night', 9 * DAY_MS, { bookingReference: ref(2) });
      server.use(listsOf([booking, other], [after(booking), other]), refuseCancels(refusal));
      const { requests } = trackRequests();
      const { user } = renderBookings();
      await settled();

      await user.click(cancelButton(1));
      await user.click(yes());

      expect(await screen.findByRole('alert')).toHaveTextContent(refusal.message);
      await waitFor(() =>
        expect(ticketNames(pastSection())).toEqual([`Ticket ${ref(1)}, ${status}`]),
      );
      expect(listCalls(requests)).toHaveLength(2);
      expect(
        screen.queryByRole('button', { name: `Cancel booking ${ref(1)}` }),
      ).not.toBeInTheDocument();
      // The message is still there after the list changed under it.
      expect(screen.getByRole('alert')).toHaveTextContent(refusal.message);
    },
  );

  it('"no such booking": says so, looks again, and the booking is gone from the list', async () => {
    const booking = bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1) });
    const other = bookingAt('Rock Night', 9 * DAY_MS, { bookingReference: ref(2) });
    server.use(listsOf([booking, other], [other]), refuseCancels(CANCEL_ERRORS.notFound));
    const { user } = renderBookings();
    await settled();

    await user.click(cancelButton(1));
    await user.click(yes());

    expect(await screen.findByRole('alert')).toHaveTextContent('Booking not found');
    await waitFor(() =>
      expect(screen.queryByRole('listitem', { name: `Booking ${ref(1)}` })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('listitem', { name: `Booking ${ref(2)}` })).toBeInTheDocument();
  });

  it('keeps the tickets on screen while it looks again, with no loading screen', async () => {
    const booking = bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1) });
    const hold = gate();
    let calls = 0;
    server.use(
      http.get(apiUrl('/bookings/me'), async () => {
        calls += 1;
        if (calls > 1) await hold.opened;
        return HttpResponse.json({ data: [booking] });
      }),
      refuseCancels(CANCEL_ERRORS.alreadyCancelled),
    );
    const { user } = renderBookings();
    await settled();

    await user.click(cancelButton(1));
    await user.click(yes());
    await screen.findByRole('alert');
    await waitFor(() => expect(calls).toBe(2));

    expect(screen.queryByText(/loading your bookings/i)).not.toBeInTheDocument();
    expect(screen.getByRole('article')).toBeInTheDocument();
    hold.open();
  });

  it('keeps the list it has, and the message, when looking again fails', async () => {
    const booking = bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1) });
    let calls = 0;
    server.use(
      http.get(apiUrl('/bookings/me'), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ data: [booking] })
          : failure(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.');
      }),
      refuseCancels(CANCEL_ERRORS.alreadyCancelled),
    );
    const { user } = renderBookings();
    await settled();

    await user.click(cancelButton(1));
    await user.click(yes());
    await waitFor(() => expect(calls).toBe(2));

    expect(screen.getByRole('alert')).toHaveTextContent('This booking is already cancelled');
    expect(screen.getByRole('article')).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('a later successful cancel clears the old message', async () => {
    const [first, second] = twoAhead();
    server.use(listOf(first!, second!), refuseCancels(CANCEL_ERRORS.alreadyCancelled));
    const { user } = renderBookings();
    await settled();
    await user.click(cancelButton(1));
    await user.click(yes());
    await screen.findByRole('alert');

    server.use(acceptCancels(first!, second!));
    await user.click(cancelButton(2));
    await user.click(yes());

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('does not look again after a failure that is not a refusal, and says so beside the ticket', async () => {
    const booking = bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1) });
    server.use(
      listOf(booking),
      http.post(apiUrl('/bookings/:id/cancel'), () =>
        failure(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.'),
      ),
    );
    const { requests } = trackRequests();
    const { user } = renderBookings();
    await settled();

    await user.click(cancelButton(1));
    await user.click(yes());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Please try again later.');
    expect(screen.getByRole('listitem', { name: `Booking ${ref(1)}` })).toContainElement(alert);
    expect(listCalls(requests)).toHaveLength(1);
  });
});

describe('BookingsPage: where the cursor goes after a refusal', () => {
  it('puts the cursor on the page title when a refused cancel removes the question it was in', async () => {
    const booking = bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1) });
    server.use(
      listsOf([booking], [cancelled(booking)]),
      refuseCancels(CANCEL_ERRORS.alreadyCancelled),
    );
    const { user } = renderBookings();
    await settled();

    await user.click(cancelButton(1));
    await user.click(yes());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      CANCEL_ERRORS.alreadyCancelled.message,
    );
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'My bookings' })).toHaveFocus(),
    );
  });
});

describe('BookingsPage: a re-read that was already on its way', () => {
  it('does not bring back a ticket that was cancelled after the re-read began', async () => {
    const first = bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1) });
    const second = bookingAt('Rock Night', 9 * DAY_MS, { bookingReference: ref(2) });
    const slow = gate();
    let reads = 0;
    server.use(
      http.get(apiUrl('/bookings/me'), async () => {
        reads += 1;
        if (reads === 1) return HttpResponse.json({ data: [first, second] });
        // The re-read that the refusal starts: it left before the second cancel, so it still has
        // the second ticket confirmed, and it is held back until the test lets it go.
        if (reads === 2) {
          await slow.opened;
          return HttpResponse.json({ data: [cancelled(first), second] });
        }
        return HttpResponse.json({ data: [cancelled(first), cancelled(second)] });
      }),
      http.post(apiUrl('/bookings/:id/cancel'), ({ params }) =>
        params.id === first.id
          ? failure(
              CANCEL_ERRORS.alreadyCancelled.status,
              CANCEL_ERRORS.alreadyCancelled.code,
              CANCEL_ERRORS.alreadyCancelled.message,
            )
          : HttpResponse.json({ data: cancelled(second) }),
      ),
    );
    const { user } = renderBookings();
    await settled();

    await user.click(cancelButton(1));
    await user.click(yes());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      CANCEL_ERRORS.alreadyCancelled.message,
    );

    await user.click(cancelButton(2));
    await user.click(yes());
    await waitFor(() =>
      expect(ticketNames(pastSection())).toContain(`Ticket ${ref(2)}, cancelled`),
    );

    slow.open();
    await act(async () => {
      for (let turn = 0; turn < 10; turn += 1)
        await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(ticketNames(pastSection())).toContain(`Ticket ${ref(2)}, cancelled`);
    expect(
      screen.queryByRole('button', { name: `Cancel booking ${ref(2)}` }),
    ).not.toBeInTheDocument();
  });
});
