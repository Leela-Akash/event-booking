import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router';
import AdminPage from '../../src/pages/AdminPage';
import { ADMIN_ERRORS } from '../msw/adminCopy';
import {
  acceptAddSeats,
  acceptDelete,
  acceptUpdate,
  adminList,
  adminLists,
  adminPages,
  eventNamed,
  refuse,
  startedEvent,
} from '../msw/adminHandlers';
import { afterNow, DAY_MS, makeAdmin } from '../msw/factories';
import { apiUrl, failure } from '../msw/handlers';
import { server, trackRequests, type RecordedRequest } from '../msw/server';
import { gate } from '../utils/gate';
import { renderRoutes } from '../utils/renderApp';
import { seedSession } from '../utils/session';

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderAdmin(route = '/admin') {
  seedSession({ token: 'admin-token', user: makeAdmin() });
  return renderRoutes(
    <>
      <Where />
      <Routes>
        <Route path="/admin" element={<AdminPage />} />
      </Routes>
    </>,
    { route },
  );
}

const table = () => screen.getByRole('table', { name: 'All events' });
const bodyRows = () => within(table()).getAllByRole('row').slice(1);
// While a dialog is open the page behind it is hidden from the accessibility tree, the live region too.
const updates = () => screen.getByRole('status', { name: 'Admin updates', hidden: true });
const listCalls = (requests: RecordedRequest[]) =>
  requests.filter((r) => r.method === 'GET' && r.url.pathname === '/api/admin/events');
const field = (label: string) => screen.getByLabelText(label);

const jazz = () =>
  eventNamed('Jazz Night', {
    code: 'JAZZ-01',
    startsAt: afterNow(5 * DAY_MS),
    totalSeats: 500,
    seatsAvailable: 358,
  });
const rock = () =>
  eventNamed('Rock Night', { code: 'ROCK-01', startsAt: afterNow(9 * DAY_MS), totalSeats: 100 });

async function settled() {
  await screen.findByRole('table', { name: 'All events' });
}

async function fillNewEvent(user: ReturnType<typeof userEvent.setup>) {
  await user.type(field('Code'), 'blues-01');
  await user.type(field('Name'), 'Blues Night');
  await user.type(field('Venue'), 'Hall');
  await user.selectOptions(field('Category'), 'CONCERT');
  fireEvent.change(field('Starts at'), { target: { value: '2026-12-22T19:00' } });
  await user.type(field('Price (₹)'), '300');
  await user.type(field('Total seats'), '3');
}

describe('AdminPage: what is on the page', () => {
  it('has a heading and a tab title, and asks for the first page once, with the token', async () => {
    server.use(adminList(jazz(), rock()));
    const { requests } = trackRequests();
    renderAdmin();
    await settled();

    expect(screen.getByRole('heading', { level: 1, name: 'Admin' })).toBeInTheDocument();
    expect(document.title).toBe('Admin · Event Booking');
    const calls = listCalls(requests);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.search).toBe('');
    expect(calls[0]!.headers.get('Authorization')).toBe('Bearer admin-token');
  });

  it('says it is loading, then shows the table', async () => {
    const hold = gate();
    server.use(
      http.get(apiUrl('/admin/events'), async () => {
        await hold.opened;
        return HttpResponse.json({
          data: [jazz()],
          pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
        });
      }),
    );
    renderAdmin();

    expect(screen.getByRole('status', { name: 'Loading' })).toHaveTextContent(/loading events/i);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    hold.open();
    await settled();
    expect(screen.queryByText(/loading events/i)).not.toBeInTheDocument();
  });

  it('lists every event in the order the server gave, started ones included and marked', async () => {
    server.use(adminList(startedEvent('Old Night'), jazz(), rock()));
    renderAdmin();
    await settled();

    expect(
      within(table())
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Event', 'Starts', 'Price', 'Seats', 'Actions']);
    const rows = bodyRows();
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Old Night');
    expect(rows[0]).toHaveTextContent('Started');
    // A started event is read-only: it can only be deleted.
    expect(rows[0]).toHaveTextContent("Started events can't be edited");
    expect(within(rows[0]!).queryByRole('button', { name: /^edit /i })).not.toBeInTheDocument();
    expect(within(rows[0]!).getByRole('button', { name: 'Delete Old Night' })).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('button', { name: 'Edit Jazz Night' })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('Jazz Night');
    expect(rows[2]).toHaveTextContent('Rock Night');
    expect(within(rows[1]!).queryByText('Started')).not.toBeInTheDocument();
  });

  it('shows the server\'s message when the list cannot be loaded, and "Try again" asks again', async () => {
    server.use(
      http.get(apiUrl('/admin/events'), () =>
        failure(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.'),
      ),
    );
    const { user } = renderAdmin();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again later.',
    );

    server.use(adminList(jazz()));
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await settled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says there are no events yet, and still offers "New event"', async () => {
    server.use(adminList());
    renderAdmin();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'No events yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New event' })).toBeEnabled();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('says nothing in its live region until there is news', async () => {
    server.use(adminList(jazz()));
    renderAdmin();
    await settled();

    expect(updates()).toBeEmptyDOMElement();
    expect(updates()).toHaveAttribute('aria-live', 'polite');
  });
});

