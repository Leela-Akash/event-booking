import { createApp, type AppDependencies } from '../../src/app';
import { loadEnv } from '../../src/config/env';
import { createContainer } from '../../src/container';
import type { PrismaClient } from '../../src/generated/prisma/client';
import { createPrismaClient } from '../../src/repositories/prisma/client';
import type { Clock } from '../../src/utils/clock';

/**
 * The real application wired to the real test database. globalSetup has already refused to
 * run unless DATABASE_URL points at a *_test database on a local or CI host.
 */
export function createTestContext(options: { clock?: Clock } = {}) {
  const env = loadEnv(process.env);
  const prisma = createPrismaClient(env.databaseUrl);
  const container = createContainer({ env, prisma, clock: options.clock });
  const app = createApp(container.app);
  return { env, prisma, container, app };
}

/** The same application with some dependencies replaced, e.g. a failing health check. */
export function createAppWith(
  context: ReturnType<typeof createTestContext>,
  overrides: Partial<AppDependencies>,
) {
  return createApp({ ...context.container.app, ...overrides });
}

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "bookings", "events", "users" RESTART IDENTITY CASCADE',
  );
}
