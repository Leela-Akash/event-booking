import type { NextFunction, Request, Response } from 'express';
import { notImplemented } from '../utils/notImplemented';

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  notImplemented('errorHandler', err, req, res, next);
}
