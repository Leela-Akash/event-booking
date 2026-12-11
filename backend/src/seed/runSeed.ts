import type { PrismaClient } from '../generated/prisma/client';
import { BcryptPasswordHasher } from '../utils/passwordHasher';
import type { Clock } from '../utils/clock';
import { parseSeedConfig } from './seedConfig';
import { buildSeedEvents } from './seedEvents';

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

/**
 * Creates the first admin and the demo events. Safe to run again: anything that already exists
 * is left exactly as it is, so a re-run never resets seats, prices, edits, users or bookings.
 *
 * The configuration is checked before the first write, and all writes happen in one
 * transaction, so a failure part-way leaves nothing behind.
 */
export async function runSeed({ prisma, env, clock }: SeedOptions): Promise<SeedSummary> {
  const config = parseSeedConfig(env);
  const now = clock();
  const events = buildSeedEvents(now);
  // Hashed before the transaction opens: bcrypt is deliberately slow, and a transaction should
  // not be held open for it.
  const passwordHash = await new BcryptPasswordHasher(config.bcryptRounds).hash(
    config.adminPassword,
  );

  return prisma.$transaction(
    async (tx) => {
      const existingAdmin = await tx.user.findUnique({ where: { email: config.adminEmail } });
      // Never promote someone silently: a USER who happens to share this email keeps their role.
      if (existingAdmin && existingAdmin.role !== 'ADMIN') {
        throw new Error(
          'ADMIN_EMAIL belongs to an existing non-admin user; refusing to promote it. ' +
            'Use a different ADMIN_EMAIL.',
        );
      }
      if (!existingAdmin) {
        await tx.user.create({
          data: {
            name: 'Administrator',
            email: config.adminEmail,
            passwordHash,
            role: 'ADMIN',
          },
        });
      }

      const present = await tx.event.findMany({
        where: { code: { in: events.map((event) => event.code) } },
        select: { code: true, startsAt: true },
      });
      const presentCodes = new Set(present.map((event) => event.code));
      const missing = events.filter((event) => !presentCodes.has(event.code));
      if (missing.length > 0) {
        await tx.event.createMany({
          data: missing.map((event) => ({ ...event, seatsAvailable: event.totalSeats })),
        });
      }

      return {
        admin: existingAdmin ? 'existing' : 'created',
        eventsCreated: missing.length,
        eventsExisting: present.length,
        // A started demo event stays as it is, bookings and all. It is only reported.
        expiredNotTouched: present
          .filter((event) => event.startsAt.getTime() <= now.getTime())
          .map((event) => event.code)
          .sort(),
      };
    },
    { maxWait: 10_000, timeout: 30_000 },
  );
}
