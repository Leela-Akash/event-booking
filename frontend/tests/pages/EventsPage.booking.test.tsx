import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { vi } from 'vitest';
import EventsPage from '../../src/pages/EventsPage';
import type { ApiEvent } from '../../src/services/types';
import { BOOKING_ERRORS, insufficientSeats } from '../msw/bookingCopy';
import { acceptBookings, refuseBookings } from '../msw/bookingHandlers';
import { makeEvent, makePagination } from '../msw/factories';
import { apiUrl, failure } from '../msw/handlers';
import { server, trackRequests } from '../msw/server';
import { gate } from '../utils/gate';
import { renderRoutes } from '../utils/renderApp';
import { seedSession } from '../utils/session';

// The real QR is a picture; the ticket only needs to be found.
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} />,
}));

/** Answers the first search with the first list, the next with the second, and so on; the last repeats. */
function searchReplies(...lists: ApiEvent[][]) {
  let call = 0;
  server.use(
    http.get(apiUrl('/events/search'), async () => {
      const events = lists[Math.min(call, lists.length - 1)]!;
      call += 1;
      return HttpResponse.json({
        data: events,
        pagination: makePagination({ total: events.length }),
      });
    }),
  );
}

function renderEvents() {
  seedSession({ token: 'event-token' });
  return renderRoutes(
    <Routes>
      <Route path="/events" element={<EventsPage />} />
    </Routes>,
    { route: '/events' },
  );
}

const jazz = () => makeEvent({ name: 'Jazz Night', seatsAvailable: 358, totalSeats: 500 });
const rock = () => makeEvent({ name: 'Rock Night', seatsAvailable: 200, totalSeats: 500 });

const bookButton = (name: string) =>
  screen.getByRole('button', { name: `Book tickets for ${name}` });
const dialog = () => screen.getByRole('dialog');
const confirm = () => screen.getByRole('button', { name: 'Confirm booking' });
const cancel = () => screen.getByRole('button', { name: 'Cancel' });

describe('EventsPage: opening and closing the booking dialog', () => {
  it('opens one dialog, for the event whose Book button was pressed', async () => {
    const events = [jazz(), rock()];
    searchReplies(events);
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Rock Night' });

    await user.click(bookButton('Rock Night'));

    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Book tickets for Rock Night' })).toBeInTheDocument();
  });

  it('puts the cursor back on the same Book button when the dialog is cancelled', async () => {
    searchReplies([jazz(), rock()]);
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Rock Night' });

    await user.click(bookButton('Rock Night'));
    await user.click(cancel());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bookButton('Rock Night')).toHaveFocus();
  });

  it('closes with Escape, and the cursor goes back the same way', async () => {
    searchReplies([jazz(), rock()]);
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });

    await user.click(bookButton('Jazz Night'));
    // Without this the test would pass on a page that never opens a dialog at all.
    expect(screen.getByRole('dialog', { name: 'Book tickets for Jazz Night' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bookButton('Jazz Night')).toHaveFocus();
  });

  it('hides the page behind it from screen readers while it is open, and gives it back after', async () => {
    searchReplies([jazz()]);
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();

    await user.click(bookButton('Jazz Night'));
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();

    await user.click(cancel());
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
  });

  it('asks the server nothing more just because the dialog opened or closed', async () => {
    searchReplies([jazz()]);
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });

    await user.click(bookButton('Jazz Night'));
    await user.click(cancel());

    expect(requests.map((request) => request.url.pathname)).toEqual(['/api/events/search']);
  });
});

describe('EventsPage: a booking that works', () => {
  it('shows the ticket, then updates the seat counts behind it without a loading screen', async () => {
    const before = jazz();
    const after = { ...before, seatsAvailable: 356 };
    const refresh = gate();
    let searches = 0;
    server.use(
      acceptBookings(before),
      http.get(apiUrl('/events/search'), async () => {
        searches += 1;
        if (searches > 1) await refresh.opened;
        return HttpResponse.json({
          data: [searches > 1 ? after : before],
          pagination: makePagination({ total: 1 }),
        });
      }),
    );
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });

    await user.click(bookButton('Jazz Night'));
    await user.click(screen.getByRole('button', { name: 'More tickets' }));
    await user.click(confirm());
    await screen.findByRole('heading', { name: 'Booking confirmed' });

    // The list is asked again, and while it answers the cards stay where they are.
    await waitFor(() => expect(searches).toBe(2));
    expect(screen.queryByText('Loading events…')).not.toBeInTheDocument();
    expect(within(dialog()).getByRole('article')).toBeInTheDocument();

    refresh.open();
    await user.click(screen.getByRole('button', { name: 'Done' }));

    expect((await screen.findAllByText('356 of 500 seats left')).length).toBeGreaterThan(0);
    expect(screen.queryByText('358 of 500 seats left')).not.toBeInTheDocument();
    expect(bookButton('Jazz Night')).toHaveFocus();
  });

  it('sends the token and the number of tickets for the event that was chosen', async () => {
    const [first, second] = [jazz(), rock()];
    searchReplies([first, second]);
    server.use(acceptBookings(second));
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Rock Night' });

    await user.click(bookButton('Rock Night'));
    await user.click(screen.getByRole('button', { name: 'More tickets' }));
    await user.click(confirm());
    await screen.findByRole('heading', { name: 'Booking confirmed' });

    const bookings = requests.filter((request) => request.method === 'POST');
    expect(bookings).toHaveLength(1);
    expect(bookings[0]!.url.pathname).toBe(`/api/events/${second.id}/book`);
    expect(bookings[0]!.headers.get('Authorization')).toBe('Bearer event-token');
    expect(JSON.parse(await bookings[0]!.body())).toEqual({ tickets: 2 });
  });
});

