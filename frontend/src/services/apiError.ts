import type { ErrorDetail } from './types';

/** Codes the client itself makes up when there is no usable error body from the API. */
export const NETWORK_ERROR = 'NETWORK_ERROR';
export const UNEXPECTED_RESPONSE = 'UNEXPECTED_RESPONSE';

/**
 * Every failed request becomes one of these, whatever went wrong: an error the API reported,
 * a reply that was not the API's, or no reply at all (status 0).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ErrorDetail[];

  constructor(status: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const UNEXPECTED_MESSAGE = 'The server sent an unexpected response. Please try again.';

/** A reply that is not what the API promises, with the status it really came with. */
export function unexpectedResponse(status: number): ApiError {
  return new ApiError(status, UNEXPECTED_RESPONSE, UNEXPECTED_MESSAGE);
}
