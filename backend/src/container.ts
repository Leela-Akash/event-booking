import type { RequestHandler } from 'express';
import type { AppDependencies } from './app';
import type { Env } from './config/env';
import { createAuthController } from './controllers/auth.controller';
import { createBookingController } from './controllers/booking.controller';
import { createEventController } from './controllers/event.controller';
import type { PrismaClient } from './generated/prisma/client';
import { authenticate } from './middleware/authenticate';
import type { UserRepository } from './repositories/UserRepository';
import { PrismaBookingRepository } from './repositories/prisma/PrismaBookingRepository';
import { PrismaEventRepository } from './repositories/prisma/PrismaEventRepository';
import { PrismaTransactionRunner } from './repositories/prisma/PrismaTransactionRunner';
import { PrismaUserRepository } from './repositories/prisma/PrismaUserRepository';
import { AuthService } from './services/AuthService';
import { BookingService } from './services/BookingService';
import { EventService } from './services/EventService';
import { generateBookingReference } from './utils/bookingReference';
import { systemClock, type Clock } from './utils/clock';
import { BcryptPasswordHasher } from './utils/passwordHasher';
import { TokenService } from './utils/tokenService';

export interface Container {
  app: AppDependencies;
  tokens: TokenService;
  users: UserRepository;
  authenticate: RequestHandler;
}

export interface ContainerOptions {
  env: Env;
  prisma: PrismaClient;
  clock?: Clock;
}

/** The composition root: the only place where concrete classes are chosen and wired. */
export function createContainer({ env, prisma, clock = systemClock }: ContainerOptions): Container {
  const users = new PrismaUserRepository(prisma);
  const hasher = new BcryptPasswordHasher(env.bcryptRounds);
  const tokens = new TokenService({
    secret: env.jwtSecret,
    expiresInSeconds: env.jwtExpiresInSeconds,
    clock,
  });
  const authService = new AuthService(users, hasher, tokens);
  const eventRepository = new PrismaEventRepository(prisma);
  const eventService = new EventService(eventRepository, clock);
  const bookingService = new BookingService(
    eventRepository,
    new PrismaBookingRepository(prisma),
    new PrismaTransactionRunner(prisma),
    clock,
    () => generateBookingReference(),
  );
  const requireLogin = authenticate({ tokens, users });

  return {
    app: {
      checkDatabase: async () => {
        await prisma.$queryRaw`SELECT 1`;
      },
      auth: createAuthController(authService),
      events: createEventController(eventService),
      bookings: createBookingController(bookingService),
      authenticate: requireLogin,
      security: {
        corsOrigins: env.corsOrigins,
        // The suites make dozens of auth requests from one address, so tests get a high
        // ceiling; the dedicated rate-limit test builds its own app with a low one.
        authRateLimit:
          env.nodeEnv === 'test'
            ? { windowMs: 60_000, limit: 10_000 }
            : { windowMs: 15 * 60_000, limit: 10 },
        // Behind Render's proxy the real client is one hop away. Without this every user
        // would share the proxy's address, and so share one rate-limit budget.
        trustProxy: env.nodeEnv === 'production' ? 1 : false,
      },
    },
    tokens,
    users,
    authenticate: requireLogin,
  };
}
