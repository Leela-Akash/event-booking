import { notImplemented } from '../../src/utils/notImplemented';

/**
 * Aborts unless the URL points at a disposable test database on a local or CI host.
 * Destructive test setup must never reach a development or production database.
 */
export function assertSafeTestDatabase(databaseUrl: string): void {
  notImplemented('assertSafeTestDatabase', databaseUrl);
}
