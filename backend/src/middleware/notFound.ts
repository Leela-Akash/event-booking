import type { Request } from 'express';
import { AppError } from '../errors/AppError';

export function notFound(req: Request): never {
  throw new AppError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.path} not found`);
}