describe('AdminPage: pages', () => {
  const pageOne = Array.from({ length: 12 }, (_, i) => eventNamed(`Event ${i + 1}`));
  const pageTwo = [eventNamed('Event 13')];

  it('asks for the page in the address, and shows where it is', async () => {
    server.use(adminPages(pageOne, pageTwo));
    const { requests } = trackRequests();
    renderAdmin('/admin?page=2');
    await settled();

    expect(listCalls(requests)[0]!.url.search).toBe('?page=2');
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  });

  it('moves to the next page, and the address follows', async () => {
    server.use(adminPages(pageOne, pageTwo));
    const { requests } = trackRequests();
    const { user } = renderAdmin();
    await settled();
    expect(bodyRows()).toHaveLength(12);

    await user.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    expect(screen.getByTestId('where')).toHaveTextContent('/admin?page=2');
    expect(listCalls(requests).map((r) => r.url.search)).toEqual(['', '?page=2']);
  });

  it('says there is nothing on a page past the last one, not "No events yet", and offers the first page', async () => {
    server.use(adminPages(pageOne, pageTwo));
    const { user } = renderAdmin('/admin?page=9');

    expect(
      await screen.findByRole('heading', { name: 'There are no events on this page' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No events yet' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Go to the first page' }));

    await waitFor(() => expect(bodyRows()).toHaveLength(12));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/admin$/);
  });

  it('moves back a page when the last event on a later page is deleted, instead of saying there are no events', async () => {
    server.use(adminPages(pageOne, pageTwo), acceptDelete());
    const { user } = renderAdmin('/admin?page=2');
    await settled();

    await user.click(screen.getByRole('button', { name: 'Delete Event 13' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));

    await waitFor(() => expect(bodyRows()).toHaveLength(12));
    expect(screen.queryByRole('heading', { name: 'No events yet' })).not.toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/admin$/);
    expect(updates()).toHaveTextContent('Event Event 13 deleted');
  });

  it.each(['1e21', '0x10', '2.5', '-3', 'abc', '00'])(
    'treats ?page=%s as the first page and does not send it to the server',
    async (text) => {
      server.use(adminPages(pageOne, pageTwo));
      const { requests } = trackRequests();
      renderAdmin(`/admin?page=${text}`);
      await settled();

      expect(listCalls(requests)[0]!.url.search).toBe('');
      expect(bodyRows()).toHaveLength(12);
    },
  );
});

