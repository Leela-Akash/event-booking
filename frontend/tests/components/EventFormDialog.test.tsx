import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { EventFormDialog } from '../../src/components/admin/EventFormDialog';
import { CATEGORY_STYLE } from '../../src/lib/categories';
import { EVENT_CATEGORIES, type ApiEvent } from '../../src/services/types';
import { ADMIN_ERRORS, FORM_MESSAGES } from '../msw/adminCopy';
import {
  acceptCreate,
  acceptUpdate,
  eventNamed,
  refuse,
  VALIDATION_FAILED,
} from '../msw/adminHandlers';
import { afterNow, DAY_MS, makeEvent } from '../msw/factories';
import { apiUrl, failure } from '../msw/handlers';
import { server, trackRequests } from '../msw/server';
import { gate } from '../utils/gate';
import { seedSession } from '../utils/session';

function open(event?: ApiEvent) {
  seedSession({ token: 'admin-token' });
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const onRefused = vi.fn();
  const user = userEvent.setup();
  const view = render(
    <>
      <main data-testid="page">
        <button>Behind</button>
      </main>
      <EventFormDialog event={event} onClose={onClose} onSaved={onSaved} onRefused={onRefused} />
    </>,
  );
  return { user, onClose, onSaved, onRefused, ...view };
}

const field = (label: string) => screen.getByLabelText(label);
const submit = (name = 'Create event') => screen.getByRole('button', { name });
const cancel = () => screen.getByRole('button', { name: 'Cancel' });

/** Fills the form with a good event: every field, as a person would. */
async function fillGood(user: ReturnType<typeof userEvent.setup>) {
  await user.type(field('Code'), ' jazz-01 ');
  await user.type(field('Name'), 'Jazz Night');
  await user.type(field('Venue'), 'Blue Frog, Mumbai');
  await user.selectOptions(field('Category'), 'CONCERT');
  fireEvent.change(field('Starts at'), { target: { value: '2026-12-20T19:30' } });
  await user.type(field('Price (₹)'), '499.50');
  await user.type(field('Total seats'), '40');
}

const GOOD_BODY = {
  code: 'jazz-01',
  name: 'Jazz Night',
  venue: 'Blue Frog, Mumbai',
  category: 'CONCERT',
  startsAt: '2026-12-20T14:00:00.000Z',
  ticketPriceInPaise: 49_950,
  totalSeats: 40,
};

