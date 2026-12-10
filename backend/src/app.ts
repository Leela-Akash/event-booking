import express, { type Express } from 'express';

export interface AppDependencies {
  checkDatabase: () => Promise<void>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.locals.deps = deps;
  app.use(express.json({ limit: '10kb' }));
  return app;
}