describe('AdminPage: creating an event', () => {
  it('opens the "New event" dialog, and Cancel closes it with the cursor back on the button', async () => {
    server.use(adminList(jazz()));
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'New event' }));
    expect(screen.getByRole('dialog', { name: 'New event' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New event' })).toHaveFocus();
  });

  it('closes after a save, reads the list again with the rows still on screen, and says so', async () => {
    const existing = jazz();
    const created = eventNamed('Blues Night', {
      code: 'BLUES-01',
      totalSeats: 3,
      seatsAvailable: 3,
    });
    const hold = gate();
    let calls = 0;
    server.use(
      http.get(apiUrl('/admin/events'), async () => {
        calls += 1;
        if (calls > 1) await hold.opened;
        return HttpResponse.json({
          data: calls === 1 ? [existing] : [existing, created],
          pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
        });
      }),
      http.post(apiUrl('/events'), () => HttpResponse.json({ data: created }, { status: 201 })),
    );
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'New event' }));
    await fillNewEvent(user);
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // The new list is on its way; the old one stays, with no loading screen.
    await waitFor(() => expect(calls).toBe(2));
    expect(screen.queryByText(/loading events/i)).not.toBeInTheDocument();
    expect(bodyRows()).toHaveLength(1);
    expect(updates()).toHaveTextContent('Event Blues Night created');
    expect(screen.getByRole('button', { name: 'New event' })).toHaveFocus();

    hold.open();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));
    expect(bodyRows()[1]).toHaveTextContent('Blues Night');
  });

  it('keeps the dialog open, with the message beside the field, when the code is taken', async () => {
    server.use(adminList(jazz()), refuse('create', ADMIN_ERRORS.codeExists));
    const { requests } = trackRequests();
    const { user } = renderAdmin();
    await settled();
    await user.click(screen.getByRole('button', { name: 'New event' }));
    await fillNewEvent(user);

    await user.click(screen.getByRole('button', { name: 'Create event' }));

    await waitFor(() =>
      expect(field('Code')).toHaveAccessibleDescription(
        expect.stringContaining(ADMIN_ERRORS.codeExists.message),
      ),
    );
    expect(screen.getByRole('dialog', { name: 'New event' })).toBeInTheDocument();
    expect(listCalls(requests)).toHaveLength(1);
    expect(updates()).toBeEmptyDOMElement();
  });
});

describe('AdminPage: editing an event', () => {
  it('opens "Edit event" filled in, saves, closes, reads again, says so, and keeps the cursor on that row', async () => {
    const event = jazz();
    const renamed = { ...event, name: 'Jazz Night Reloaded' };
    server.use(adminLists([event], [renamed]), acceptUpdate(event));
    const { requests } = trackRequests();
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Edit Jazz Night' }));
    expect(field('Name')).toHaveValue('Jazz Night');
    await user.clear(field('Name'));
    await user.type(field('Name'), 'Jazz Night Reloaded');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent('Jazz Night Reloaded'));
    expect(listCalls(requests)).toHaveLength(2);
    expect(updates()).toHaveTextContent('Event Jazz Night Reloaded saved');
    expect(screen.getByRole('button', { name: 'Edit Jazz Night Reloaded' })).toHaveFocus();
  });

  it('when the event started while the dialog was open, says so, closes it, and the row turns read-only', async () => {
    const event = jazz();
    server.use(
      adminLists([event], [{ ...event, startsAt: afterNow(-DAY_MS) }]),
      refuse(
        'update',
        { status: 400, code: 'VALIDATION_ERROR', message: 'Request validation failed' },
        [{ field: 'startsAt', message: 'Start time must be in the future' }],
      ),
    );
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Edit Jazz Night' }));
    await user.type(field('Name'), ' II');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This event has already started, so it can no longer be edited',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent("Started events can't be edited"));
    expect(screen.queryByRole('button', { name: /^edit /i })).not.toBeInTheDocument();
  });

  it('saving with nothing changed closes the dialog, says nothing, and asks the server for nothing', async () => {
    server.use(adminList(jazz()));
    const { requests } = trackRequests();
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Edit Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.filter((r) => r.method === 'PUT')).toHaveLength(0);
    expect(listCalls(requests)).toHaveLength(1);
    expect(updates()).toBeEmptyDOMElement();
    expect(screen.getByRole('button', { name: 'Edit Jazz Night' })).toHaveFocus();
  });

  it("says the event is gone, in the server's words, when saving finds it deleted, and reads again", async () => {
    const event = jazz();
    server.use(adminLists([event], []), refuse('update', ADMIN_ERRORS.notFound));
    const { requests } = trackRequests();
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Edit Jazz Night' }));
    await user.type(field('Name'), ' II');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_ERRORS.notFound.message);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(listCalls(requests)).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument());
  });
});

