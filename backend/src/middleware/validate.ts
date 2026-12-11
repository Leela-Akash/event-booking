import type { RequestHandler } from 'express';
import type { z } from 'zod';

// SKELETON: lets every body through unchecked and unchanged. Replaced in the GREEN commit.
export function validateBody(schema: z.ZodType): RequestHandler {
  void schema;
  return (_req, _res, next) => {
    next();
  };
}
