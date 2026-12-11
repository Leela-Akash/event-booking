import { Router, type RequestHandler } from 'express';
import type { EventController } from '../controllers/event.controller';
import { requireAdmin } from '../middleware/requireAdmin';
import { validateBody, validateParams, validateQuery } from '../middleware/validate';
import { idParamSchema } from '../schemas/common.schemas';
import {
  addSeatsSchema,
  createEventSchema,
  listQuerySchema,
  searchQuerySchema,
  updateEventSchema,
} from '../schemas/event.schemas';

/** /api/events: every route needs a token; writing needs an admin. */
export function createEventRouter(
  controller: EventController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/', validateQuery(listQuerySchema), controller.listUpcoming);
  // Declared before /:id routes so "search" is never read as an id.
  router.get('/search', validateQuery(searchQuerySchema), controller.search);

  router.post('/', requireAdmin, validateBody(createEventSchema), controller.create);
  router.put(
    '/:id',
    requireAdmin,
    validateParams(idParamSchema),
    validateBody(updateEventSchema),
    controller.update,
  );
  router.delete('/:id', requireAdmin, validateParams(idParamSchema), controller.remove);
  router.post(
    '/:id/add-seats',
    requireAdmin,
    validateParams(idParamSchema),
    validateBody(addSeatsSchema),
    controller.addSeats,
  );
  return router;
}

/** /api/admin: administrators only, for views the public API hides. */
export function createAdminRouter(
  controller: EventController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use(authenticate, requireAdmin);
  router.get('/events', validateQuery(listQuerySchema), controller.listAll);
  return router;
}