describe('AdminPage: adding seats', () => {
  it('adds, closes, reads again, says how many seats there are now, and keeps the cursor on the button', async () => {
    const event = jazz();
    const grown = { ...event, totalSeats: 550, seatsAvailable: 408 };
    server.use(adminLists([event], [grown]), acceptAddSeats(event));
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Add seats to Jazz Night' }));
    await user.type(screen.getByLabelText('Seats to add'), '50');
    await user.click(screen.getByRole('button', { name: 'Add seats' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent('408 of 550 seats left'));
    expect(updates()).toHaveTextContent('Seats added to Jazz Night: 550 in total');
    expect(screen.getByRole('button', { name: 'Add seats to Jazz Night' })).toHaveFocus();
  });

  it("says the event has started, in the server's words, closes the dialog, and reads again", async () => {
    const event = jazz();
    server.use(
      adminLists([event], [{ ...event, startsAt: afterNow(-DAY_MS) }]),
      refuse('addSeats', ADMIN_ERRORS.eventStarted),
    );
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Add seats to Jazz Night' }));
    await user.type(screen.getByLabelText('Seats to add'), '5');
    await user.click(screen.getByRole('button', { name: 'Add seats' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_ERRORS.eventStarted.message);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent('Started'));
    expect(screen.queryByRole('button', { name: /add seats to/i })).not.toBeInTheDocument();
  });
});

describe('AdminPage: deleting an event', () => {
  it("removes the row from the delete's own answer, says so, and puts the cursor on the title", async () => {
    const [first, second] = [jazz(), rock()];
    server.use(adminList(first, second), acceptDelete());
    const { requests } = trackRequests();
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Delete Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));

    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    expect(bodyRows()[0]).toHaveTextContent('Rock Night');
    expect(updates()).toHaveTextContent('Event Jazz Night deleted');
    expect(screen.getByRole('heading', { level: 1, name: 'Admin' })).toHaveFocus();
    // The delete's own 204 is the whole answer: the list is not asked for again.
    expect(listCalls(requests)).toHaveLength(1);
  });

  it('shows "has bookings" under that event only, in the server\'s words, and the event stays', async () => {
    const [first, second] = [jazz(), rock()];
    server.use(adminList(first, second), refuse('delete', ADMIN_ERRORS.hasBookings));
    const { requests } = trackRequests();
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Delete Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ADMIN_ERRORS.hasBookings.message);
    const rows = within(table()).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Jazz Night');
    expect(rows[2]).toContainElement(alert);
    expect(rows[3]).toHaveTextContent('Rock Night');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(listCalls(requests)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Delete Jazz Night' })).toHaveFocus();
  });

  it("says the event is already gone, in the server's words, and reads again", async () => {
    const [first, second] = [jazz(), rock()];
    server.use(adminLists([first, second], [second]), refuse('delete', ADMIN_ERRORS.notFound));
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Delete Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_ERRORS.notFound.message);
    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    expect(bodyRows()[0]).toHaveTextContent('Rock Night');
  });
});

describe('AdminPage: where the cursor goes after a refusal', () => {
  it('puts the cursor on the page title when a refused delete removes the question it was in', async () => {
    const [first, second] = [jazz(), rock()];
    server.use(adminLists([first, second], [second]), refuse('delete', ADMIN_ERRORS.notFound));
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Delete Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_ERRORS.notFound.message);
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Admin' })).toHaveFocus(),
    );
  });
});

