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

function parse(schema: z.ZodType, input: unknown): unknown {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Request validation failed',
      toDetails(result.error),
    );
  }
  return result.data;
}

/**
 * Checks req.body against a zod schema. On success the body is replaced by the parsed
 * result, so handlers only ever see normalised, validated input. The details name fields
 * and rules but never echo the submitted values.
 */
export function validateBody(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    try {
      req.body = parse(schema, req.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Checks the query string. Express 5 exposes req.query as a read-only getter, so the parsed
 * result (typed numbers, dates, defaults) is installed over it as a plain property.
 */
export function validateQuery(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    try {
      const query = parse(schema, req.query);
      Object.defineProperty(req, 'query', {
        value: query,
        writable: true,
        configurable: true,
        enumerable: true,
      });
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Checks route parameters such as :id. The strings are already what handlers need. */
export function validateParams(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    try {
      parse(schema, req.params);
      next();
    } catch (error) {
      next(error);
    }
  };
}
