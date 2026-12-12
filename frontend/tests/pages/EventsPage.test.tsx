import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router';
import EventsPage from '../../src/pages/EventsPage';
import { apiUrl, failure } from '../msw/handlers';
import { makeEvent, makePagination } from '../msw/factories';
import { server, trackRequests, type RecordedRequest } from '../msw/server';
import { gate } from '../utils/gate';
import { renderRoutes } from '../utils/renderApp';
import { seedSession } from '../utils/session';

function Where() {
  // Not an <output>: that element is a live region (role "status") and would be mistaken for the loading notice.
  return <span data-testid="where">{useLocation().search}</span>;
}

function renderEvents(route = '/events') {
  seedSession({ token: 'event-token' });
  return renderRoutes(
    <Routes>
      <Route
        path="/events"
        element={
          <>
            <EventsPage />
            <Where />
          </>
        }
      />
    </Routes>,
    { route },
  );
}

type User = ReturnType<typeof renderEvents>['user'];

/** The filters of each search request, as the server saw them. */
function searches(requests: RecordedRequest[]) {
  return requests
    .filter((request) => request.url.pathname === '/api/events/search')
    .map((request) => Object.fromEntries(request.url.searchParams));
}

/** Answers every search with these events, and the pagination that goes with them. */
function reply(events: ReturnType<typeof makeEvent>[], pagination = {}) {
  server.use(
    http.get(apiUrl('/events/search'), () =>
      HttpResponse.json({
        data: events,
        pagination: makePagination({ total: events.length, ...pagination }),
      }),
    ),
  );
}

const nameField = () => screen.getByLabelText('Event name');
const categoryField = () => screen.getByLabelText('Category');
const fromField = () => screen.getByLabelText('From date');
const toField = () => screen.getByLabelText('To date');
const minField = () => screen.getByLabelText('Minimum price (₹)');
const maxField = () => screen.getByLabelText('Maximum price (₹)');
const searchButton = () => screen.getByRole('button', { name: 'Search' });
const resetButton = () => screen.getByRole('button', { name: 'Reset' });
const where = () => screen.getByTestId('where').textContent;

/** Waits for the first list to arrive, so a test starts from a settled page. */
async function settled() {
  await screen.findAllByRole('article');
}

async function search(user: User, fill: () => Promise<void> | void) {
  await fill();
  await user.click(searchButton());
}

describe('EventsPage: what is on the page', () => {
  it('has a heading, titles the tab, and offers a search form with labelled controls', async () => {
    renderEvents();
    await settled();

    expect(screen.getByRole('heading', { level: 1, name: 'Events' })).toBeInTheDocument();
    expect(document.title).toBe('Events · Event Booking');
    const form = screen.getByRole('search');
    expect(within(form).getByLabelText('Event name')).toBeInTheDocument();
    expect(within(form).getByLabelText('Category')).toBeInTheDocument();
    expect(within(form).getByLabelText('From date')).toHaveAttribute('type', 'date');
    expect(within(form).getByLabelText('To date')).toHaveAttribute('type', 'date');
    expect(within(form).getByLabelText('Minimum price (₹)')).toBeInTheDocument();
    expect(within(form).getByLabelText('Maximum price (₹)')).toBeInTheDocument();
    expect(searchButton()).toBeEnabled();
    expect(resetButton()).toBeEnabled();
  });

  it('offers every category, and "All categories" first', async () => {
    renderEvents();
    await settled();

    const options = within(categoryField()).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'All categories',
      'Concert',
      'Conference',
      'Sports',
      'Theatre',
      'Festival',
      'Other',
    ]);
    expect(categoryField()).toHaveValue('');
  });
});

