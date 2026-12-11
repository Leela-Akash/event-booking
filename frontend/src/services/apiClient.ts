import { ApiError, NETWORK_ERROR, unexpectedResponse } from './apiError';
import { clearSession, getStoredToken, loadSession } from './sessionStore';
import type { ErrorDetail, Pagination } from './types';

export interface RequestOptions {
  /** Query-string values; undefined, null and empty text are left out. */
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  signal?: AbortSignal;
}

export interface Page<T> {
  data: T[];
  pagination: Pagination;
}

export interface ApiClient {
  /** The `data` of a successful response. */
  get<T>(path: string, options?: RequestOptions): Promise<T>;
  /** A list response: its `data` and its `pagination`. */
  getPage<T>(path: string, options?: RequestOptions): Promise<Page<T>>;
  post<T>(path: string, options?: RequestOptions): Promise<T>;
  put<T>(path: string, options?: RequestOptions): Promise<T>;
  delete(path: string, options?: RequestOptions): Promise<void>;
  /** Called when a 401 ended a signed-in session. Returns a function that stops listening. */
  onUnauthorized(listener: () => void): () => void;
}

export interface ApiClientConfig {
  /** Defaults to VITE_API_URL. */
  baseUrl?: string;
}

const NETWORK_MESSAGE = 'Could not reach the server. Check your connection and try again.';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The field details that really are `{ field, message }` text pairs; anything else is dropped. */
function wellFormedDetails(details: unknown[]): ErrorDetail[] {
  return details.filter(
    (item): item is ErrorDetail =>
      isObject(item) && typeof item.field === 'string' && typeof item.message === 'string',
  );
}

const PAGINATION_FIELDS = ['page', 'pageSize', 'total', 'totalPages'] as const;

function isPagination(value: unknown): value is Pagination {
  return isObject(value) && PAGINATION_FIELDS.every((key) => Number.isFinite(value[key]));
}

/** The `{ error: { code, message, details? } }` body the API sends, or null if it is not one. */
function readErrorBody(
  body: unknown,
): { code: string; message: string; details?: ErrorDetail[] } | null {
  if (!isObject(body) || !isObject(body.error)) return null;
  const { code, message, details } = body.error;
  if (typeof code !== 'string' || typeof message !== 'string') return null;
  return {
    code,
    message,
    ...(Array.isArray(details) ? { details: wellFormedDetails(details) } : {}),
  };
}

function buildUrl(baseUrl: string, path: string, query: RequestOptions['query']): string {
  // With no API address configured the path is resolved against the page's own origin, which is
  // how the app works behind a reverse proxy, instead of failing with an invalid URL.
  const url = new URL(`${baseUrl}/api${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** True when the caller cancelled the request, whatever reason they gave. */
function wasAborted(error: unknown, signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true || (error instanceof Error && error.name === 'AbortError');
}

export function createApiClient(config: ApiClientConfig = {}): ApiClient {
  const baseUrl = (config.baseUrl ?? import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
  const listeners = new Set<() => void>();

  /**
   * A 401 ends the session the request was sent with, and tells the listeners. If that session
   * has already been replaced (the user logged in again, here or in another tab while the request
   * was in flight) or was never there (a failed login), there is nothing to end.
   */
  function handleUnauthorized(sentToken: string | null): void {
    if (sentToken === null || loadSession()?.token !== sentToken) return;
    clearSession();
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        // One broken listener must not hide the 401 from the caller or from the other listeners.
        console.error('An onUnauthorized listener threw', error);
      }
    }
  }

  /** Sends the request and returns the parsed JSON body, or undefined for a 204. */
  async function send(
    method: string,
    path: string,
    options: RequestOptions = {},
  ): Promise<{ status: number; body: unknown }> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = getStoredToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';

    let response: Response;
    try {
      response = await fetch(buildUrl(baseUrl, path, options.query), {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: options.signal,
      });
    } catch (error) {
      if (wasAborted(error, options.signal)) throw error;
      throw new ApiError(0, NETWORK_ERROR, NETWORK_MESSAGE);
    }

    if (response.status === 204) return { status: 204, body: undefined };

    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      if (wasAborted(error, options.signal)) throw error;
      // Text that is not JSON is a wrong reply; anything else means the connection broke mid-body.
      if (!(error instanceof SyntaxError)) throw new ApiError(0, NETWORK_ERROR, NETWORK_MESSAGE);
      body = undefined;
    }

    if (!response.ok) {
      if (response.status === 401) handleUnauthorized(token);
      const failure = readErrorBody(body);
      if (!failure) throw unexpectedResponse(response.status);
      throw new ApiError(response.status, failure.code, failure.message, failure.details);
    }
    return { status: response.status, body };
  }

  async function data<T>(method: string, path: string, options?: RequestOptions): Promise<T> {
    const { status, body } = await send(method, path, options);
    if (!isObject(body) || !('data' in body)) throw unexpectedResponse(status);
    return body.data as T;
  }

  return {
    get: (path, options) => data('GET', path, options),
    post: (path, options) => data('POST', path, options),
    put: (path, options) => data('PUT', path, options),
    async getPage<T>(path: string, options?: RequestOptions): Promise<Page<T>> {
      const { status, body } = await send('GET', path, options);
      if (!isObject(body) || !Array.isArray(body.data) || !isPagination(body.pagination)) {
        throw unexpectedResponse(status);
      }
      return { data: body.data as T[], pagination: body.pagination };
    },
    async delete(path, options) {
      await send('DELETE', path, options);
    },
    onUnauthorized(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The client the app uses. */
export const apiClient: ApiClient = createApiClient();
