export interface DatabaseError {
  /** PostgreSQL SQLSTATE, e.g. 23514 for a CHECK violation, 23503 for a foreign key. */
  code: string;
  /** PostgreSQL's own message, which names the constraint that fired. */
  message: string;
}

interface AdapterError {
  meta?: { driverAdapterError?: { cause?: { originalCode?: string; originalMessage?: string } } };
}

/**
 * Runs a query expected to be refused by the database and returns what PostgreSQL said.
 * Resolves to undefined if the query was accepted, so a test can state "Expected: the
 * constraint error, Received: undefined" instead of failing on an unrelated exception.
 * Prisma's own message is empty for driver-adapter errors, so the cause is read instead.
 */
export async function databaseError(
  query: PromiseLike<unknown>,
): Promise<DatabaseError | undefined> {
  try {
    await query;
  } catch (error) {
    const cause = (error as AdapterError).meta?.driverAdapterError?.cause;
    return {
      code: cause?.originalCode ?? 'unknown',
      message: cause?.originalMessage ?? String(error),
    };
  }
  return undefined;
}