describe('EventFormDialog: creating', () => {
  it('opens as a modal named "New event", with the cursor on its title', () => {
    open();

    const dialog = screen.getByRole('dialog', { name: 'New event' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('heading', { level: 2, name: 'New event' })).toHaveFocus();
  });

  it('has every field, the categories, and no category chosen yet', () => {
    open();

    for (const label of ['Code', 'Name', 'Venue', 'Starts at', 'Price (₹)', 'Total seats']) {
      expect(field(label)).toHaveValue('');
    }
    const options = within(field('Category') as HTMLSelectElement)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual([
      'Choose a category',
      ...EVENT_CATEGORIES.map((category) => CATEGORY_STYLE[category].label),
    ]);
    expect(field('Category')).toHaveValue('');
    expect(field('Starts at')).toHaveAccessibleDescription('Your local time');
    expect(submit()).toBeEnabled();
    expect(cancel()).toBeEnabled();
  });

  it('says what is missing beside each field, sends nothing, and puts the cursor on the first', async () => {
    const { requests } = trackRequests();
    const { user, onSaved } = open();

    await user.click(submit());

    expect(requests).toHaveLength(0);
    expect(onSaved).not.toHaveBeenCalled();
    const expected: Record<string, string> = {
      Code: FORM_MESSAGES.codeRequired.message,
      Name: FORM_MESSAGES.nameRequired.message,
      Venue: FORM_MESSAGES.venueRequired.message,
      Category: 'Choose a category',
      'Starts at': 'Start time is required',
      'Price (₹)': 'Price is required',
      'Total seats': FORM_MESSAGES.seatsWhole.message,
    };
    for (const [label, message] of Object.entries(expected)) {
      expect(field(label)).toHaveAttribute('aria-invalid', 'true');
      expect(field(label)).toHaveAccessibleDescription(expect.stringContaining(message));
    }
    expect(field('Code')).toHaveFocus();
  });

  it('puts the cursor on the first field that is wrong, not always the first field', async () => {
    const { user } = open();
    await fillGood(user);
    await user.clear(field('Venue'));
    await user.clear(field('Price (₹)'));
    await user.type(field('Price (₹)'), 'free');

    await user.click(submit());

    expect(field('Venue')).toHaveFocus();
    expect(field('Price (₹)')).toHaveAccessibleDescription(
      expect.stringContaining('Price must be a number of rupees'),
    );
    expect(field('Code')).not.toHaveAttribute('aria-invalid');
  });

  it("refuses a start that has already passed, in the backend's words, before sending", async () => {
    const { requests } = trackRequests();
    const { user } = open();
    await fillGood(user);
    fireEvent.change(field('Starts at'), { target: { value: '2026-12-10T19:30' } });

    await user.click(submit());

    expect(requests).toHaveLength(0);
    expect(field('Starts at')).toHaveAccessibleDescription(
      expect.stringContaining(FORM_MESSAGES.startsInPast.message),
    );
    expect(field('Starts at')).toHaveFocus();
  });

  it('sends one POST with the event as the server wants it, and hands back what the server made', async () => {
    server.use(acceptCreate());
    const { requests } = trackRequests();
    const { user, onSaved, onClose } = open();
    await fillGood(user);

    await user.click(submit());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    expect(requests).toHaveLength(1);
    expect(requests[0]!.method).toBe('POST');
    expect(requests[0]!.url.pathname).toBe('/api/events');
    expect(requests[0]!.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(JSON.parse(await requests[0]!.body())).toEqual(GOOD_BODY);
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Jazz Night', totalSeats: 40, seatsAvailable: 40 }),
    );
    // Closing is the page's decision, after it has taken the new event in.
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is busy while it waits: nothing can be pressed, Escape does nothing, a second press sends nothing', async () => {
    const hold = gate();
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/events'), async () => {
        await hold.opened;
        return HttpResponse.json({ data: makeEvent() }, { status: 201 });
      }),
    );
    const { user, onSaved, onClose } = open();
    await fillGood(user);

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

  it('shows "code already exists" beside the Code field, in the server\'s words, and keeps what was typed', async () => {
    server.use(refuse('create', ADMIN_ERRORS.codeExists));
    const { user, onSaved } = open();
    await fillGood(user);

    await user.click(submit());

    await waitFor(() =>
      expect(field('Code')).toHaveAccessibleDescription(
        expect.stringContaining(ADMIN_ERRORS.codeExists.message),
      ),
    );
    expect(field('Code')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Code')).toHaveFocus();
    expect(field('Name')).toHaveValue('Jazz Night');
    expect(field('Total seats')).toHaveValue('40');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(submit()).toBeEnabled();
  });

  it("puts the server's per-field messages beside their fields, and the cursor on the first in form order", async () => {
    server.use(
      refuse('create', VALIDATION_FAILED, [
        { field: 'ticketPriceInPaise', message: 'Price cannot be negative' },
        { field: 'startsAt', message: 'Start time must be in the future' },
      ]),
    );
    const { user } = open();
    await fillGood(user);

    await user.click(submit());

    await waitFor(() =>
      expect(field('Starts at')).toHaveAccessibleDescription(
        expect.stringContaining('Start time must be in the future'),
      ),
    );
    expect(field('Price (₹)')).toHaveAccessibleDescription(
      expect.stringContaining('Price cannot be negative'),
    );
    expect(field('Starts at')).toHaveFocus();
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
    'after %s, says so above the buttons, keeps the form, puts the cursor on the button, and can be sent again',
    async (_name, respond, message) => {
      server.use(http.post(apiUrl('/events'), respond));
      const { user, onSaved } = open();
      await fillGood(user);

      await user.click(submit());

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(field('Name')).toHaveValue('Jazz Night');
      expect(submit()).toBeEnabled();
      expect(submit()).toHaveFocus();
      expect(onSaved).not.toHaveBeenCalled();

      server.use(acceptCreate());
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

  it('puts the page behind it out of reach while open, and gives it back after', () => {
    const { unmount } = open();
    // The dialog hides what sits beside it in the body, which is the container the page is in.
    const page = screen.getByTestId('page').parentElement!;

    expect(page).toHaveAttribute('aria-hidden', 'true');
    expect(page).toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('hidden');

    unmount();

    expect(page).not.toHaveAttribute('aria-hidden');
    expect(page).not.toHaveAttribute('inert');
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('keeps Tab inside: after the last button (Cancel) it goes to the first field, and back the other way', async () => {
    const { user } = open();

    cancel().focus();
    await user.tab();
    expect(field('Code')).toHaveFocus();

    await user.tab({ shift: true });
    expect(cancel()).toHaveFocus();
  });
});

describe('EventFormDialog: editing', () => {
  const event = eventNamed('Jazz Night', {
    code: 'JAZZ-01',
    venue: 'Blue Frog, Mumbai',
    category: 'THEATRE',
    startsAt: afterNow(5 * DAY_MS),
    ticketPriceInPaise: 79_950,
    totalSeats: 100,
    seatsAvailable: 40,
  });

  it('opens as "Edit event", filled in from the event, with the start in local time', () => {
    open(event);

    expect(screen.getByRole('dialog', { name: 'Edit event' })).toBeInTheDocument();
    expect(field('Code')).toHaveValue('JAZZ-01');
    expect(field('Name')).toHaveValue('Jazz Night');
    expect(field('Venue')).toHaveValue('Blue Frog, Mumbai');
    expect(field('Category')).toHaveValue('THEATRE');
    expect(field('Starts at')).toHaveValue('2026-12-20T15:30');
    expect(field('Price (₹)')).toHaveValue('799.50');
    expect(submit('Save changes')).toBeInTheDocument();
  });

  it('has no seat field: it says seats are changed with "Add seats"', () => {
    open(event);

    expect(screen.queryByLabelText('Total seats')).not.toBeInTheDocument();
    expect(screen.getByText('Seats are changed with Add seats.')).toBeInTheDocument();
  });

  it('sends a PUT for this event with the six details and no seat counts, and hands back the saved event', async () => {
    server.use(acceptUpdate(event));
    const { requests } = trackRequests();
    const { user, onSaved } = open(event);
    await user.clear(field('Name'));
    await user.type(field('Name'), 'Jazz Night Reloaded');

    await user.click(submit('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    expect(requests).toHaveLength(1);
    expect(requests[0]!.method).toBe('PUT');
    expect(requests[0]!.url.pathname).toBe(`/api/events/${event.id}`);
    expect(JSON.parse(await requests[0]!.body())).toEqual({
      code: 'JAZZ-01',
      name: 'Jazz Night Reloaded',
      venue: 'Blue Frog, Mumbai',
      category: 'THEATRE',
      startsAt: event.startsAt,
      ticketPriceInPaise: 79_950,
    });
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ name: 'Jazz Night Reloaded' }));
  });

  it('with nothing changed, sends nothing and asks the page to close: there is nothing to save', async () => {
    const { requests } = trackRequests();
    const { user, onClose, onSaved } = open(event);

    await user.click(submit('Save changes'));

    expect(requests).toHaveLength(0);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('sends the start exactly as the event has it when the start was not touched, seconds included', async () => {
    // The form shows minutes only; sending its text back would quietly move this start by 30 seconds.
    const precise = { ...event, startsAt: '2026-12-20T10:00:30.123Z' };
    server.use(acceptUpdate(precise));
    const { requests } = trackRequests();
    const { user, onSaved } = open(precise);
    await user.type(field('Venue'), ' Annex');

    await user.click(submit('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    const body = JSON.parse(await requests[0]!.body());
    expect(body.startsAt).toBe('2026-12-20T10:00:30.123Z');
    expect(body.venue).toBe('Blue Frog, Mumbai Annex');
  });

  it('sends the new start as an instant when the start was changed', async () => {
    server.use(acceptUpdate(event));
    const { requests } = trackRequests();
    const { user, onSaved } = open(event);
    fireEvent.change(field('Starts at'), { target: { value: '2026-12-22T19:30' } });

    await user.click(submit('Save changes'));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    expect(JSON.parse(await requests[0]!.body()).startsAt).toBe('2026-12-22T14:00:00.000Z');
  });

  it('still refuses a start the admin changed to a time that has passed, before sending', async () => {
    const { requests } = trackRequests();
    const { user } = open(event);
    fireEvent.change(field('Starts at'), { target: { value: '2026-12-10T19:30' } });

    await user.click(submit('Save changes'));

    expect(requests).toHaveLength(0);
    expect(field('Starts at')).toHaveAccessibleDescription(
      expect.stringContaining(FORM_MESSAGES.startsInPast.message),
    );
    expect(field('Starts at')).toHaveFocus();
  });

  it('does not check a start that was not touched, so no start-time message appears on a field nobody edited', async () => {
    // The event started while the dialog was open: its start is now in the past, and it was not changed.
    server.use(acceptUpdate(event));
    const { requests } = trackRequests();
    const { user } = open({ ...event, startsAt: afterNow(-2 * DAY_MS) });
    await user.type(field('Name'), ' II');

    await user.click(submit('Save changes'));

    expect(field('Starts at')).not.toHaveAttribute('aria-invalid');
    // The server has the last word: the request goes out, and what it says is handled below.
    await waitFor(() => expect(requests).toHaveLength(1));
  });

  it('when the server refuses an untouched start, says the event has started and tells the page, with no field message', async () => {
    server.use(
      refuse('update', VALIDATION_FAILED, [
        { field: 'startsAt', message: FORM_MESSAGES.startsInPast.message },
      ]),
    );
    const { user, onRefused, onSaved } = open({ ...event, startsAt: afterNow(-2 * DAY_MS) });
    await user.type(field('Name'), ' II');

    await user.click(submit('Save changes'));

    await waitFor(() =>
      expect(onRefused).toHaveBeenCalledWith(
        'This event has already started, so it can no longer be edited',
      ),
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(field('Starts at')).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("still shows the server's start-time message beside the field when the admin did change the start", async () => {
    server.use(
      refuse('update', VALIDATION_FAILED, [
        { field: 'startsAt', message: FORM_MESSAGES.startsInPast.message },
      ]),
    );
    const { user, onRefused } = open(event);
    fireEvent.change(field('Starts at'), { target: { value: '2026-12-22T19:30' } });

    await user.click(submit('Save changes'));

    await waitFor(() =>
      expect(field('Starts at')).toHaveAccessibleDescription(
        expect.stringContaining(FORM_MESSAGES.startsInPast.message),
      ),
    );
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('shows "code already exists" beside the Code field when the new code is taken', async () => {
    server.use(refuse('update', ADMIN_ERRORS.codeExists));
    const { user, onRefused } = open(event);
    await user.type(field('Code'), '-2');

    await user.click(submit('Save changes'));

    await waitFor(() =>
      expect(field('Code')).toHaveAccessibleDescription(
        expect.stringContaining(ADMIN_ERRORS.codeExists.message),
      ),
    );
    expect(onRefused).not.toHaveBeenCalled();
  });

  it("tells the page, in the server's words, when the event is gone, and shows no message of its own", async () => {
    server.use(refuse('update', ADMIN_ERRORS.notFound));
    const { user, onSaved, onRefused } = open(event);
    await user.type(field('Name'), ' II');

    await user.click(submit('Save changes'));

    await waitFor(() => expect(onRefused).toHaveBeenCalledWith(ADMIN_ERRORS.notFound.message));
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
