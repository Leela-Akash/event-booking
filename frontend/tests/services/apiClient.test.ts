import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { delay, http, HttpResponse, passthrough } from 'msw';
import { createApiClient } from '../../src/services/apiClient';
import { ApiError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from '../../src/services/apiError';
import { apiUrl, failure, unauthorized } from '../msw/handlers';
import { makeBooking, makeErrorBody, makeEvent, makePagination, NOW } from '../msw/factories';
import { server, trackRequests } from '../msw/server';
import { onlyRequest, seedSession, storedSession } from '../utils/session';

/** Runs a call that should fail and hands back what it rejected with. */
async function rejection(call: Promise<unknown>): Promise<unknown> {
  try {
    await call;
  } catch (error) {
    return error;
  }
  return expect.unreachable('Expected the call to reject, but it resolved');
}

describe('building requests', () => {
  it('sends to the API origin under /api, with the query string', async () => {
    const { requests } = trackRequests();
    server.use(
      http.get(apiUrl('/events/search'), () =>
        HttpResponse.json({ data: [], pagination: makePagination({ total: 0, totalPages: 0 }) }),
      ),
    );

    await createApiClient().getPage('/events/search', { query: { name: 'rock', page: 2 } });

    const request = onlyRequest(requests);
    expect(request.method).toBe('GET');
    expect(request.url.origin).toBe('http://api.test');
    expect(request.url.pathname).toBe('/api/events/search');
    expect(request.url.searchParams.get('name')).toBe('rock');
    expect(request.url.searchParams.get('page')).toBe('2');
  });

  it('sends to the same origin as the page when no API address is configured', async () => {
    const { requests } = trackRequests();
    server.use(
      http.get(`${window.location.origin}/api/events`, () =>
        HttpResponse.json({ data: [], pagination: makePagination() }),
      ),
    );

    await createApiClient({ baseUrl: '' }).getPage('/events');

    expect(onlyRequest(requests).url.origin).toBe(window.location.origin);
  });

  it('leaves out query values that are undefined, null or empty', async () => {
    const { requests } = trackRequests();
    server.use(
      http.get(apiUrl('/events/search'), () =>
        HttpResponse.json({ data: [], pagination: makePagination() }),
      ),
    );

    await createApiClient().getPage('/events/search', {
      query: { name: undefined, venue: null, category: '', page: 1 },
    });

    expect([...onlyRequest(requests).url.searchParams.keys()]).toEqual(['page']);
  });

  it('keeps zero and false in the query, because they are values', async () => {
    const { requests } = trackRequests();
    server.use(
      http.get(apiUrl('/events/search'), () =>
        HttpResponse.json({ data: [], pagination: makePagination() }),
      ),
    );

    await createApiClient().getPage('/events/search', {
      query: { minPrice: 0, includePast: false },
    });

    const { searchParams } = onlyRequest(requests).url;
    expect(searchParams.get('minPrice')).toBe('0');
    expect(searchParams.get('includePast')).toBe('false');
  });

  it('encodes query values, so characters like & and = cannot split them', async () => {
    const { requests } = trackRequests();
    server.use(
      http.get(apiUrl('/events/search'), () =>
        HttpResponse.json({ data: [], pagination: makePagination() }),
      ),
    );

    await createApiClient().getPage('/events/search', { query: { name: 'a&b c=d' } });

    const request = onlyRequest(requests);
    expect(request.url.searchParams.get('name')).toBe('a&b c=d');
    expect([...request.url.searchParams.keys()]).toEqual(['name']);
  });

  it('sends a JSON body, with a JSON content type, on POST', async () => {
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/events/:id/book'), () =>
        HttpResponse.json({ data: makeBooking() }, { status: 201 }),
      ),
    );
    seedSession();

    await createApiClient().post('/events/abc/book', { body: { tickets: 2 } });

    const request = onlyRequest(requests);
    expect(request.method).toBe('POST');
    expect(request.headers.get('content-type')).toMatch(/application\/json/);
    expect(JSON.parse(await request.body())).toEqual({ tickets: 2 });
  });

  it('sends no body and no content type on GET', async () => {
    const { requests } = trackRequests();
    seedSession();

    await createApiClient().getPage('/events');

    const request = onlyRequest(requests);
    expect(request.headers.get('content-type')).toBeNull();
    expect(await request.body()).toBe('');
  });

  it('sends the stored token as a Bearer header', async () => {
    const { requests } = trackRequests();
    seedSession({ token: 'the-token' });

    await createApiClient().getPage('/events');

    expect(onlyRequest(requests).headers.get('authorization')).toBe('Bearer the-token');
  });

  it('sends no Authorization header when nobody is signed in', async () => {
    const { requests } = trackRequests();

    await createApiClient().post('/auth/login', { body: { email: 'a@b.co', password: 'x' } });

    expect(onlyRequest(requests).headers.get('authorization')).toBeNull();
  });

  it('reads the token on every request, so a login after the client was made is used', async () => {
    const { requests } = trackRequests();
    const client = createApiClient();

    await client.post('/auth/login', { body: {} });
    seedSession({ token: 'later-token' });
    await client.getPage('/events');

    expect(requests.map((request) => request.headers.get('authorization'))).toEqual([
      null,
      'Bearer later-token',
    ]);
  });

  it('does not send an expired token, and removes it', async () => {
    const { requests } = trackRequests();
    seedSession({ token: 'old-token', expiresAt: NOW.getTime() - 1 });

    await createApiClient().post('/auth/login', { body: {} });

    expect(onlyRequest(requests).headers.get('authorization')).toBeNull();
    expect(storedSession()).toBeNull();
  });
});