describe('EventsPage: a booking the server refuses', () => {
  it('"not enough seats": asks the list again, keeps the dialog, and brings the number down', async () => {
    const before = makeEvent({ name: 'Jazz Night', seatsAvailable: 8, totalSeats: 500 });
    const after = { ...before, seatsAvailable: 1 };
    searchReplies([before], [after]);
    server.use(refuseBookings(before, insufficientSeats(1, 3)));
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });

    await user.click(bookButton('Jazz Night'));
    await user.click(screen.getByRole('button', { name: 'More tickets' }));
    await user.click(screen.getByRole('button', { name: 'More tickets' }));
    await user.click(confirm());

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      'Only 1 seat(s) remaining, but 3 requested',
    );
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Tickets' })).toHaveTextContent('1'),
    );
    expect(
      requests.filter((request) => request.url.pathname === '/api/events/search'),
    ).toHaveLength(2);
    expect(screen.getByRole('dialog', { name: 'Book tickets for Jazz Night' })).toBeInTheDocument();
  });

  it('"sold out": the dialog closes the booking, and the card behind it reads "Sold out" once it is shut', async () => {
    const before = makeEvent({ name: 'Jazz Night', seatsAvailable: 2, totalSeats: 3 });
    searchReplies([before], [{ ...before, seatsAvailable: 0 }]);
    server.use(refuseBookings(before, BOOKING_ERRORS.eventSoldOut));
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });

    await user.click(bookButton('Jazz Night'));
    await user.click(confirm());

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('This event is sold out');
    expect(within(dialog()).getByRole('button', { name: 'Sold out' })).toBeDisabled();

    await user.click(cancel());

    const closed = await screen.findByRole('button', { name: 'Sold out: Jazz Night' });
    expect(closed).toBeDisabled();
    expect(screen.getAllByText('No seats left').length).toBeGreaterThan(0);
  });

  it('"already started": the event is no longer listed, but the dialog still says why, and the page moves on once it is shut', async () => {
    const started = makeEvent({ name: 'Jazz Night' });
    const other = rock();
    searchReplies([started, other], [other]);
    server.use(refuseBookings(started, BOOKING_ERRORS.eventStarted));
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });

    await user.click(bookButton('Jazz Night'));
    await user.click(confirm());

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      'This event has already started',
    );
    // Give the page time to take in the newer list; the dialog must not vanish under the reader.
    await waitFor(() => expect(dialog()).toBeInTheDocument());
    expect(within(dialog()).getByRole('button', { name: 'Event started' })).toBeDisabled();

    await user.click(cancel());

    expect(await screen.findByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Jazz Night' })).not.toBeInTheDocument();
    // The Book button it came from is gone, so the cursor must still land somewhere real.
    expect(document.body).not.toHaveFocus();
  });

  it('does not ask the list again after a failure that is not about the event', async () => {
    const event = jazz();
    searchReplies([event]);
    server.use(
      http.post(apiUrl(`/events/${event.id}/book`), () =>
        failure(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.'),
      ),
    );
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });

    await user.click(bookButton('Jazz Night'));
    await user.click(confirm());
    await within(dialog()).findByRole('alert');

    expect(
      requests.filter((request) => request.url.pathname === '/api/events/search'),
    ).toHaveLength(1);
  });
});

describe('EventsPage: where the cursor goes when the card it came from cannot take it', () => {
  it('goes to the page title when the event sold out meanwhile, so the Book button is disabled', async () => {
    const before = makeEvent({ name: 'Jazz Night', seatsAvailable: 2, totalSeats: 3 });
    searchReplies([before], [{ ...before, seatsAvailable: 0 }]);
    server.use(refuseBookings(before, BOOKING_ERRORS.eventSoldOut));
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Jazz Night' });
    await user.click(bookButton('Jazz Night'));
    await user.click(confirm());
    await within(dialog()).findByRole('alert');

    await user.keyboard('{Escape}');

    expect(await screen.findByRole('button', { name: 'Sold out: Jazz Night' })).toBeDisabled();
    // A disabled button cannot hold the cursor; without this it would fall to the top of the page.
    expect(screen.getByRole('heading', { level: 1, name: 'Events' })).toHaveFocus();
  });
});
