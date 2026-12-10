import express, { type Express } from 'express';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { createHealthRouter } from './routes/health.routes';

export interface AppDependencies {
  checkDatabase: () => Promise<void>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.use(express.json({ limit: '10kb' }));

  app.use('/api', createHealthRouter(deps.checkDatabase));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