describe('reading responses', () => {
  it('gives the data of a successful GET, without the wrapper', async () => {
    const booking = makeBooking();
    server.use(http.get(apiUrl('/bookings/me'), () => HttpResponse.json({ data: [booking] })));
    seedSession();

    expect(await createApiClient().get('/bookings/me')).toEqual([booking]);
  });

  it('gives the data and the pagination of a list', async () => {
    const event = makeEvent();
    const pagination = makePagination({ page: 2, total: 13, totalPages: 2 });
    server.use(http.get(apiUrl('/events'), () => HttpResponse.json({ data: [event], pagination })));
    seedSession();

    expect(await createApiClient().getPage('/events')).toEqual({ data: [event], pagination });
  });

  it('gives the data of a POST and a PUT', async () => {
    const event = makeEvent();
    server.use(
      http.post(apiUrl('/events'), () => HttpResponse.json({ data: event }, { status: 201 })),
      http.put(apiUrl('/events/:id'), () => HttpResponse.json({ data: event })),
    );
    seedSession();
    const client = createApiClient();

    expect(await client.post('/events', { body: {} })).toEqual(event);
    expect(await client.put('/events/abc', { body: {} })).toEqual(event);
  });

  it('resolves with nothing for a 204 DELETE, and uses the DELETE verb', async () => {
    const { requests } = trackRequests();
    seedSession();

    await expect(createApiClient().delete('/events/abc')).resolves.toBeUndefined();

    expect(onlyRequest(requests).method).toBe('DELETE');
  });
});

