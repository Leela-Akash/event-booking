import { config } from 'dotenv';
import { createPrismaClient } from '../repositories/prisma/client';
import { systemClock } from '../utils/clock';
import { runSeed, type SeedSummary } from './runSeed';

export interface CliDeps {
  /** Runs the seed with the given environment. */
  seed: (env: NodeJS.ProcessEnv) => Promise<SeedSummary>;
  log: (message: string) => void;
  error: (message: string) => void;
}

/**
 * Prints what the seed did and returns the process exit code: 0 on success, 1 on failure.
 * It prints the summary or the error message, never any environment value, so the password
 * cannot reach the terminal or a CI log.
 */
export async function runCli(env: NodeJS.ProcessEnv, deps: CliDeps): Promise<number> {
  try {
    const summary = await deps.seed(env);
    deps.log(`Admin: ${summary.admin}`);
    deps.log(`Events: ${summary.eventsCreated} created, ${summary.eventsExisting} already present`);
    if (summary.expiredNotTouched.length > 0) {
      deps.log(`Events expired, not touched: ${summary.expiredNotTouched.join(', ')}`);
    }
    return 0;
  } catch (error) {
    deps.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

/** `npm run seed`: the thin wrapper that connects the real database and the real clock. */
async function main(): Promise<void> {
  config({ quiet: true });
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('Seed failed: DATABASE_URL is required');
    process.exitCode = 1;
    return;
  }
  const prisma = createPrismaClient(databaseUrl);
  try {
    process.exitCode = await runCli(process.env, {
      seed: (env) => runSeed({ prisma, env, clock: systemClock }),
      log: (message) => console.log(message),
      error: (message) => console.error(message),
    });
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) void main();
