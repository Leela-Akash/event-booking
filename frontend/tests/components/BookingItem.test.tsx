import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { BookingItem } from '../../src/components/booking/BookingItem';
import type { Booking } from '../../src/services/types';
import { DAY_MS, NOW } from '../msw/factories';
import { acceptCancels, bookingAt, cancelled, ref } from '../msw/bookingsHandlers';
import { CANCEL_ERRORS } from '../msw/cancelCopy';
import { apiUrl, failure } from '../msw/handlers';
import { server, trackRequests } from '../msw/server';
import { gate } from '../utils/gate';
import { seedSession } from '../utils/session';

// The real QR is a picture; the ticket only needs to be found.
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} />,
}));

const upcoming = () =>
  bookingAt('Jazz Night', 3 * DAY_MS, { bookingReference: ref(1), tickets: 2 });

function show(booking: Booking = upcoming()) {
  seedSession({ token: 'mine-token' });
  const onCancelled = vi.fn();
  const onRefused = vi.fn();
  const user = userEvent.setup();
  const ui = (current: Booking) => (
    <BookingItem booking={current} onCancelled={onCancelled} onRefused={onRefused} />
  );
  const view = render(ui(booking));
  return { user, onCancelled, onRefused, rerender: (next: Booking) => view.rerender(ui(next)) };
}

type Shown = ReturnType<typeof show>;

const cancelButton = () => screen.getByRole('button', { name: `Cancel booking ${ref(1)}` });
const keep = () => screen.getByRole('button', { name: 'Keep booking' });
const yes = () => screen.getByRole('button', { name: 'Yes, cancel booking' });
const question = (tickets: string, name = 'Jazz Night') =>
  screen.getByRole('group', { name: `Cancel ${tickets} for ${name}?` });

/** Opens the "are you sure" panel and answers yes. */
async function cancelIt(user: Shown['user']) {
  await user.click(cancelButton());
  await user.click(yes());
}

