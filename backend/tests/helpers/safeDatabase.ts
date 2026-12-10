const SAFE_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'postgres']);

/**
 * Aborts unless the URL points at a disposable test database on a local or CI host.
 * Destructive test setup must never reach a development or production database.
 */
export function assertSafeTestDatabase(databaseUrl: string): void {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is missing or not a valid URL; refusing to run tests.');
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests: database name "${databaseName}" must end in "_test".`,
    );
  }
  if (!SAFE_HOSTS.has(url.hostname)) {
    throw new Error(
      `Refusing to run tests: host "${url.hostname}" is not a local or CI host.`,
    );
  }
}
