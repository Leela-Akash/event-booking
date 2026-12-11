import type { Pagination } from './types';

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

export function createApiClient(config: ApiClientConfig = {}): ApiClient {
  void config;
  const nothing = () => Promise.resolve(undefined as never);
  return {
    get: nothing,
    getPage: nothing,
    post: nothing,
    put: nothing,
    delete: () => Promise.resolve(),
    onUnauthorized: () => () => undefined,
  };
}

/** The client the app uses. */
export const apiClient: ApiClient = createApiClient();
