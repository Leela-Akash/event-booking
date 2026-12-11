import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import type { TransactionRunner, Tx } from '../TransactionRunner';

/** The client a repository should use: the open transaction if there is one, else the pool. */
export function clientFor(prisma: PrismaClient, tx?: Tx): PrismaClient | Prisma.TransactionClient {
  // Tx is opaque to services; this is the one place that knows what it really is.
  return tx ? (tx as unknown as Prisma.TransactionClient) : prisma;
}

export class PrismaTransactionRunner implements TransactionRunner {
  constructor(private readonly prisma: PrismaClient) {}

  run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    // Commits if work resolves, rolls back if it throws. The generous wait matters under
    // load: many simultaneous bookings queue for a pooled connection before their
    // transaction can start, and the default 2 seconds would turn that queue into errors.
    return this.prisma.$transaction((client) => work(client as unknown as Tx), {
      maxWait: 10_000,
      timeout: 10_000,
    });
  }
}