describe('EventsPage: the list', () => {
  it('says it is loading, then shows a card for each event', async () => {
    const hold = gate();
    server.use(
      http.get(apiUrl('/events/search'), async () => {
        await hold.opened;
        return HttpResponse.json({
          data: [makeEvent({ name: 'Jazz Night' }), makeEvent({ name: 'Rock Night' })],
          pagination: makePagination({ total: 2 }),
        });
      }),
    );
    renderEvents();

    expect(screen.getByRole('status')).toHaveTextContent(/loading events/i);
    expect(screen.queryByRole('article')).not.toBeInTheDocument();

    hold.open();
    expect(await screen.findByRole('heading', { name: 'Jazz Night' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("asks for the first page with the visitor's token and no filters", async () => {
    const { requests } = trackRequests();
    renderEvents();
    await settled();

    expect(searches(requests)).toEqual([{ page: '1' }]);
    expect(requests[0]?.headers.get('Authorization')).toBe('Bearer event-token');
  });

  it("says how many events matched, from the server's total and not from the page", async () => {
    reply([makeEvent(), makeEvent()], { total: 27, totalPages: 3 });
    renderEvents();
    await settled();

    expect(screen.getByText('27 events found')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  it('says "1 event found" in the singular', async () => {
    reply([makeEvent()], { total: 1 });
    renderEvents();
    await settled();

    expect(screen.getByText('1 event found')).toBeInTheDocument();
  });

  it('shows the countdown, the price and the Book button on the cards', async () => {
    reply([makeEvent({ name: 'Jazz Night' })]);
    renderEvents();

    const card = await screen.findByRole('article');
    expect(within(card).getByText('Starts in')).toBeInTheDocument();
    expect(within(card).getByText('₹1,499')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Book tickets for Jazz Night' })).toBeEnabled();
  });
});

describe('EventsPage: when it goes wrong', () => {
  it("shows the server's message as an alert, with no cards and no empty state", async () => {
    server.use(
      http.get(apiUrl('/events/search'), () =>
        failure(500, 'INTERNAL_ERROR', 'The server is having a problem'),
      ),
    );
    renderEvents();

    expect(await screen.findByRole('alert')).toHaveTextContent('The server is having a problem');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByText(/no upcoming events/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows an alert when the server cannot be reached', async () => {
    server.use(http.get(apiUrl('/events/search'), () => HttpResponse.error()));
    renderEvents();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('asks again on "Try again", and shows the events when that works', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl('/events/search'), () => {
        calls += 1;
        return calls === 1
          ? failure(500, 'INTERNAL_ERROR', 'The server is having a problem')
          : HttpResponse.json({
              data: [makeEvent({ name: 'Jazz Night' })],
              pagination: makePagination(),
            });
      }),
    );
    const { user } = renderEvents();
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Jazz Night' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(calls).toBe(2);
  });
});

describe('EventsPage: when there is nothing to show', () => {
  it('says there are no upcoming events, when nothing is filtered', async () => {
    reply([], { total: 0, totalPages: 0 });
    renderEvents();

    expect(
      await screen.findByRole('heading', { name: 'No upcoming events yet' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
  });

  it('says nothing matched, and offers to clear the filters, when a filter is on', async () => {
    reply([], { total: 0, totalPages: 0 });
    renderEvents('/events?q=zzz');

    expect(
      await screen.findByRole('heading', { name: 'No events match your search' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('No upcoming events yet')).not.toBeInTheDocument();
  });

  it('starts again from "Clear filters", with every filter gone', async () => {
    const { requests } = trackRequests();
    reply([], { total: 0, totalPages: 0 });
    const { user } = renderEvents('/events?q=zzz&category=SPORTS');
    await screen.findByRole('heading', { name: 'No events match your search' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ page: '1' });
    expect(where()).toBe('');
    expect(nameField()).toHaveValue('');
    expect(categoryField()).toHaveValue('');
  });
});

describe('EventsPage: searching and filtering', () => {
  it('sends nothing while typing, and the name once Search is pressed', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await user.type(nameField(), 'jazz');
    expect(searches(requests)).toHaveLength(1);

    await user.click(searchButton());

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ name: 'jazz', page: '1' });
  });

  it('searches when Enter is pressed in the name field', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await user.type(nameField(), 'jazz{Enter}');

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ name: 'jazz', page: '1' });
  });

  it('sends the name trimmed, and nothing for a name of only spaces', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await search(user, () => user.type(nameField(), '  jazz  '));
    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ name: 'jazz', page: '1' });

    await user.clear(nameField());
    await search(user, () => user.type(nameField(), '   '));
    await waitFor(() => expect(searches(requests)).toHaveLength(3));
    expect(searches(requests)[2]).toEqual({ page: '1' });
  });

  it('sends the category', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await search(user, () => user.selectOptions(categoryField(), 'Theatre'));

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ category: 'THEATRE', page: '1' });
  });

  it('sends the dates as instants: the start of the first day to the end of the last, in local time', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await search(user, () => {
      fireEvent.change(fromField(), { target: { value: '2026-12-20' } });
      fireEvent.change(toField(), { target: { value: '2026-12-31' } });
    });

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({
      from: '2026-12-19T18:30:00.000Z',
      to: '2026-12-31T18:29:59.999Z',
      page: '1',
    });
  });

  it('sends the prices in paise, for rupees typed', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await search(user, async () => {
      await user.type(minField(), '500');
      await user.type(maxField(), '2000');
    });

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ minPrice: '50000', maxPrice: '200000', page: '1' });
  });

  it('combines every filter in one request', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await search(user, async () => {
      await user.type(nameField(), 'night');
      await user.selectOptions(categoryField(), 'Concert');
      fireEvent.change(fromField(), { target: { value: '2026-12-20' } });
      await user.type(maxField(), '1000');
    });

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({
      name: 'night',
      category: 'CONCERT',
      from: '2026-12-19T18:30:00.000Z',
      maxPrice: '100000',
      page: '1',
    });
  });

  it('shows the new results, replacing the old ones', async () => {
    reply([makeEvent({ name: 'Old Night' })]);
    const { user } = renderEvents();
    await screen.findByRole('heading', { name: 'Old Night' });
    reply([makeEvent({ name: 'New Night' })]);

    await search(user, () => user.type(nameField(), 'new'));

    expect(await screen.findByRole('heading', { name: 'New Night' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Old Night' })).not.toBeInTheDocument();
  });
});

describe('EventsPage: the address holds the filters', () => {
  it('starts from the filters in the address, in the form and in the request', async () => {
    const { requests } = trackRequests();
    renderEvents(
      '/events?q=jazz&category=THEATRE&from=2026-12-20&to=2026-12-31&min=500&max=2000&page=2',
    );
    await settled();

    expect(searches(requests)[0]).toEqual({
      name: 'jazz',
      category: 'THEATRE',
      from: '2026-12-19T18:30:00.000Z',
      to: '2026-12-31T18:29:59.999Z',
      minPrice: '50000',
      maxPrice: '200000',
      page: '2',
    });
    expect(nameField()).toHaveValue('jazz');
    expect(categoryField()).toHaveValue('THEATRE');
    expect(fromField()).toHaveValue('2026-12-20');
    expect(toField()).toHaveValue('2026-12-31');
    expect(minField()).toHaveValue('500');
    expect(maxField()).toHaveValue('2000');
  });

  it('writes the filters into the address when they are applied', async () => {
    const { user } = renderEvents();
    await settled();

    await search(user, async () => {
      await user.type(nameField(), 'jazz');
      await user.selectOptions(categoryField(), 'Concert');
    });

    await waitFor(() => expect(where()).toBe('?q=jazz&category=CONCERT'));
  });

  it('ignores a category in the address that does not exist', async () => {
    const { requests } = trackRequests();
    renderEvents('/events?category=OPERA');
    await settled();

    expect(searches(requests)[0]).toEqual({ page: '1' });
    expect(categoryField()).toHaveValue('');
  });
});

describe('EventsPage: mistakes in the filters', () => {
  it('names the mistake next to the field, and sends no request', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await search(user, async () => {
      await user.type(minField(), '500');
      await user.type(maxField(), '100');
    });

    expect(maxField()).toHaveAccessibleDescription(
      'Maximum price must not be less than the minimum',
    );
    expect(maxField()).toBeInvalid();
    expect(minField()).toBeValid();
    expect(searches(requests)).toHaveLength(1);
  });

  it('refuses an end date before the start date', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();

    await search(user, () => {
      fireEvent.change(fromField(), { target: { value: '2026-12-20' } });
      fireEvent.change(toField(), { target: { value: '2026-12-19' } });
    });

    expect(toField()).toHaveAccessibleDescription('End date must not be before the start date');
    expect(searches(requests)).toHaveLength(1);
  });

  it('refuses a price that is not a whole number of rupees', async () => {
    const { user } = renderEvents();
    await settled();

    await search(user, () => user.type(minField(), '12.5'));

    expect(minField()).toHaveAccessibleDescription('Minimum price must be a whole number');
  });

  it('puts the cursor on the first field that is wrong', async () => {
    const { user } = renderEvents();
    await settled();

    await search(user, async () => {
      await user.type(minField(), '500');
      await user.type(maxField(), '100');
    });

    expect(maxField()).toHaveFocus();
  });

  it('searches once the mistake is fixed, and the message goes', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents();
    await settled();
    await search(user, async () => {
      await user.type(minField(), '500');
      await user.type(maxField(), '100');
    });

    await user.clear(maxField());
    await user.type(maxField(), '900');
    await user.click(searchButton());

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ minPrice: '50000', maxPrice: '90000', page: '1' });
    expect(maxField()).toBeValid();
  });
});

