import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { AuthController } from './controllers/auth.controller';
import type { BookingController } from './controllers/booking.controller';
import type { EventController } from './controllers/event.controller';
import { AppError } from './errors/AppError';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { createAuthRouter } from './routes/auth.routes';
import { createBookingRouter } from './routes/booking.routes';
import { createAdminRouter, createEventRouter } from './routes/event.routes';
import { createHealthRouter } from './routes/health.routes';

export interface SecurityConfig {
  /** Browser origins allowed to call the API. Anything else gets no CORS headers. */
  corsOrigins: string[];
  /** At most `limit` register or login attempts per client address per window. */
  authRateLimit: { windowMs: number; limit: number };
  /** How many proxy hops to trust when reading the client address (Render adds one). */
  trustProxy: number | false;
}

export interface AppDependencies {
  checkDatabase: () => Promise<void>;
  auth: AuthController;
  events: EventController;
  bookings: BookingController;
  /** Loads the caller from a Bearer token; guards every route that needs a login. */
  authenticate: RequestHandler;
  security: SecurityConfig;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  const { corsOrigins, authRateLimit, trustProxy } = deps.security;

  // Without this, behind a proxy every client appears to share the proxy's address.
  app.set('trust proxy', trustProxy);
  // Security headers, and no X-Powered-By announcing the framework.
  app.use(helmet());
  // An allow-list, never a wildcard: the token travels in an Authorization header. A
  // request from any other origin gets no CORS headers, so the browser blocks it.
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: '10kb' }));

  // Created per app so each app (and each test) has its own counters. Applied to the auth
  // routes only: they are the ones worth brute-forcing.
  const authLimiter = rateLimit({
    windowMs: authRateLimit.windowMs,
    limit: authRateLimit.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please try again later.'));
    },
  });

  app.use('/api', createHealthRouter(deps.checkDatabase));
  app.use('/api/auth', authLimiter, createAuthRouter(deps.auth));
  // Before the events router, which authenticates everything under /api/events: this one
  // handles /api/events/:id/book itself, so the token is checked once.
  app.use('/api', createBookingRouter(deps.bookings, deps.authenticate));
  app.use('/api/events', createEventRouter(deps.events, deps.authenticate));
  app.use('/api/admin', createAdminRouter(deps.events, deps.authenticate));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
