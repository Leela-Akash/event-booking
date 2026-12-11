import { setupServer } from 'msw/node';
import { defaultHandlers } from './handlers';

/** The one mock server for all frontend tests; `tests/setup.ts` starts, resets and stops it. */
export const server = setupServer(...defaultHandlers);

export interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  /** The raw body text, read lazily so a test can `await` it. */
  body: () => Promise<string>;
}

/**
 * Records every request that reaches the mock server, so a test can say exactly what the
 * frontend sent: the query string, the Authorization header, the JSON body. Call `stop()`
 * (or let the test end) to detach it.
 */
export function trackRequests(): { requests: RecordedRequest[]; stop: () => void } {
  const requests: RecordedRequest[] = [];
  const listener = ({ request }: { request: Request }) => {
    const copy = request.clone();
    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body: () => copy.text(),
    });
  };
  server.events.on('request:start', listener);
  return { requests, stop: () => server.events.removeListener('request:start', listener) };
}
