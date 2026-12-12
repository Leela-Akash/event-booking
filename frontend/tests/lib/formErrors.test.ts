import { ApiError, NETWORK_ERROR } from '../../src/services/apiError';
import { formErrorsFrom } from '../../src/lib/formErrors';
import { BACKEND_ERRORS as ERROR, BACKEND_FIELD_MESSAGES as MESSAGE } from '../msw/backendCopy';

const FIELDS = ['name', 'email', 'password'] as const;
const apiError = (entry: { code: string; message: string }, status: number, details?: never) =>
  new ApiError(status, entry.code, entry.message, details);

describe('formErrorsFrom: details of a validation error', () => {
  it('puts each message next to the field it is about', () => {
    const error = new ApiError(400, ERROR.validationFailed.code, ERROR.validationFailed.message, [
      { field: 'email', message: MESSAGE.emailInvalid },
      { field: 'password', message: MESSAGE.passwordNeedsDigit },
    ]);

    expect(formErrorsFrom(error, { fields: FIELDS })).toEqual({
      form: null,
      fields: { email: MESSAGE.emailInvalid, password: MESSAGE.passwordNeedsDigit },
    });
  });

  it('keeps the first message when a field has several, as the API lists them in rule order', () => {
    const error = new ApiError(400, ERROR.validationFailed.code, ERROR.validationFailed.message, [
      { field: 'password', message: MESSAGE.passwordNeedsLetter },
      { field: 'password', message: MESSAGE.passwordNeedsDigit },
    ]);

    expect(formErrorsFrom(error, { fields: FIELDS }).fields).toEqual({
      password: MESSAGE.passwordNeedsLetter,
    });
  });

  it('shows a detail about a field this form does not have as a message for the whole form', () => {
    const error = new ApiError(400, ERROR.validationFailed.code, ERROR.validationFailed.message, [
      { field: 'role', message: MESSAGE.unknownField },
      { field: 'email', message: MESSAGE.emailInvalid },
    ]);

    expect(formErrorsFrom(error, { fields: FIELDS })).toEqual({
      form: ERROR.validationFailed.message,
      fields: { email: MESSAGE.emailInvalid },
    });
  });

  it('shows the message for the whole form when there are no details to place', () => {
    const error = apiError(ERROR.validationFailed, 400);

    expect(formErrorsFrom(error, { fields: FIELDS })).toEqual({
      form: ERROR.validationFailed.message,
      fields: {},
    });
  });
});

describe('formErrorsFrom: other failures', () => {
  it('puts a code that belongs to one field on that field', () => {
    const error = apiError(ERROR.emailTaken, 409);

    expect(
      formErrorsFrom(error, { fields: FIELDS, codeToField: { EMAIL_ALREADY_REGISTERED: 'email' } }),
    ).toEqual({ form: null, fields: { email: ERROR.emailTaken.message } });
  });

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
    'does not mistake the code "%s" for a field: it is a word every object has, not a code in the map',
    (code) => {
      const error = new ApiError(500, code, 'The server said something odd');

      expect(
        formErrorsFrom(error, {
          fields: FIELDS,
          codeToField: { EMAIL_ALREADY_REGISTERED: 'email' },
        }),
      ).toEqual({ form: 'The server said something odd', fields: {} });
    },
  );

  it.each([
    ['wrong credentials', ERROR.invalidCredentials, 401],
    ['too many attempts', ERROR.rateLimited, 429],
    ['a server failure', ERROR.internal, 500],
  ] as const)('shows %s as the API worded it, for the whole form', (_name, entry, status) => {
    expect(formErrorsFrom(apiError(entry, status), { fields: FIELDS })).toEqual({
      form: entry.message,
      fields: {},
    });
  });

  it('shows what the client says when the server could not be reached', () => {
    const error = new ApiError(
      0,
      NETWORK_ERROR,
      'Could not reach the server. Check your connection and try again.',
    );

    expect(formErrorsFrom(error, { fields: FIELDS }).form).toBe(
      'Could not reach the server. Check your connection and try again.',
    );
  });

  it('gives a plain message for something that is not an API error at all', () => {
    expect(formErrorsFrom(new TypeError('boom'), { fields: FIELDS })).toEqual({
      form: 'Something went wrong. Please try again.',
      fields: {},
    });
  });
});
