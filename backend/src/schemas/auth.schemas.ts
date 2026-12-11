import { z } from 'zod';

// The minimum counts characters (code points) so the message the user reads is accurate.
const MIN_PASSWORD_CHARACTERS = 8;
// The maximum counts bytes: bcrypt only reads the first 72 bytes, so a longer password
// would be silently weakened. Multibyte characters therefore use up the limit faster.
const MAX_PASSWORD_BYTES = 72;
const MAX_EMAIL_LENGTH = 254;

// Trim runs before the length check, so a value that is only spaces is rejected.
const name = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(100, 'Name must be at most 100 characters');

// Normalised once at the edge so registration and login always compare the same form.
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(MAX_EMAIL_LENGTH, `Email must be at most ${MAX_EMAIL_LENGTH} characters`)
  .pipe(z.email('Enter a valid email address'));

// Never trimmed: leading or trailing spaces can be a deliberate part of a password.
const newPassword = z
  .string()
  .refine((value) => Array.from(value).length >= MIN_PASSWORD_CHARACTERS, {
    message: `Password must be at least ${MIN_PASSWORD_CHARACTERS} characters`,
  })
  .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES, {
    message: `Password must be at most ${MAX_PASSWORD_BYTES} bytes`,
  })
  .refine((value) => /\p{L}/u.test(value), { message: 'Password must contain a letter' })
  .refine((value) => /\d/.test(value), { message: 'Password must contain a digit' });

// Strict objects: an unknown key such as "role" is a 400, never silently ignored.
export const registerSchema = z.strictObject({ name, email, password: newPassword });

export const loginSchema = z.strictObject({
  email,
  // Login only checks that something was sent; the strength rules apply at registration.
  password: z.string().min(1, 'Password is required'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
