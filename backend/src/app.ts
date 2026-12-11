import cors from 'cors';
import express, { type Express } from 'express';
import type { AuthController } from './controllers/auth.controller';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { createAuthRouter } from './routes/auth.routes';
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
  security: SecurityConfig;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  // SKELETON: allows every origin, sets no security headers and limits nothing.
  // Replaced in the GREEN commit.
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  app.use('/api', createHealthRouter(deps.checkDatabase));
  app.use('/api/auth', createAuthRouter(deps.auth));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
