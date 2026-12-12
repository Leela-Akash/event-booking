import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { AdminEventRow } from '../../src/components/admin/AdminEventRow';
import type { ApiEvent } from '../../src/services/types';
import { ADMIN_ERRORS } from '../msw/adminCopy';
import { acceptDelete, eventNamed, refuse, startedEvent } from '../msw/adminHandlers';
import { afterNow, DAY_MS, NOW } from '../msw/factories';
import { apiUrl, failure } from '../msw/handlers';
import { server, trackRequests } from '../msw/server';
import { gate } from '../utils/gate';
import { seedSession } from '../utils/session';

const upcoming = () =>
  eventNamed('Jazz Night', {
    code: 'JAZZ-01',
    venue: 'Blue Frog, Mumbai',
    startsAt: afterNow(5 * DAY_MS),
    ticketPriceInPaise: 149_900,
    totalSeats: 500,
    seatsAvailable: 358,
  });

function show(event: ApiEvent = upcoming()) {
  seedSession({ token: 'admin-token' });
  const onEdit = vi.fn();
  const onAddSeats = vi.fn();
  const onDeleted = vi.fn();
  const onRefused = vi.fn();
  const user = userEvent.setup();
  const view = render(
    <table>
      <tbody>
        <AdminEventRow
          event={event}
          onEdit={onEdit}
          onAddSeats={onAddSeats}
          onDeleted={onDeleted}
          onRefused={onRefused}
        />
      </tbody>
    </table>,
  );
  return { user, onEdit, onAddSeats, onDeleted, onRefused, ...view };
}

const deleteButton = (name = 'Jazz Night') =>
  screen.getByRole('button', { name: `Delete ${name}` });
const keep = () => screen.getByRole('button', { name: 'Keep event' });
const yes = () => screen.getByRole('button', { name: 'Yes, delete event' });
const sureQuestion = (name = 'Jazz Night') =>
  screen.getByRole('group', { name: `Delete ${name}?` });

async function deleteIt(user: ReturnType<typeof userEvent.setup>) {
  await user.click(deleteButton());
  await user.click(yes());
}

describe('AdminEventRow: the row header', () => {
  it('names the event as the header of its row, so each cell is read with the event it belongs to', () => {
    show();

    const header = screen.getByRole('rowheader');
    expect(header).toHaveTextContent('Jazz Night');
    expect(header).toHaveTextContent('JAZZ-01');
    // The five columns are still one header cell and four data cells.
    expect(screen.getAllByRole('cell')).toHaveLength(4);
  });
});

describe('AdminEventRow: what it shows', () => {
  it('shows the event: name, code, venue, when, price and seats', () => {
    show();

    const row = screen.getByRole('row');
    expect(within(row).getByText('Jazz Night')).toBeInTheDocument();
    expect(within(row).getByText('JAZZ-01')).toBeInTheDocument();
    expect(within(row).getByText('Blue Frog, Mumbai')).toBeInTheDocument();
    expect(within(row).getByText('Sun, 20 Dec 2026')).toBeInTheDocument();
    expect(within(row).getByText('3:30 PM IST')).toBeInTheDocument();
    expect(within(row).getByText('₹1,499')).toBeInTheDocument();
    expect(within(row).getByText('358 of 500 seats left')).toBeInTheDocument();
  });

  it('says "Free" for a free event, and "Sold out" when no seat is left', () => {
    show(eventNamed('Jazz Night', { ticketPriceInPaise: 0, seatsAvailable: 0, totalSeats: 500 }));

    const row = screen.getByRole('row');
    expect(within(row).getByText('Free')).toBeInTheDocument();
    expect(within(row).getByText('Sold out')).toBeInTheDocument();
    expect(within(row).getByText('0 of 500 seats left')).toBeInTheDocument();
  });

  it('has Edit, Add seats and Delete for an event that is ahead, each naming the event', () => {
    show();

    expect(screen.getByRole('button', { name: 'Edit Jazz Night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add seats to Jazz Night' })).toBeInTheDocument();
    expect(deleteButton()).toBeInTheDocument();
    expect(screen.queryByText('Started')).not.toBeInTheDocument();
  });

  it('has no read-only message on an upcoming event, which can be edited', () => {
    show();

    expect(screen.getByRole('button', { name: 'Edit Jazz Night' })).toBeInTheDocument();
    expect(screen.queryByText("Started events can't be edited")).not.toBeInTheDocument();
  });

  it('makes an event that has started read-only: no Edit, no Add seats, only Delete, and says why', () => {
    show(startedEvent('Jazz Night'));

    expect(screen.getByText('Started')).toBeInTheDocument();
    expect(screen.getByText("Started events can't be edited")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^edit /i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add seats/i })).not.toBeInTheDocument();
    expect(deleteButton()).toBeInTheDocument();
  });

  it('turns read-only when the event starts while the page is open: Edit and Add seats go, the reason appears', async () => {
    show(eventNamed('Jazz Night', { startsAt: afterNow(2_000) }));
    expect(screen.getByRole('button', { name: 'Edit Jazz Night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add seats to Jazz Night' })).toBeInTheDocument();

    vi.setSystemTime(new Date(NOW.getTime() + 3_000));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /add seats/i })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: /^edit /i })).not.toBeInTheDocument();
    expect(screen.getByText('Started')).toBeInTheDocument();
    expect(screen.getByText("Started events can't be edited")).toBeInTheDocument();
    expect(deleteButton()).toBeInTheDocument();
  });

  it('hands the event to the page when Edit or Add seats is pressed, and sends nothing', async () => {
    const event = upcoming();
    const { requests } = trackRequests();
    const { user, onEdit, onAddSeats } = show(event);

    await user.click(screen.getByRole('button', { name: 'Edit Jazz Night' }));
    await user.click(screen.getByRole('button', { name: 'Add seats to Jazz Night' }));

    expect(onEdit).toHaveBeenCalledWith(event);
    expect(onAddSeats).toHaveBeenCalledWith(event);
    expect(requests).toHaveLength(0);
  });
});