describe('BookingItem: what it shows', () => {
  it('shows the booking as a ticket', () => {
    show();

    expect(
      screen.getByRole('article', { name: `Ticket ${ref(1)}, confirmed` }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Jazz Night' })).toBeInTheDocument();
  });

  it('has the copy button the ticket has, so a reference can be taken from here too', () => {
    show();

    expect(screen.getByRole('button', { name: 'Copy booking reference' })).toBeInTheDocument();
  });

  it('offers to cancel a confirmed booking whose event is ahead, naming the booking', () => {
    show();

    expect(cancelButton()).toBeEnabled();
    expect(cancelButton()).toHaveTextContent('Cancel booking');
  });

  it('offers nothing for a booking that is already cancelled, and shows its ticket as void', () => {
    show(cancelled(upcoming()));

    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();
    expect(
      screen.getByRole('article', { name: `Ticket ${ref(1)}, cancelled` }),
    ).toBeInTheDocument();
  });

  it('offers nothing once the event has started, and not at the instant it starts', () => {
    const { rerender } = show(bookingAt('Jazz Night', -1, { bookingReference: ref(1) }));
    // The ticket is there, so an empty render cannot pass, and there is nothing to press.
    expect(
      screen.getByRole('article', { name: `Ticket ${ref(1)}, confirmed` }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();

    rerender(bookingAt('Jazz Night', 0, { bookingReference: ref(1) }));
    expect(
      screen.getByRole('article', { name: `Ticket ${ref(1)}, confirmed` }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();
  });

  it('takes the offer back when the event starts while the page is open', async () => {
    show(bookingAt('Jazz Night', 2_000, { bookingReference: ref(1) }));
    expect(cancelButton()).toBeInTheDocument();

    vi.setSystemTime(new Date(NOW.getTime() + 3_000));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument(),
    );
  });
});

describe('BookingItem: asking to be sure', () => {
  it('asks first, in words, how many tickets and for what, and sends nothing yet', async () => {
    const { requests } = trackRequests();
    const { user } = show();

    await user.click(cancelButton());

    const panel = question('2 tickets');
    expect(within(panel).getByText(/seats go back on sale/i)).toBeInTheDocument();
    expect(within(panel).getByText(/cannot be undone/i)).toBeInTheDocument();
    expect(yes()).toBeEnabled();
    expect(requests).toHaveLength(0);
  });

  it('says "1 ticket" for one', async () => {
    const { user } = show(
      bookingAt('Jazz Night', DAY_MS, { bookingReference: ref(1), tickets: 1 }),
    );

    await user.click(cancelButton());

    expect(question('1 ticket')).toBeInTheDocument();
  });

  it('puts the cursor on "Keep booking", the safe answer, and takes the first button away', async () => {
    const { user } = show();

    await user.click(cancelButton());

    expect(keep()).toHaveFocus();
    expect(
      screen.queryByRole('button', { name: `Cancel booking ${ref(1)}` }),
    ).not.toBeInTheDocument();
  });

  it('"Keep booking" goes back, sends nothing, and gives the cursor back to the first button', async () => {
    const { requests } = trackRequests();
    const { user, onCancelled } = show();
    await user.click(cancelButton());

    await user.click(keep());

    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(cancelButton()).toHaveFocus();
    expect(requests).toHaveLength(0);
    expect(onCancelled).not.toHaveBeenCalled();
  });

  it('Escape does the same as "Keep booking"', async () => {
    const { user } = show();
    await user.click(cancelButton());

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(cancelButton()).toHaveFocus();
  });
});

describe('BookingItem: cancelling', () => {
  it('sends one request for this booking with the token, and tells the page what came back', async () => {
    const booking = upcoming();
    server.use(acceptCancels(booking));
    const { requests } = trackRequests();
    const { user, onCancelled, onRefused } = show(booking);

    await cancelIt(user);
    await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));

    expect(requests).toHaveLength(1);
    expect(requests[0]!.method).toBe('POST');
    expect(requests[0]!.url.pathname).toBe(`/api/bookings/${booking.id}/cancel`);
    expect(requests[0]!.headers.get('Authorization')).toBe('Bearer mine-token');
    expect(onCancelled).toHaveBeenCalledWith(
      expect.objectContaining({ id: booking.id, status: 'CANCELLED' }),
    );
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('is busy while it waits: both answers are off and a second press sends nothing', async () => {
    const booking = upcoming();
    const hold = gate();
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/bookings/:id/cancel'), async () => {
        await hold.opened;
        return HttpResponse.json({ data: cancelled(booking) });
      }),
    );
    const { user, onCancelled } = show(booking);

    await cancelIt(user);

    expect(yes()).toBeDisabled();
    expect(yes()).toHaveAttribute('aria-busy', 'true');
    expect(keep()).toBeDisabled();
    await user.click(yes());
    await user.keyboard('{Escape}');
    expect(screen.getByRole('group')).toBeInTheDocument();

    hold.open();
    await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));
    expect(requests).toHaveLength(1);
  });

  it('shows a cancelled ticket and no button once the page hands it the cancelled booking', async () => {
    const booking = upcoming();
    server.use(acceptCancels(booking));
    const { user, onCancelled, rerender } = show(booking);
    await cancelIt(user);
    await waitFor(() => expect(onCancelled).toHaveBeenCalled());

    rerender(cancelled(booking));

    expect(
      screen.getByRole('article', { name: `Ticket ${ref(1)}, cancelled` }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });
});

describe('BookingItem: when the server refuses', () => {
  it.each([
    ['it is already cancelled', CANCEL_ERRORS.alreadyCancelled],
    ['the event has started', CANCEL_ERRORS.eventStarted],
    ['there is no such booking', CANCEL_ERRORS.notFound],
  ])(
    "hands the page the server's own words when %s, and closes the question",
    async (_name, refusal) => {
      server.use(
        http.post(apiUrl('/bookings/:id/cancel'), () =>
          failure(refusal.status, refusal.code, refusal.message),
        ),
      );
      const { user, onRefused, onCancelled } = show();

      await cancelIt(user);

      await waitFor(() => expect(onRefused).toHaveBeenCalledTimes(1));
      expect(onRefused).toHaveBeenCalledWith(refusal.message);
      expect(onCancelled).not.toHaveBeenCalled();
      expect(screen.queryByRole('group')).not.toBeInTheDocument();
      // The page tells the reader what happened and looks again; the item does not say it twice.
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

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
  ])(
    'after %s, says so beside the ticket, is not a refusal, and can be tried again',
    async (_name, respond, message) => {
      const booking = upcoming();
      server.use(http.post(apiUrl('/bookings/:id/cancel'), respond));
      const { user, onRefused, onCancelled } = show(booking);

      await cancelIt(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(onRefused).not.toHaveBeenCalled();
      expect(onCancelled).not.toHaveBeenCalled();
      expect(screen.queryByRole('group')).not.toBeInTheDocument();
      expect(cancelButton()).toHaveFocus();

      server.use(acceptCancels(booking));
      await cancelIt(user);

      await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );
});
