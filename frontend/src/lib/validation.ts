export interface LoginValues {
  email: string;
  password: string;
}

export interface RegisterValues {
  name: string;
  email: string;
  password: string;
}

/** A message per field that failed, or nothing for a field that is fine. */
export type FieldErrors<Field extends string> = Partial<Record<Field, string>>;

export interface PasswordRule {
  id: 'length' | 'letter' | 'digit' | 'bytes';
  /** Short wording for the checklist next to the field. */
  label: string;
  met: boolean;
}

/*
 * These are the backend's rules (backend/src/schemas/auth.schemas.ts) with its own wording, so a
 * mistake caught here reads exactly as it would if the server had caught it. The server stays the
 * authority: this only saves a round trip, and a rule that drifts is still caught there.
 */
const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MIN_PASSWORD_CHARACTERS = 8;
const MAX_PASSWORD_BYTES = 72;

const MESSAGE = {
  nameRequired: 'Name is required',
  nameTooLong: `Name must be at most ${MAX_NAME_LENGTH} characters`,
  emailInvalid: 'Enter a valid email address',
  emailTooLong: `Email must be at most ${MAX_EMAIL_LENGTH} characters`,
  passwordRequired: 'Password is required',
  passwordTooShort: `Password must be at least ${MIN_PASSWORD_CHARACTERS} characters`,
  passwordTooLong: `Password must be at most ${MAX_PASSWORD_BYTES} bytes`,
  passwordNeedsLetter: 'Password must contain a letter',
  passwordNeedsDigit: 'Password must contain a digit',
} as const;

/** The pattern Zod's `z.email()` uses on the backend, copied so both sides accept the same addresses. */
const EMAIL_PATTERN =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

const utf8 = new TextEncoder();

/** Characters as a person counts them (an emoji is one), not UTF-16 units. Zod's max() counts the same way. */
const characterCount = (value: string) => Array.from(value).length;
const byteCount = (value: string) => utf8.encode(value).length;
const hasLetter = (value: string) => /\p{L}/u.test(value);
const hasDigit = (value: string) => /\d/.test(value);

/**
 * The API trims an email and lowercases it before it checks the length and the shape, so spaces
 * around one are not a mistake, and a letter that lowercases into an ASCII one (the Kelvin sign
 * becomes "k") is fine. The same steps, in the same order, keep the two sides agreeing.
 */
function emailError(email: string): string | undefined {
  const normalised = email.trim().toLowerCase();
  if (characterCount(normalised) > MAX_EMAIL_LENGTH) return MESSAGE.emailTooLong;
  if (!EMAIL_PATTERN.test(normalised)) return MESSAGE.emailInvalid;
  return undefined;
}

/** The first rule that fails, in the order the API checks them. A password is never trimmed. */
function newPasswordError(password: string): string | undefined {
  if (characterCount(password) < MIN_PASSWORD_CHARACTERS) return MESSAGE.passwordTooShort;
  if (byteCount(password) > MAX_PASSWORD_BYTES) return MESSAGE.passwordTooLong;
  if (!hasLetter(password)) return MESSAGE.passwordNeedsLetter;
  if (!hasDigit(password)) return MESSAGE.passwordNeedsDigit;
  return undefined;
}

function nameError(name: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed.length === 0) return MESSAGE.nameRequired;
  if (characterCount(trimmed) > MAX_NAME_LENGTH) return MESSAGE.nameTooLong;
  return undefined;
}

function only<Field extends string>(
  entries: readonly (readonly [Field, string | undefined])[],
): FieldErrors<Field> {
  const errors: FieldErrors<Field> = {};
  for (const [field, message] of entries) {
    if (message !== undefined) errors[field] = message;
  }
  return errors;
}

/**
 * The rules the API applies to the login form. Login only checks that a password was sent:
 * the strength rules belong to registration, and an old account may predate them.
 */
export function validateLogin(values: LoginValues): FieldErrors<keyof LoginValues> {
  return only<keyof LoginValues>([
    ['email', emailError(values.email)],
    ['password', values.password.length === 0 ? MESSAGE.passwordRequired : undefined],
  ]);
}

/** The rules the API applies to registration. */
export function validateRegister(values: RegisterValues): FieldErrors<keyof RegisterValues> {
  return only<keyof RegisterValues>([
    ['name', nameError(values.name)],
    ['email', emailError(values.email)],
    ['password', newPasswordError(values.password)],
  ]);
}

/** The password rules one by one, for a live checklist, in a fixed order. */
export function passwordRules(password: string): PasswordRule[] {
  return [
    {
      id: 'length',
      label: `At least ${MIN_PASSWORD_CHARACTERS} characters`,
      met: characterCount(password) >= MIN_PASSWORD_CHARACTERS,
    },
    { id: 'letter', label: 'Contains a letter', met: hasLetter(password) },
    { id: 'digit', label: 'Contains a digit', met: hasDigit(password) },
    {
      id: 'bytes',
      label: `At most ${MAX_PASSWORD_BYTES} bytes`,
      met: byteCount(password) <= MAX_PASSWORD_BYTES,
    },
  ];
}
