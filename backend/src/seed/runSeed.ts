import type { PrismaClient } from '../generated/prisma/client';
import type { Clock } from '../utils/clock';

export interface SeedOptions {
  prisma: PrismaClient;
  /** The process environment: ADMIN_EMAIL, ADMIN_PASSWORD and optionally BCRYPT_ROUNDS. */
  env: NodeJS.ProcessEnv;
  clock: Clock;
}

export interface SeedSummary {
  admin: 'created' | 'existing';
  eventsCreated: number;
  /** Seeded events already in the database. They are left exactly as they are. */
  eventsExisting: number;
  /** Codes of existing seeded events that have already started: "expired, not touched". */
  expiredNotTouched: string[];
}

// SKELETON: writes nothing and reports nothing done. Replaced in the GREEN commit of the seed
// group.
export async function runSeed(options: SeedOptions): Promise<SeedSummary> {
  void options;
  return { admin: 'existing', eventsCreated: 0, eventsExisting: 0, expiredNotTouched: [] };
}
