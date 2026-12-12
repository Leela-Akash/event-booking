import { http, HttpResponse } from 'msw';
import { EMPTY_FILTERS } from '../../src/lib/eventFilters';
import { ApiError } from '../../src/services/apiError';
import { searchEvents } from '../../src/services/eventService';
import { apiUrl, failure, unauthorized } from '../msw/handlers';
import { makeEvent, makePagination } from '../msw/factories';
import { server, trackRequests } from '../msw/server';
import { onlyRequest, seedSession } from '../utils/session';

describe('searchEvents', () => {
  beforeEach(() => {
    seedSession({ token: 'event-token' });
  });

  it('asks GET /events/search with the token and the filters as the API names them', async () => {
    const { requests } = trackRequests();

    await searchEvents({
      ...EMPTY_FILTERS,
      name: ' jazz ',
      category: 'THEATRE',
      minPrice: '500',
      page: 2,
    });

    const request = onlyRequest(requests);
    expect(request.method).toBe('GET');
    expect(request.url.pathname).toBe('/api/events/search');
    expect(request.headers.get('Authorization')).toBe('Bearer event-token');
    expect(Object.fromEntries(request.url.searchParams)).toEqual({
      name: 'jazz',
      category: 'THEATRE',
      minPrice: '50000',
      page: '2',
    });
  });

  it('sends only the page when nothing is filtered', async () => {
    const { requests } = trackRequests();

    await searchEvents(EMPTY_FILTERS);

    expect(onlyRequest(requests).url.search).toBe('?page=1');
  });

  it('returns the events and the pagination of the reply', async () => {
    const events = [makeEvent({ name: 'One' }), makeEvent({ name: 'Two' })];
    const pagination = makePagination({ page: 2, pageSize: 12, total: 14, totalPages: 2 });
    server.use(
      http.get(apiUrl('/events/search'), () => HttpResponse.json({ data: events, pagination })),
    );

    const page = await searchEvents({ ...EMPTY_FILTERS, page: 2 });

    expect(page.data).toEqual(events);
    expect(page.pagination).toEqual(pagination);
  });

  it("fails with the server's error, code and message intact", async () => {
    server.use(
      http.get(apiUrl('/events/search'), () => failure(400, 'VALIDATION_ERROR', 'maxPrice is odd')),
    );

    const error = await searchEvents(EMPTY_FILTERS).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'maxPrice is odd',
    });
  });

  it('can be cancelled, and then fails with the abort, not with a server error', async () => {
    server.use(http.get(apiUrl('/events/search'), () => unauthorized()));
    const controller = new AbortController();
    controller.abort();

    const error = await searchEvents(EMPTY_FILTERS, { signal: controller.signal }).catch(
      (e: unknown) => e,
    );

    expect(error).not.toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe('AbortError');
  });
});
