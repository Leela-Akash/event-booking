import type { RequestHandler } from 'express';

// SKELETON: a naive first draft that treats every caller as an admin. Replaced in the
// GREEN commit.
export const requireAdmin: RequestHandler = (_req, _res, next) => {
  next();
};