describe('AdminPage: announcing a result only once the page is reachable again', () => {
  /**
   * Records, each time text is put into the "Admin updates" region, whether the region sat inside
   * something marked aria-hidden at that moment. A live region that changes while it is hidden is
   * not spoken, and un-hiding it afterwards does not make it speak.
   */
  function watchAnnouncements() {
    const hiddenWhenWritten: boolean[] = [];
    const original = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!;
    Object.defineProperty(Node.prototype, 'textContent', {
      configurable: true,
      get: original.get,
      set(this: Node, value: string) {
        const element = this as Element;
        if (
          value !== '' &&
          element.getAttribute?.('aria-label') === 'Admin updates' &&
          element.getAttribute('role') === 'status'
        ) {
          hiddenWhenWritten.push(element.closest('[aria-hidden="true"]') !== null);
        }
        original.set!.call(this, value);
      },
    });
    return {
      hiddenWhenWritten,
      stop: () => Object.defineProperty(Node.prototype, 'textContent', original),
    };
  }

  it('says "saved" after the dialog has gone and the page is no longer hidden, not while it still is', async () => {
    const event = jazz();
    server.use(adminLists([event], [{ ...event, name: 'Jazz Night II' }]), acceptUpdate(event));
    const { user } = renderAdmin();
    await settled();
    const watch = watchAnnouncements();
    try {
      await user.click(screen.getByRole('button', { name: 'Edit Jazz Night' }));
      await user.type(field('Name'), ' II');
      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(updates()).toHaveTextContent('Event Jazz Night II saved'));
    } finally {
      watch.stop();
    }

    expect(watch.hiddenWhenWritten.length).toBeGreaterThan(0);
    expect(watch.hiddenWhenWritten).not.toContain(true);
  });
});

describe('AdminPage: a re-read that was already on its way', () => {
  it('does not bring back an event that was deleted after the re-read began', async () => {
    const [first, second, third] = [
      jazz(),
      rock(),
      eventNamed('Blues Night', { code: 'BLUES-01' }),
    ];
    const slow = gate();
    let reads = 0;
    const answer = (events: ReturnType<typeof jazz>[]) =>
      HttpResponse.json({
        data: events,
        pagination: { page: 1, pageSize: 12, total: events.length, totalPages: 1 },
      });
    server.use(
      http.get(apiUrl('/admin/events'), async () => {
        reads += 1;
        if (reads === 1) return answer([first, second, third]);
        // The re-read that the refusal starts: it left before the second delete, so it still lists
        // the first event, and it is held back until the test lets it go.
        if (reads === 2) {
          await slow.opened;
          return answer([first, third]);
        }
        return answer([third]);
      }),
      http.delete(apiUrl('/events/:id'), ({ params }) =>
        params.id === second.id
          ? failure(
              ADMIN_ERRORS.notFound.status,
              ADMIN_ERRORS.notFound.code,
              ADMIN_ERRORS.notFound.message,
            )
          : new HttpResponse(null, { status: 204 }),
      ),
    );
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Delete Rock Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_ERRORS.notFound.message);

    await user.click(screen.getByRole('button', { name: 'Delete Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));
    await waitFor(() => expect(bodyRows()).toHaveLength(2));

    slow.open();
    await act(async () => {
      for (let turn = 0; turn < 10; turn += 1)
        await new Promise((resolve) => setTimeout(resolve, 0));
    });

    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    expect(bodyRows()[0]).toHaveTextContent('Blues Night');
    expect(screen.queryByRole('button', { name: 'Delete Jazz Night' })).not.toBeInTheDocument();
  });
});

describe('AdminPage: the message at the top of the page', () => {
  it('keeps the rows and the message when looking again fails', async () => {
    const event = jazz();
    let calls = 0;
    server.use(
      http.get(apiUrl('/admin/events'), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({
              data: [event],
              pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
            })
          : failure(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.');
      }),
      refuse('delete', ADMIN_ERRORS.notFound),
    );
    const { user } = renderAdmin();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Delete Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));
    await waitFor(() => expect(calls).toBe(2));

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(ADMIN_ERRORS.notFound.message);
    expect(bodyRows()).toHaveLength(1);
  });

  it('a later success clears the old message', async () => {
    const [first, second] = [jazz(), rock()];
    server.use(adminList(first, second), refuse('delete', ADMIN_ERRORS.notFound));
    const { user } = renderAdmin();
    await settled();
    await user.click(screen.getByRole('button', { name: 'Delete Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));
    await screen.findByRole('alert');

    server.use(acceptDelete());
    await user.click(screen.getByRole('button', { name: 'Delete Rock Night' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete event' }));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});
