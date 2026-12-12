import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, vi } from 'vitest';
import { BookingDialog } from '../../src/components/booking/BookingDialog';
import type { ApiEvent } from '../../src/services/types';
import { BOOKING_ERRORS, insufficientSeats } from '../msw/bookingCopy';
import { acceptBookings, bookingFor, refuseBookings } from '../msw/bookingHandlers';
import { afterNow, DAY_MS, makeEvent, NOW } from '../msw/factories';
import { apiUrl, failure } from '../msw/handlers';
import { server, trackRequests } from '../msw/server';
import { gate } from '../utils/gate';
import { seedSession } from '../utils/session';

// The real QR is a picture; the ticket inside the dialog only needs to be found.
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} />,
}));

const HOUR = 3_600_000;
const MINUTE = 60_000;
// 19 Dec 2026, 7:30 PM in India.
const SHOW_TIME = '2026-12-19T14:00:00.000Z';

const dialog = () => screen.getByRole('dialog');
const more = () => screen.getByRole('button', { name: 'More tickets' });
const fewer = () => screen.getByRole('button', { name: 'Fewer tickets' });
const confirm = () => screen.getByRole('button', { name: 'Confirm booking' });
const cancel = () => screen.getByRole('button', { name: 'Cancel' });
const count = () => screen.getByRole('status', { name: 'Tickets' });
const total = () => screen.getByRole('status', { name: 'Total' });

/** Opens the dialog on an event, signed in. `rerender` hands it a newer copy of the event, as the page does. */
function open(event: ApiEvent = makeEvent()) {
  seedSession({ token: 'book-token' });
  const onClose = vi.fn();
  const onBooked = vi.fn();
  const onRefused = vi.fn();
  const user = userEvent.setup();
  const ui = (current: ApiEvent) => (
    <BookingDialog event={current} onClose={onClose} onBooked={onBooked} onRefused={onRefused} />
  );
  const view = render(ui(event));
  return {
    user,
    onClose,
    onBooked,
    onRefused,
    rerender: (next: ApiEvent) => view.rerender(ui(next)),
  };
}

type Opened = ReturnType<typeof open>;

/** Presses "More tickets" until the count is what the test wants. */
async function chooseTickets(user: Opened['user'], wanted: number) {
  for (let have = Number(count().textContent); have < wanted; have += 1) {
    await user.click(more());
  }
}

describe('BookingDialog: what it shows', () => {
  it('is a modal dialog named for the event, with the same words as its heading', () => {
    open(makeEvent({ name: 'Jazz Night' }));

    expect(screen.getByRole('dialog', { name: 'Book tickets for Jazz Night' })).toHaveAttribute(
      'aria-modal',
      'true',
    );
    expect(
      within(dialog()).getByRole('heading', { level: 2, name: 'Book tickets for Jazz Night' }),
    ).toBeInTheDocument();
  });

  it('shows the venue, the date, and the time with its zone', () => {
    open(makeEvent({ startsAt: SHOW_TIME }));

    expect(within(dialog()).getByText('Jio World Garden, Mumbai')).toBeInTheDocument();
    expect(within(dialog()).getByText('Sat, 19 Dec 2026')).toBeInTheDocument();
    expect(within(dialog()).getByText('7:30 PM IST')).toBeInTheDocument();
  });

  it('shows the price of one ticket and the seats left', () => {
    open(makeEvent({ ticketPriceInPaise: 149_900, totalSeats: 500, seatsAvailable: 358 }));

    expect(within(dialog()).getByText('Per ticket')).toBeInTheDocument();
    // Twice: this price and, at one ticket, the total.
    expect(within(dialog()).getAllByText('₹1,499').length).toBeGreaterThan(0);
    expect(within(dialog()).getByText('358 of 500 seats left')).toBeInTheDocument();
  });

  it('counts down to the start in the long style a dialog uses', () => {
    open(makeEvent({ startsAt: afterNow(4 * DAY_MS + 3 * HOUR + 10 * MINUTE) }));

    expect(within(dialog()).getByText('Starts in')).toBeInTheDocument();
    expect(within(dialog()).getByText('4 days 3 hours')).toBeInTheDocument();
  });
});

