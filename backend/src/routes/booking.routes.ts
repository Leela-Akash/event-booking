import { Router, type RequestHandler } from 'express';
import type { BookingController } from '../controllers/booking.controller';
import { validateBody, validateParams } from '../middleware/validate';
import { bookSchema } from '../schemas/booking.schemas';
import { idParamSchema } from '../schemas/common.schemas';

/**
 * Mounted at /api, so authenticate is applied per route: a router-wide one here would also
 * lock /api/health. Mounted before the events router so the two never both authenticate.
 */
export function createBookingRouter(
  controller: BookingController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.post(
    '/events/:id/book',
    authenticate,
    validateParams(idParamSchema),
    validateBody(bookSchema),
    controller.book,
  );
  router.get('/bookings/me', authenticate, controller.listMine);
  router.post(
    '/bookings/:id/cancel',
    authenticate,
    validateParams(idParamSchema),
    controller.cancel,
  );
  return router;
}
