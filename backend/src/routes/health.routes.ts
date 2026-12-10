import { Router } from 'express';

export function createHealthRouter(checkDatabase: () => Promise<void>): Router {
  const router = Router();

  router.get('/health', async (_req, res) => {
    try {
      await checkDatabase();
      res.status(200).json({ status: 'ok' });
    } catch (error) {
      console.error('Health check failed:', error);
      res.status(503).json({ status: 'unavailable' });
    }
  });

  return router;
}
