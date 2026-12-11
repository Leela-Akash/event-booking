import express, { type Express } from 'express';
import type { AuthController } from './controllers/auth.controller';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { createAuthRouter } from './routes/auth.routes';
import { createHealthRouter } from './routes/health.routes';

export interface AppDependencies {
  checkDatabase: () => Promise<void>;
  auth: AuthController;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.use(express.json({ limit: '10kb' }));

  app.use('/api', createHealthRouter(deps.checkDatabase));
  app.use('/api/auth', createAuthRouter(deps.auth));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