describe('AdminEventRow: asking before it deletes', () => {
  it('asks first, naming the event, and sends nothing yet', async () => {
    const { requests } = trackRequests();
    const { user } = show();

    await user.click(deleteButton());

    expect(within(sureQuestion()).getByText(/cannot be undone/i)).toBeInTheDocument();
    expect(yes()).toBeEnabled();
    expect(requests).toHaveLength(0);
  });

  it('puts the cursor on "Keep event", the safe answer, and takes the Delete button away', async () => {
    const { user } = show();

    await user.click(deleteButton());

    expect(keep()).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Delete Jazz Night' })).not.toBeInTheDocument();
  });

  it('"Keep event" and Escape go back, send nothing, and give the cursor back to Delete', async () => {
    const { requests } = trackRequests();
    const { user, onDeleted } = show();

    await user.click(deleteButton());
    await user.click(keep());
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(deleteButton()).toHaveFocus();

    await user.click(deleteButton());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(deleteButton()).toHaveFocus();

    expect(requests).toHaveLength(0);
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe('AdminEventRow: deleting', () => {
  it('sends one DELETE for this event with the token, and tells the page it is gone', async () => {
    const event = upcoming();
    server.use(acceptDelete());
    const { requests } = trackRequests();
    const { user, onDeleted, onRefused } = show(event);

    await deleteIt(user);
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));

    expect(requests).toHaveLength(1);
    expect(requests[0]!.method).toBe('DELETE');
    expect(requests[0]!.url.pathname).toBe(`/api/events/${event.id}`);
    expect(requests[0]!.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(onDeleted).toHaveBeenCalledWith(event);
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('is busy while it waits: both answers are off, a second press sends nothing, Escape does nothing', async () => {
    const hold = gate();
    const { requests } = trackRequests();
    server.use(
      http.delete(apiUrl('/events/:id'), async () => {
        await hold.opened;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, onDeleted } = show();

    await deleteIt(user);

    expect(yes()).toBeDisabled();
    expect(yes()).toHaveAttribute('aria-busy', 'true');
    expect(keep()).toBeDisabled();
    await user.click(yes());
    await user.keyboard('{Escape}');
    expect(screen.getByRole('group')).toBeInTheDocument();

    hold.open();
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(requests).toHaveLength(1);
  });
});

describe('AdminEventRow: when the server refuses', () => {
  it('"has bookings": says so in the server\'s words under the row, closes the question, and puts the cursor on Delete', async () => {
    server.use(refuse('delete', ADMIN_ERRORS.hasBookings));
    const { user, onDeleted, onRefused } = show();

    await deleteIt(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ADMIN_ERRORS.hasBookings.message);
    // A second table row directly under the event's own, spanning the table.
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContainElement(alert);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(deleteButton()).toHaveFocus();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('takes the message away when it is tried again and succeeds', async () => {
    const event = upcoming();
    server.use(refuse('delete', ADMIN_ERRORS.hasBookings));
    const { user, onDeleted } = show(event);
    await deleteIt(user);
    await screen.findByRole('alert');

    server.use(acceptDelete());
    await deleteIt(user);

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("hands the page the server's words when the event is already gone, and shows no message of its own", async () => {
    server.use(refuse('delete', ADMIN_ERRORS.notFound));
    const { user, onRefused, onDeleted } = show();

    await deleteIt(user);

    await waitFor(() => expect(onRefused).toHaveBeenCalledWith(ADMIN_ERRORS.notFound.message));
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    [
      'a server error',
      () => failure(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.'),
      'Something went wrong. Please try again later.',
    ],
    [
      'a dropped connection',
      () => HttpResponse.error(),
      'Could not reach the server. Check your connection and try again.',
    ],
  ])('after %s, says so under the row and can be tried again', async (_name, respond, message) => {
    server.use(http.delete(apiUrl('/events/:id'), respond));
    const { user, onDeleted, onRefused } = show();

    await deleteIt(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(onRefused).not.toHaveBeenCalled();
    expect(deleteButton()).toHaveFocus();
  });
});
