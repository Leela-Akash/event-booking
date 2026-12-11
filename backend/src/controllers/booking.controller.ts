import type { Request, RequestHandler } from 'express';
import { AppError } from '../errors/AppError';
import type { BookingService } from '../services/BookingService';
import type { PublicUser } from '../types/user';

export interface BookingController {
  book: RequestHandler;
  cancel: RequestHandler;
  listMine: RequestHandler;
}

// authenticate always runs first; this keeps the controller safe if a route is ever wired
// without it, by refusing instead of booking for nobody.
function callerOf(req: Request): PublicUser {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}

/** Translates HTTP to service calls and back. No business rules, no database access. */
export function createBookingController(service: BookingService): BookingController {
  return {
    book: async (req, res) => {
      // The user comes from the verified token, never from the body.
      const booking = await service.book(callerOf(req).id, String(req.params.id), req.body);
      res.status(201).json({ data: booking });
    },

    cancel: async (req, res) => {
      // Owner only, decided in the service by the id from the verified token.
      const booking = await service.cancel(callerOf(req).id, String(req.params.id));
      res.status(200).json({ data: booking });
    },

    listMine: async (req, res) => {
      res.status(200).json({ data: await service.listMine(callerOf(req).id) });
    },
  };
}
