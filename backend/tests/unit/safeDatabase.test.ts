import { assertSafeTestDatabase } from '../helpers/safeDatabase';

describe('assertSafeTestDatabase', () => {
  it('accepts a local database whose name ends in _test', () => {
    expect(() =>
      assertSafeTestDatabase('postgresql://postgres:postgres@localhost:5433/event_booking_test'),
    ).not.toThrow();
  });

  it('accepts the CI service host with a _test database', () => {
    expect(() =>
      assertSafeTestDatabase('postgresql://postgres:postgres@postgres:5432/event_booking_test'),
    ).not.toThrow();
  });

  it('rejects a database whose name does not end in _test', () => {
    expect(() =>
      assertSafeTestDatabase('postgresql://postgres:postgres@localhost:5433/event_booking_dev'),
    ).toThrow(/_test/);
  });

  it('rejects a remote host even when the database name ends in _test', () => {
    expect(() =>
      assertSafeTestDatabase('postgresql://u:p@ep-cool-123.ap-south-1.aws.neon.tech/prod_test'),
    ).toThrow(/host/i);
  });

  it('rejects an empty or malformed URL', () => {
    expect(() => assertSafeTestDatabase('')).toThrow(/DATABASE_URL/);
    expect(() => assertSafeTestDatabase('not a url')).toThrow(/DATABASE_URL/);
  });

  it('never echoes the password in its error message', () => {
    try {
      assertSafeTestDatabase('postgresql://admin:SuperSecret@localhost:5433/event_booking_dev');
      throw new Error('expected assertSafeTestDatabase to throw');
    } catch (error) {
      expect((error as Error).message).not.toContain('SuperSecret');
    }
  });
});