describe('EventsPage: reset', () => {
  it('empties the form, clears the address and searches again with no filters', async () => {
    const { requests } = trackRequests();
    const { user } = renderEvents('/events?q=jazz&category=THEATRE&min=500&page=2');
    await settled();

    await user.click(resetButton());

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ page: '1' });
    expect(nameField()).toHaveValue('');
    expect(categoryField()).toHaveValue('');
    expect(minField()).toHaveValue('');
    expect(where()).toBe('');
  });

  it('also throws away what was typed but never searched, and any message', async () => {
    const { user } = renderEvents();
    await settled();
    await search(user, async () => {
      await user.type(minField(), '500');
      await user.type(maxField(), '100');
    });
    await user.type(nameField(), 'half typed');

    await user.click(resetButton());

    expect(nameField()).toHaveValue('');
    expect(minField()).toHaveValue('');
    expect(maxField()).toHaveValue('');
    expect(maxField()).toBeValid();
  });
});

describe('EventsPage: pages of results', () => {
  const threePages = { total: 30, totalPages: 3 };

  it('shows no page controls when everything fits on one page', async () => {
    reply([makeEvent()], { total: 1, totalPages: 1 });
    renderEvents();
    await settled();

    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
  });

  it('says which page it is on, with Previous disabled on the first', async () => {
    reply([makeEvent()], { ...threePages, page: 1 });
    renderEvents();
    await settled();

    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByText('Page 1 of 3')).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: 'Next page' })).toBeEnabled();
  });

  it('goes to the next page, in the request and the address', async () => {
    const { requests } = trackRequests();
    reply([makeEvent()], { ...threePages, page: 1 });
    const { user } = renderEvents();
    await settled();

    await user.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ page: '2' });
    expect(where()).toBe('?page=2');
  });

  it('keeps the filters when it turns the page', async () => {
    const { requests } = trackRequests();
    reply([makeEvent()], { ...threePages, page: 1 });
    const { user } = renderEvents('/events?q=night&category=CONCERT');
    await settled();

    await user.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ name: 'night', category: 'CONCERT', page: '2' });
  });

  it('disables Next on the last page, and goes back with Previous', async () => {
    const { requests } = trackRequests();
    reply([makeEvent()], { ...threePages, page: 3 });
    const { user } = renderEvents('/events?page=3');
    await settled();

    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous page' }));

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ page: '2' });
  });

  it('goes back to the first page when the filters change', async () => {
    const { requests } = trackRequests();
    reply([makeEvent()], { ...threePages, page: 3 });
    const { user } = renderEvents('/events?page=3');
    await settled();

    await search(user, () => user.type(nameField(), 'jazz'));

    await waitFor(() => expect(searches(requests)).toHaveLength(2));
    expect(searches(requests)[1]).toEqual({ name: 'jazz', page: '1' });
    expect(where()).toBe('?q=jazz');
  });
});

