/**
 * What the real backend says, word for word. The login and register tests reply with these, so
 * a screen that passes them shows what a user would really see. tests/contract/backendCopy.test.ts
 * proves each string is still in the backend's source, so this file cannot drift from it.
 */
export const BACKEND_ERRORS = {
  invalidCredentials: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
  rateLimited: { code: 'RATE_LIMITED', message: 'Too many attempts. Please try again later.' },
  emailTaken: { code: 'EMAIL_ALREADY_REGISTERED', message: 'This email is already registered' },
  validationFailed: { code: 'VALIDATION_ERROR', message: 'Request validation failed' },
  internal: {
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong. Please try again later.',
  },
} as const;

/** The messages the backend gives for a field, in the form's own words. */
export const BACKEND_FIELD_MESSAGES = {
  nameRequired: 'Name is required',
  nameTooLong: 'Name must be at most 100 characters',
  emailInvalid: 'Enter a valid email address',
  emailTooLong: 'Email must be at most 254 characters',
  passwordRequired: 'Password is required',
  passwordTooShort: 'Password must be at least 8 characters',
  passwordTooLong: 'Password must be at most 72 bytes',
  passwordNeedsLetter: 'Password must contain a letter',
  passwordNeedsDigit: 'Password must contain a digit',
  unknownField: 'Unknown field',
} as const;