describe('failures', () => {
  it('turns an error from the API into an ApiError with its status, code and message', async () => {
    server.use(
      http.post(apiUrl('/events/:id/book'), () =>
        failure(409, 'EVENT_STARTED', 'This event has already started'),
      ),
    );
    seedSession();

    const error = await rejection(createApiClient().post('/events/abc/book', { body: {} }));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'EVENT_STARTED',
      message: 'This event has already started',
    });
    expect((error as ApiError).details).toBeUndefined();
  });

  it('keeps the field details of a validation error', async () => {
    const details = [{ field: 'tickets', message: 'Book at least 1 ticket' }];
    server.use(
      http.post(apiUrl('/events/:id/book'), () =>
        failure(400, 'VALIDATION_ERROR', 'Request validation failed', details),
      ),
    );
    seedSession();

    const error = await rejection(createApiClient().post('/events/abc/book', { body: {} }));

    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', details });
  });

  it('says so when the reply is not from the API, such as a proxy error page', async () => {
    server.use(
      http.get(
        apiUrl('/events'),
        () =>
          new HttpResponse('<html>Bad gateway</html>', {
            status: 502,
            headers: { 'Content-Type': 'text/html' },
          }),
      ),
    );
    seedSession();

    const error = await rejection(createApiClient().getPage('/events'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 502, code: UNEXPECTED_RESPONSE });
    expect((error as ApiError).message).toMatch(/unexpected response/i);
  });

  it('says so when an error status carries JSON of the wrong shape', async () => {
    server.use(
      http.get(apiUrl('/events'), () => HttpResponse.json({ oops: true }, { status: 500 })),
    );
    seedSession();

    const error = await rejection(createApiClient().getPage('/events'));

    expect(error).toMatchObject({ status: 500, code: UNEXPECTED_RESPONSE });
  });

  it('says so when a success status carries text that is not JSON', async () => {
    server.use(
      http.get(
        apiUrl('/bookings/me'),
        () =>
          new HttpResponse('not json', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
    seedSession();

    const error = await rejection(createApiClient().get('/bookings/me'));

    expect(error).toMatchObject({ status: 200, code: UNEXPECTED_RESPONSE });
  });

  it('says so when a success body has no data', async () => {
    server.use(http.get(apiUrl('/bookings/me'), () => HttpResponse.json({})));
    seedSession();

    const error = await rejection(createApiClient().get('/bookings/me'));

    expect(error).toMatchObject({ status: 200, code: UNEXPECTED_RESPONSE });
  });

  it('says so when a list has no pagination', async () => {
    server.use(http.get(apiUrl('/events'), () => HttpResponse.json({ data: [makeEvent()] })));
    seedSession();

    const error = await rejection(createApiClient().getPage('/events'));

    expect(error).toMatchObject({ status: 200, code: UNEXPECTED_RESPONSE });
  });

  it('says so when a list has pagination with missing or non-numeric fields', async () => {
    server.use(
      http.get(apiUrl('/events'), () =>
        HttpResponse.json({ data: [makeEvent()], pagination: { page: 1, total: 'many' } }),
      ),
    );
    seedSession();

    const error = await rejection(createApiClient().getPage('/events'));

    expect(error).toMatchObject({ status: 200, code: UNEXPECTED_RESPONSE });
  });

  it('reports the real status of a reply that has no data, not always 200', async () => {
    server.use(
      http.post(apiUrl('/events'), () => HttpResponse.json({}, { status: 201 })),
      http.get(apiUrl('/bookings/me'), () => new HttpResponse(null, { status: 204 })),
    );
    seedSession();
    const client = createApiClient();

    const created = await rejection(client.post('/events', { body: {} }));
    const empty = await rejection(client.get('/bookings/me'));

    expect(created).toMatchObject({ status: 201, code: UNEXPECTED_RESPONSE });
    expect(empty).toMatchObject({ status: 204, code: UNEXPECTED_RESPONSE });
  });

  it('keeps only the well-formed field details of an error', async () => {
    const good = { field: 'tickets', message: 'Book at least 1 ticket' };
    server.use(
      http.post(apiUrl('/events/:id/book'), () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Request validation failed',
              details: [good, 'junk', { field: 7, message: null }, null],
            },
          },
          { status: 400 },
        ),
      ),
    );
    seedSession();

    const error = await rejection(createApiClient().post('/events/abc/book', { body: {} }));

    expect((error as ApiError).details).toEqual([good]);
  });

  it('reports a network failure with status 0 and a plain message', async () => {
    server.use(http.get(apiUrl('/events'), () => HttpResponse.error()));
    seedSession();

    const error = await rejection(createApiClient().getPage('/events'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: NETWORK_ERROR });
    expect((error as ApiError).message).toMatch(/could not reach the server/i);
  });

  it('lets an aborted request reject as an abort, not as an API error, and does not notify', async () => {
    server.use(
      http.get(apiUrl('/events'), async () => {
        await delay(200);
        return unauthorized();
      }),
    );
    seedSession();
    const client = createApiClient();
    const listener = vi.fn();
    client.onUnauthorized(listener);
    const controller = new AbortController();

    const pending = rejection(client.getPage('/events', { signal: controller.signal }));
    controller.abort();
    const error = await pending;

    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(listener).not.toHaveBeenCalled();
    expect(storedSession()).not.toBeNull();
  });
});

describe('interruptions part-way through a request', () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const encoder = new TextEncoder();

  /** A reply whose headers arrive at once but whose body never finishes, until it is cut. */
  const unfinishedBody = (onStart?: (controller: ReadableStreamDefaultController) => void) =>
    http.get(
      apiUrl('/events'),
      () =>
        new HttpResponse(
          new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode('{"data":['));
              onStart?.(controller);
            },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
    );

  it('rejects as an abort when the request is cancelled while the body is still arriving', async () => {
    server.use(unfinishedBody());
    seedSession();
    const client = createApiClient();
    const listener = vi.fn();
    client.onUnauthorized(listener);
    const controller = new AbortController();

    const pending = rejection(client.getPage('/events', { signal: controller.signal }));
    await sleep(50);
    controller.abort();
    const error = await pending;

    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(listener).not.toHaveBeenCalled();
    expect(storedSession()).not.toBeNull();
  });

  it('rejects as an abort when the request is cancelled while still waiting for the reply', async () => {
    server.use(
      http.get(apiUrl('/events'), async () => {
        await delay(300);
        return HttpResponse.json({ data: [], pagination: makePagination() });
      }),
    );
    const controller = new AbortController();

    const pending = rejection(createApiClient().getPage('/events', { signal: controller.signal }));
    await sleep(30);
    controller.abort();
    const error = await pending;

    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ name: 'AbortError' });
  });

  it('passes an abort through even when it was given a reason that is not an error', async () => {
    server.use(unfinishedBody());
    const controller = new AbortController();

    const pending = rejection(createApiClient().getPage('/events', { signal: controller.signal }));
    await sleep(30);
    controller.abort('the page was closed');
    const error = await pending;

    expect(error).not.toBeInstanceOf(ApiError);
  });

  it('reports a connection that drops while the body is arriving as a network failure', async () => {
    // MSW would turn a broken stream into a truncated body, which reads as bad JSON. A real
    // browser throws a network error instead, so this one uses a real local socket that is cut.
    const dropper = createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '1000' });
      response.write('{"data":[');
      setTimeout(() => response.destroy(), 20);
    });
    await new Promise<void>((resolve) => dropper.listen(0, '127.0.0.1', resolve));
    const { port } = dropper.address() as AddressInfo;
    const origin = `http://127.0.0.1:${port}`;
    server.use(http.get(`${origin}/api/events`, () => passthrough()));

    try {
      const error = await rejection(createApiClient({ baseUrl: origin }).getPage('/events'));

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 0, code: NETWORK_ERROR });
    } finally {
      dropper.closeAllConnections();
      await new Promise((resolve) => dropper.close(resolve));
    }
  });
});

