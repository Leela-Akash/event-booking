declare const transactionBrand: unique symbol;

/**
 * An opaque handle for one open database transaction. Services pass it back to repositories
 * and never look inside; only the Prisma implementation knows what it is.
 */
export interface Tx {
  readonly [transactionBrand]: true;
}

export interface TransactionRunner {
  /**
   * Runs the work in one transaction: it commits if the work resolves, and rolls everything
   * back if the work throws.
   */
  run<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
}
