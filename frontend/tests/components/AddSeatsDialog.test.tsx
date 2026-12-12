import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { AddSeatsDialog } from '../../src/components/admin/AddSeatsDialog';
import { ADMIN_ERRORS, FORM_MESSAGES } from '../msw/adminCopy';
import { acceptAddSeats, eventNamed, refuse } from '../msw/adminHandlers';
import { apiUrl, failure } from '../msw/handlers';
import { server, trackRequests } from '../msw/server';
import { gate } from '../utils/gate';
import { seedSession } from '../utils/session';

const event = eventNamed('Jazz Night', { totalSeats: 500, seatsAvailable: 358 });

function open() {
  seedSession({ token: 'admin-token' });
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const onRefused = vi.fn();
  const user = userEvent.setup();
  render(
    <>
      <main data-testid="page">
        <button>Behind</button>
      </main>
      <AddSeatsDialog event={event} onClose={onClose} onSaved={onSaved} onRefused={onRefused} />
    </>,
  );
  return { user, onClose, onSaved, onRefused };
}

const seats = () => screen.getByLabelText('Seats to add');
const submit = () => screen.getByRole('button', { name: 'Add seats' });
const cancel = () => screen.getByRole('button', { name: 'Cancel' });

describe('AddSeatsDialog', () => {
  it('opens as a modal named "Add seats", with the cursor on its title', () => {
    open();

    const dialog = screen.getByRole('dialog', { name: 'Add seats' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Add seats' })).toHaveFocus();
    // The dialog hides what sits beside it in the body, which is the container the page is in.
    expect(screen.getByTestId('page').parentElement).toHaveAttribute('aria-hidden', 'true');
  });

  it('says which event, and how many seats it has now', () => {
    open();

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Jazz Night')).toBeInTheDocument();
    expect(within(dialog).getByText('358 of 500 seats left')).toBeInTheDocument();
    expect(seats()).toHaveValue('');
  });

  it.each([
    ['', FORM_MESSAGES.addWhole.message],
    ['abc', FORM_MESSAGES.addWhole.message],
    ['2.5', FORM_MESSAGES.addWhole.message],
    ['0', FORM_MESSAGES.addAtLeastOne.message],
    ['100001', FORM_MESSAGES.addMost.message],
  ])(
    '"%s" is refused beside the field, nothing is sent, and the cursor goes to it: %s',
    async (text, message) => {
      const { requests } = trackRequests();
      const { user, onSaved } = open();
      if (text) await user.type(seats(), text);

      await user.click(submit());

      expect(seats()).toHaveAttribute('aria-invalid', 'true');
      expect(seats()).toHaveAccessibleDescription(expect.stringContaining(message));
      expect(seats()).toHaveFocus();
      expect(requests).toHaveLength(0);
      expect(onSaved).not.toHaveBeenCalled();
    },
  );

  it('sends only the number of seats, and hands back the event with its new counts', async () => {
    server.use(acceptAddSeats(event));
    const { requests } = trackRequests();
    const { user, onSaved, onClose } = open();
    await user.type(seats(), ' 50 ');

    await user.click(submit());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    expect(requests).toHaveLength(1);
    expect(requests[0]!.method).toBe('POST');
    expect(requests[0]!.url.pathname).toBe(`/api/events/${event.id}/add-seats`);
    expect(requests[0]!.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(JSON.parse(await requests[0]!.body())).toEqual({ seats: 50 });
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ id: event.id, totalSeats: 550, seatsAvailable: 408 }),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is busy while it waits: both buttons are off, Escape does nothing, and one request is sent', async () => {
    const hold = gate();
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/events/:id/add-seats'), async () => {
        await hold.opened;
        return HttpResponse.json({ data: event });
      }),
    );
    const { user, onSaved, onClose } = open();
    await user.type(seats(), '5');

    await user.click(submit());

    expect(submit()).toBeDisabled();
    expect(submit()).toHaveAttribute('aria-busy', 'true');
    expect(cancel()).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    hold.open();
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(requests).toHaveLength(1);
  });

  it("shows the seat limit beside the field, in the server's words, and keeps the number typed", async () => {
    server.use(refuse('addSeats', ADMIN_ERRORS.seatLimit));
    const { user, onRefused, onSaved } = open();
    await user.type(seats(), '20');

    await user.click(submit());

    await waitFor(() =>
      expect(seats()).toHaveAccessibleDescription(
        expect.stringContaining(ADMIN_ERRORS.seatLimit.message),
      ),
    );
    expect(seats()).toHaveValue('20');
    expect(seats()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onRefused).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(submit()).toBeEnabled();
  });

  it.each([
    ['the event has started', ADMIN_ERRORS.eventStarted],
    ['the event is gone', ADMIN_ERRORS.notFound],
  ])("hands the page the server's own words when %s", async (_name, refusal) => {
    server.use(refuse('addSeats', refusal));
    const { user, onRefused, onSaved } = open();
    await user.type(seats(), '5');

    await user.click(submit());

    await waitFor(() => expect(onRefused).toHaveBeenCalledWith(refusal.message));
    expect(onSaved).not.toHaveBeenCalled();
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
  ])(
    'after %s, says so above the buttons and can be sent again',
    async (_name, respond, message) => {
      server.use(http.post(apiUrl('/events/:id/add-seats'), respond));
      const { user, onSaved } = open();
      await user.type(seats(), '5');

      await user.click(submit());

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(seats()).toHaveValue('5');
      expect(submit()).toHaveFocus();

      server.use(acceptAddSeats(event));
      await user.click(submit());

      await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it('"Cancel" and Escape ask the page to close it, and send nothing', async () => {
    const { requests } = trackRequests();
    const { user, onClose } = open();

    await user.click(cancel());
    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(2);
    expect(requests).toHaveLength(0);
  });
});
