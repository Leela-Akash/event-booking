import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { AppError } from '../errors/AppError';

function toDetails(error: z.ZodError): Array<{ field: string; message: string }> {
  return error.issues.flatMap((issue) => {
    // One entry per unknown key, so the client sees exactly which field was refused.
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        field: [...issue.path, key].join('.'),
        message: 'Unknown field',
      }));
    }
    return [{ field: issue.path.join('.'), message: issue.message }];
  });
}

/**
 * Checks req.body against a zod schema. On success the body is replaced by the parsed
 * result, so handlers only ever see normalised, validated input. The details name fields
 * and rules but never echo the submitted values.
 */
export function validateBody(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', toDetails(result.error)),
      );
    }
    req.body = result.data;
    next();
  };
}