describe('a 401', () => {
  const alwaysUnauthorized = () =>
    server.use(http.get(apiUrl('/bookings/me'), () => unauthorized()));

  it('clears the session, tells the listener, and still rejects so the caller stops', async () => {
    alwaysUnauthorized();
    seedSession();
    const client = createApiClient();
    const listener = vi.fn();
    client.onUnauthorized(listener);

    const error = await rejection(client.get('/bookings/me'));

    expect(error).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(storedSession()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('tells the listener once when several requests fail together', async () => {
    alwaysUnauthorized();
    seedSession();
    const client = createApiClient();
    const listener = vi.fn();
    client.onUnauthorized(listener);

    await Promise.allSettled([
      client.get('/bookings/me'),
      client.get('/bookings/me'),
      client.get('/bookings/me'),
    ]);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(storedSession()).toBeNull();
  });

  it('clears the session even when nobody is listening', async () => {
    alwaysUnauthorized();
    seedSession();

    await rejection(createApiClient().get('/bookings/me'));

    expect(storedSession()).toBeNull();
  });

  it('tells every listener, and stops telling one that unsubscribed', async () => {
    alwaysUnauthorized();
    seedSession();
    const client = createApiClient();
    const kept = vi.fn();
    const removed = vi.fn();
    client.onUnauthorized(kept);
    const unsubscribe = client.onUnauthorized(removed);
    unsubscribe();

    await rejection(client.get('/bookings/me'));

    expect(kept).toHaveBeenCalledTimes(1);
    expect(removed).not.toHaveBeenCalled();
  });

  it('does not announce a failed login: nobody was signed in, so nothing ended', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json(makeErrorBody('INVALID_CREDENTIALS', 'Invalid email or password'), {
          status: 401,
        }),
      ),
    );
    const client = createApiClient();
    const listener = vi.fn();
    client.onUnauthorized(listener);

    const error = await rejection(
      client.post('/auth/login', { body: { email: 'a@b.co', password: 'x' } }),
    );

    expect(error).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(listener).not.toHaveBeenCalled();
  });

  it('leaves a newer session alone when a 401 arrives for the token it replaced', async () => {
    server.use(
      http.get(apiUrl('/bookings/me'), async () => {
        await delay(50);
        return unauthorized();
      }),
    );
    seedSession({ token: 'old-token' });
    const client = createApiClient();
    const listener = vi.fn();
    client.onUnauthorized(listener);

    const pending = rejection(client.get('/bookings/me'));
    // While the request is in flight the user logs out and logs in again, here or in another tab.
    const newer = seedSession({ token: 'new-token' });
    const error = await pending;

    expect(error).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(storedSession()).toEqual(newer);
    expect(listener).not.toHaveBeenCalled();
  });

  it('still rejects with the 401, and tells the other listeners, when one listener throws', async () => {
    alwaysUnauthorized();
    seedSession();
    const client = createApiClient();
    const second = vi.fn();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    client.onUnauthorized(() => {
      throw new Error('a listener broke');
    });
    client.onUnauthorized(second);

    const error = await rejection(client.get('/bookings/me'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(second).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, 'FORBIDDEN'],
    [404, 'EVENT_NOT_FOUND'],
    [409, 'EVENT_SOLD_OUT'],
    [429, 'RATE_LIMITED'],
    [500, 'INTERNAL_ERROR'],
  ])('keeps the session after a %i (%s)', async (status, code) => {
    server.use(http.get(apiUrl('/bookings/me'), () => failure(status, code, 'Something')));
    const session = seedSession();
    const client = createApiClient();
    const listener = vi.fn();
    client.onUnauthorized(listener);

    await rejection(client.get('/bookings/me'));

    expect(storedSession()).toEqual(session);
    expect(listener).not.toHaveBeenCalled();
  });
});
