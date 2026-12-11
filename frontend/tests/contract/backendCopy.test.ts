import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BACKEND_ERRORS, BACKEND_FIELD_MESSAGES } from '../msw/backendCopy';

const backend = (file: string) => resolve(__dirname, '../../../backend/src', file);

/**
 * The source with its numeric constants filled in, so a message written as
 * `Password must be at least ${MIN_PASSWORD_CHARACTERS} characters` reads as the sentence a user sees.
 */
function readSource(file: string): string {
  const text = readFileSync(backend(file), 'utf8');
  const constants = Object.fromEntries(
    [...text.matchAll(/const (\w+) = (\d+);/g)].map(([, name, value]) => [name, value]),
  );
  return text.replace(/\$\{(\w+)\}/g, (whole, name: string) => constants[name] ?? whole);
}

describe('the copy the frontend tests rely on is still what the backend says', () => {
  const sources = {
    auth: readSource('schemas/auth.schemas.ts'),
    service: readSource('services/AuthService.ts'),
    app: readSource('app.ts'),
    validate: readSource('middleware/validate.ts'),
    errors: readSource('middleware/errorHandler.ts'),
  };

  it.each([
    ['INVALID_CREDENTIALS', BACKEND_ERRORS.invalidCredentials, 'service'],
    ['EMAIL_ALREADY_REGISTERED', BACKEND_ERRORS.emailTaken, 'service'],
    ['RATE_LIMITED', BACKEND_ERRORS.rateLimited, 'app'],
    ['VALIDATION_ERROR', BACKEND_ERRORS.validationFailed, 'validate'],
    ['INTERNAL_ERROR', BACKEND_ERRORS.internal, 'errors'],
  ] as const)('%s keeps its code and its message', (_name, entry, where) => {
    expect(sources[where]).toContain(entry.code);
    expect(sources[where]).toContain(entry.message);
  });

  it.each(Object.entries(BACKEND_FIELD_MESSAGES))(
    'field message %s is still sent',
    (_key, message) => {
      const everywhere = Object.values(sources).join('\n');
      expect(everywhere).toContain(message);
    },
  );
});