describe('EventsPage: an answer that comes too late', () => {
  it('never lets a slow, older search overwrite a newer one', async () => {
    const slow = gate();
    const slowDone = gate();
    let calls = 0;
    server.use(
      http.get(apiUrl('/events/search'), async () => {
        calls += 1;
        if (calls === 1) {
          await slow.opened;
          slowDone.open();
          return HttpResponse.json({
            data: [makeEvent({ name: 'Old Night' })],
            pagination: makePagination(),
          });
        }
        return HttpResponse.json({
          data: [makeEvent({ name: 'New Night' })],
          pagination: makePagination(),
        });
      }),
    );
    const { user } = renderEvents();
    await waitFor(() => expect(calls).toBe(1));

    await search(user, () => user.type(nameField(), 'new'));
    expect(await screen.findByRole('heading', { name: 'New Night' })).toBeInTheDocument();

    slow.open();
    await slowDone.opened;
    // Let the old answer travel all the way back, one turn of the event loop at a time.
    await act(async () => {
      for (let turn = 0; turn < 10; turn += 1)
        await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(screen.getByRole('heading', { name: 'New Night' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Old Night' })).not.toBeInTheDocument();
  });
});

describe('EventsPage: the count that is announced', () => {
  it('announces "No events found" when a search finds nothing, in the region that was already there', async () => {
    reply([], { total: 0, totalPages: 0 });
    renderEvents('/events?name=zzz');
    await screen.findByRole('heading', { name: 'No events match your search' });

    const region = document.querySelector('p[aria-live="polite"]');
    expect(region).toHaveTextContent('No events found');
  });

  it('announces the count when there are events', async () => {
    reply([makeEvent({ name: 'A' }), makeEvent({ name: 'B' })]);
    renderEvents('/events');
    await screen.findByRole('heading', { name: 'A' });

    expect(document.querySelector('p[aria-live="polite"]')).toHaveTextContent('2 events found');
  });
});

describe('EventsPage: a page past the last one', () => {
  it('says there is nothing on this page, not that there are no events, and offers the first page', async () => {
    // A stale bookmark: there are 5 events over 3 pages, and the address asks for page 9.
    reply([], { page: 9, pageSize: 2, total: 5, totalPages: 3 });
    const { user } = renderEvents('/events?page=9');

    expect(
      await screen.findByRole('heading', { name: 'There are no events on this page' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'No upcoming events yet' }),
    ).not.toBeInTheDocument();

    reply([makeEvent({ name: 'First Night' })], { page: 1, pageSize: 2, total: 5, totalPages: 3 });
    await user.click(screen.getByRole('button', { name: 'Go to the first page' }));

    expect(await screen.findByRole('heading', { name: 'First Night' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('');
  });

  it('still says "No upcoming events yet" when there really are none', async () => {
    reply([], { page: 1, total: 0, totalPages: 0 });
    renderEvents('/events');

    expect(
      await screen.findByRole('heading', { name: 'No upcoming events yet' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Go to the first page' })).not.toBeInTheDocument();
  });
});