describe('BookingDialog: choosing how many', () => {
  it('starts at one ticket, and the total is one ticket', () => {
    open(makeEvent({ ticketPriceInPaise: 149_900 }));

    expect(count()).toHaveTextContent('1');
    expect(total()).toHaveTextContent('₹1,499');
  });

  it('adds and removes tickets, and the total follows at once', async () => {
    const { user } = open(makeEvent({ ticketPriceInPaise: 149_900 }));

    await user.click(more());
    await user.click(more());
    expect(count()).toHaveTextContent('3');
    expect(total()).toHaveTextContent('₹4,497');

    await user.click(fewer());
    expect(count()).toHaveTextContent('2');
    expect(total()).toHaveTextContent('₹2,998');
  });

  it('shows the paise of a total that has them', async () => {
    const { user } = open(makeEvent({ ticketPriceInPaise: 79_950 }));

    await chooseTickets(user, 3);

    expect(total()).toHaveTextContent('₹2,398.50');
  });

  it('says "Free" for a free event, and still lets you book it', async () => {
    const event = makeEvent({ ticketPriceInPaise: 0 });
    server.use(acceptBookings(event));
    const { user, onBooked } = open(event);

    expect(total()).toHaveTextContent('Free');
    await user.click(confirm());

    await waitFor(() => expect(onBooked).toHaveBeenCalledTimes(1));
  });

  it('cannot go below one ticket', async () => {
    const { user } = open();

    expect(fewer()).toHaveAttribute('aria-disabled', 'true');
    await user.click(fewer());

    expect(count()).toHaveTextContent('1');
  });

  it('cannot go above ten tickets when there are plenty of seats, and says why', async () => {
    const { user } = open(makeEvent({ seatsAvailable: 500 }));

    await chooseTickets(user, 9);
    expect(more()).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText('You can book at most 10 tickets at once')).not.toBeInTheDocument();

    await user.click(more());
    expect(count()).toHaveTextContent('10');
    expect(more()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('You can book at most 10 tickets at once')).toBeInTheDocument();
    expect(more()).toHaveAccessibleDescription('You can book at most 10 tickets at once');

    await user.click(more());
    expect(count()).toHaveTextContent('10');
  });

  it('with exactly ten seats left, the cap is the reason it stops', async () => {
    const { user } = open(makeEvent({ totalSeats: 500, seatsAvailable: 10 }));

    await chooseTickets(user, 10);

    expect(screen.getByText('You can book at most 10 tickets at once')).toBeInTheDocument();
  });

  it('cannot go above the seats left when fewer than ten are, and says so', async () => {
    const { user } = open(makeEvent({ totalSeats: 500, seatsAvailable: 4 }));

    await chooseTickets(user, 3);
    expect(screen.queryByText('Only 4 seats left')).not.toBeInTheDocument();

    await user.click(more());
    expect(count()).toHaveTextContent('4');
    expect(more()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Only 4 seats left')).toBeInTheDocument();
    expect(more()).toHaveAccessibleDescription('Only 4 seats left');
  });

  it('with one seat left, there is nothing to choose: one ticket, both buttons off', () => {
    open(makeEvent({ totalSeats: 500, seatsAvailable: 1 }));

    expect(count()).toHaveTextContent('1');
    expect(more()).toHaveAttribute('aria-disabled', 'true');
    expect(fewer()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Only 1 seat left')).toBeInTheDocument();
    expect(confirm()).toBeEnabled();
  });

  it('keeps the cursor on a button that has just reached its limit', async () => {
    const { user } = open(makeEvent({ totalSeats: 500, seatsAvailable: 2 }));

    await user.click(more());

    expect(more()).toHaveAttribute('aria-disabled', 'true');
    expect(more()).toHaveFocus();
  });
});

describe('BookingDialog: confirming', () => {
  it('sends one request with the token and exactly the number chosen', async () => {
    const event = makeEvent();
    server.use(acceptBookings(event));
    const { requests } = trackRequests();
    const { user, onBooked } = open(event);

    await chooseTickets(user, 3);
    await user.click(confirm());
    await waitFor(() => expect(onBooked).toHaveBeenCalledTimes(1));

    expect(requests).toHaveLength(1);
    const [request] = requests;
    expect(request!.method).toBe('POST');
    expect(request!.url.pathname).toBe(`/api/events/${event.id}/book`);
    expect(request!.headers.get('Authorization')).toBe('Bearer book-token');
    expect(JSON.parse(await request!.body())).toEqual({ tickets: 3 });
  });

  it('is busy while it waits: nothing can be changed, closed or sent twice', async () => {
    const event = makeEvent();
    const hold = gate();
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl(`/events/${event.id}/book`), async () => {
        await hold.opened;
        return HttpResponse.json({ data: bookingFor(event, 1) }, { status: 201 });
      }),
    );
    const { user, onClose } = open(event);

    await user.click(confirm());

    expect(confirm()).toBeDisabled();
    expect(confirm()).toHaveAttribute('aria-busy', 'true');
    expect(more()).toHaveAttribute('aria-disabled', 'true');
    expect(fewer()).toHaveAttribute('aria-disabled', 'true');
    expect(cancel()).toBeDisabled();

    await user.click(confirm());
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    hold.open();
    await screen.findByRole('heading', { name: 'Booking confirmed' });
    expect(requests).toHaveLength(1);
  });

  it('on success shows the ticket for the booking the server made, and tells the page once', async () => {
    const event = makeEvent();
    server.use(acceptBookings(event));
    const { user, onBooked, onRefused } = open(event);

    await chooseTickets(user, 2);
    await user.click(confirm());

    const heading = await screen.findByRole('heading', { level: 2, name: 'Booking confirmed' });
    expect(screen.getByRole('dialog', { name: 'Booking confirmed' })).toBeInTheDocument();
    const ticket = within(dialog()).getByRole('article', {
      name: 'Ticket EB-7K3QX9M2D4VHT8WA, confirmed',
    });
    expect(within(ticket).getByText('2 tickets')).toBeInTheDocument();
    expect(within(ticket).getByTestId('qr')).toHaveAttribute('data-value', 'EB-7K3QX9M2D4VHT8WA');
    expect(onBooked).toHaveBeenCalledTimes(1);
    expect(onBooked).toHaveBeenCalledWith(expect.objectContaining({ tickets: 2 }));
    expect(onRefused).not.toHaveBeenCalled();
    // The pressed button is gone, so the cursor is put where the news is, not left on the page.
    expect(heading).toHaveFocus();
  });

  it('shows the price the server booked at, not the price the card showed', async () => {
    const event = makeEvent({ ticketPriceInPaise: 149_900 });
    server.use(acceptBookings(event, { unitPriceInPaise: 150_000, totalPriceInPaise: 300_000 }));
    const { user } = open(event);

    await chooseTickets(user, 2);
    await user.click(confirm());

    const ticket = await screen.findByRole('article');
    expect(within(ticket).getByText('₹3,000')).toBeInTheDocument();
    expect(within(ticket).queryByText('₹2,998')).not.toBeInTheDocument();
  });

  it('replaces the form with the ticket, and "Done" closes the dialog', async () => {
    const event = makeEvent();
    server.use(acceptBookings(event));
    const { user, onClose } = open(event);

    await user.click(confirm());
    await screen.findByRole('article');

    expect(screen.queryByRole('button', { name: 'Confirm booking' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More tickets' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('BookingDialog: when the server says no', () => {
  it('says what the server said, keeps the form, and tells the page to look again', async () => {
    const event = makeEvent({ seatsAvailable: 8 });
    const refusal = insufficientSeats(1, 3);
    server.use(refuseBookings(event, refusal));
    const { user, onBooked, onRefused } = open(event);

    await chooseTickets(user, 3);
    await user.click(confirm());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only 1 seat(s) remaining, but 3 requested',
    );
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(onBooked).not.toHaveBeenCalled();
    expect(confirm()).toBeEnabled();
    expect(count()).toHaveTextContent('3');
    // The button that was pressed was disabled for a moment; the cursor must not fall out of the dialog.
    expect(dialog()).toContainElement(document.activeElement as HTMLElement);
  });

  it('brings the number down to what is left when the page passes the newer event, and can then book', async () => {
    const event = makeEvent({ seatsAvailable: 8, totalSeats: 500 });
    server.use(refuseBookings(event, insufficientSeats(1, 3)));
    const { user, rerender, onBooked } = open(event);
    await chooseTickets(user, 3);
    await user.click(confirm());
    await screen.findByRole('alert');

    rerender({ ...event, seatsAvailable: 1 });

    expect(count()).toHaveTextContent('1');
    expect(more()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Only 1 seat left')).toBeInTheDocument();
    expect(total()).toHaveTextContent('₹1,499');
    // The message stays until the next try, so it is not read once and lost.
    expect(screen.getByRole('alert')).toHaveTextContent('Only 1 seat(s) remaining');

    server.use(acceptBookings(event));
    await user.click(confirm());
    await waitFor(() => expect(onBooked).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('on "sold out" closes the booking: no choosing, a disabled "Sold out", and the server\'s words', async () => {
    const event = makeEvent({ seatsAvailable: 2 });
    server.use(refuseBookings(event, BOOKING_ERRORS.eventSoldOut));
    const { user, onRefused } = open(event);

    await user.click(confirm());

    expect(await screen.findByRole('alert')).toHaveTextContent('This event is sold out');
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'More tickets' })).not.toBeInTheDocument();
    expect(within(dialog()).getByText('No seats left')).toBeInTheDocument();
    expect(dialog()).toContainElement(document.activeElement as HTMLElement);
  });

  it('on "already started" closes the booking: a disabled "Event started", and the server\'s words', async () => {
    const event = makeEvent();
    server.use(refuseBookings(event, BOOKING_ERRORS.eventStarted));
    const { user, onRefused } = open(event);

    await user.click(confirm());

    expect(await screen.findByRole('alert')).toHaveTextContent('This event has already started');
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Event started' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'More tickets' })).not.toBeInTheDocument();
    expect(within(dialog()).getByText('Booking closed')).toBeInTheDocument();
  });

  it('when the event is gone, says so, closes the booking and tells the page', async () => {
    const event = makeEvent();
    server.use(refuseBookings(event, BOOKING_ERRORS.eventNotFound));
    const { user, onRefused } = open(event);

    await user.click(confirm());

    expect(await screen.findByRole('alert')).toHaveTextContent('Event not found');
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Unavailable' })).toBeDisabled();
  });

  it('shows the field message of a validation error, not the general "validation failed"', async () => {
    const event = makeEvent();
    server.use(
      refuseBookings(event, BOOKING_ERRORS.tooMany, [
        { field: BOOKING_ERRORS.tooMany.field, message: BOOKING_ERRORS.tooMany.detail },
      ]),
    );
    const { user, onRefused } = open(event);

    await user.click(confirm());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('You can book at most 10 tickets at once');
    expect(alert).not.toHaveTextContent('Request validation failed');
    expect(onRefused).not.toHaveBeenCalled();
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
  ])(
    'after %s, keeps the choice, does not call it a refusal, and a second try works',
    async (_name, respond, message) => {
      const event = makeEvent();
      server.use(http.post(apiUrl(`/events/${event.id}/book`), respond));
      const { user, onRefused, onBooked } = open(event);
      await chooseTickets(user, 3);

      await user.click(confirm());

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(onRefused).not.toHaveBeenCalled();
      expect(count()).toHaveTextContent('3');
      expect(confirm()).toBeEnabled();

      server.use(acceptBookings(event));
      await user.click(confirm());

      await screen.findByRole('heading', { name: 'Booking confirmed' });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(onBooked).toHaveBeenCalledWith(expect.objectContaining({ tickets: 3 }));
    },
  );
});

describe('BookingDialog: an event that cannot be booked when it opens', () => {
  it('sold out: no choosing, "No seats left" and a disabled "Sold out", with nothing sent', async () => {
    const { requests } = trackRequests();
    const { user } = open(makeEvent({ totalSeats: 500, seatsAvailable: 0 }));

    expect(within(dialog()).getByText('No seats left')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More tickets' })).not.toBeInTheDocument();
    const closed = screen.getByRole('button', { name: 'Sold out' });
    expect(closed).toBeDisabled();
    await user.click(closed);
    expect(requests).toHaveLength(0);
  });

  it('already started: "Booking closed" and a disabled "Event started"', () => {
    open(makeEvent({ startsAt: afterNow(-MINUTE) }));

    expect(within(dialog()).getByText('Booking closed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Event started' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'More tickets' })).not.toBeInTheDocument();
  });

  it('can still be left', async () => {
    const { user, onClose } = open(makeEvent({ seatsAvailable: 0 }));

    await user.click(cancel());

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('BookingDialog: time passing while it is open', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('closes the booking at the moment the event starts, without a reload', () => {
    open(makeEvent({ startsAt: afterNow(10_000) }));
    expect(confirm()).toBeEnabled();
    expect(within(dialog()).getByText('Starting soon')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(screen.getByRole('button', { name: 'Event started' })).toBeDisabled();
    expect(within(dialog()).getByText('Booking closed')).toBeInTheDocument();
    expect(screen.queryByText('Starts in')).not.toBeInTheDocument();
  });

  it('counts down in the long style as minutes go by', () => {
    open(makeEvent({ startsAt: afterNow(3 * HOUR + 5 * MINUTE) }));
    expect(within(dialog()).getByText('3 hours 5 minutes')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5 * MINUTE);
    });

    expect(within(dialog()).getByText('3 hours')).toBeInTheDocument();
  });
});

describe('BookingDialog: closing, focus and the keyboard', () => {
  it('moves the cursor into the dialog when it opens', () => {
    open();

    expect(dialog()).toContainElement(document.activeElement as HTMLElement);
    expect(document.body).not.toHaveFocus();
  });

  it('closes with Cancel and with Escape', async () => {
    const { user, onClose } = open();

    await user.click(cancel());
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('closes with Escape after the booking too, because the ticket is saved either way', async () => {
    const event = makeEvent();
    server.use(acceptBookings(event));
    const { user, onClose } = open(event);
    await user.click(confirm());
    await screen.findByRole('article');

    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps Tab and Shift+Tab inside the dialog, wrapping from the last control to the first', async () => {
    const { user } = open();

    for (let press = 0; press < 8; press += 1) {
      await user.tab();
      expect(dialog()).toContainElement(document.activeElement as HTMLElement);
    }
    for (let press = 0; press < 8; press += 1) {
      await user.tab({ shift: true });
      expect(dialog()).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it('can be driven from the keyboard alone: Enter on "More tickets" adds one', async () => {
    const { user } = open();
    more().focus();

    await user.keyboard('{Enter}');

    expect(count()).toHaveTextContent('2');
  });
});
