import type { RequestHandler } from 'express';
import { AppError } from '../errors/AppError';

/** Must run after authenticate. Fails closed: with no req.user it denies, never allows. */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
  }
  if (req.user.role !== 'ADMIN') {
    return next(new AppError(403, 'FORBIDDEN', 'Administrator access required'));
  }
  next();
};
