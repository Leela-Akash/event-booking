import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../src/errors/AppError';
import { errorHandler } from '../../src/middleware/errorHandler';

function createResponse(headersSent = false) {
  const res = {
    headersSent,
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

function handle(error: unknown, res = createResponse()) {
  const next = jest.fn();
  errorHandler(error, {} as Request, res as unknown as Response, next as NextFunction);
  return { res, next };
}

describe('errorHandler', () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('maps an AppError to its status and the standard error body', () => {
    const { res } = handle(new AppError(409, 'EVENT_CODE_EXISTS', 'Event code already exists'));

    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({
      error: { code: 'EVENT_CODE_EXISTS', message: 'Event code already exists' },
    });
  });

  it('includes validation details when the AppError carries them', () => {
    const details = [{ field: 'tickets', message: 'Must be a whole number' }];
    const { res } = handle(new AppError(400, 'VALIDATION_ERROR', 'Invalid request', details));

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details },
    });
  });

  it('returns a generic 500 for unexpected errors without leaking internals', () => {
    const { res } = handle(new Error('connect ECONNREFUSED postgres://user:hunter2@db:5432/prod'));

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again later.' },
    });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  it('logs unexpected errors on the server side', () => {
    const failure = new Error('boom');
    handle(failure);

    expect(consoleError).toHaveBeenCalledWith(expect.anything(), failure);
  });

  it('maps malformed JSON bodies to a 400 validation error', () => {
    const parseFailure = Object.assign(new SyntaxError('Unexpected token'), {
      status: 400,
      type: 'entity.parse.failed',
    });
    const { res } = handle(parseFailure);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Request body is not valid JSON' },
    });
  });

  it('maps an oversized body to 413', () => {
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      type: 'entity.too.large',
    });
    const { res } = handle(tooLarge);

    expect(res.statusCode).toBe(413);
    expect(res.body).toEqual({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' },
    });
  });

  it('delegates to the default handler when the response has already started', () => {
    const failure = new Error('late failure');
    const { res, next } = handle(failure, createResponse(true));

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.body).toBeUndefined();
  });
});
