import { loginSchema, registerSchema } from '../../src/schemas/auth.schemas';

const validRegister = { name: 'Akash', email: 'akash@example.com', password: 'SecurePass123' };

function issuePaths(result: ReturnType<typeof registerSchema.safeParse>): string[] {
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('registerSchema (T1 1.1)', () => {
  it('accepts a valid registration', () => {
    expect(registerSchema.safeParse(validRegister).success).toBe(true);
  });

  it.each([
    ['name missing', { email: validRegister.email, password: validRegister.password }, 'name'],
    ['name empty string', { ...validRegister, name: '' }, 'name'],
    // Trim runs before the length check, so a value that is empty after trimming must fail.
    ['name only spaces', { ...validRegister, name: '   ' }, 'name'],
    ['name too long', { ...validRegister, name: 'a'.repeat(101) }, 'name'],
    ['email missing', { name: validRegister.name, password: validRegister.password }, 'email'],
    ['email empty string', { ...validRegister, email: '' }, 'email'],
    ['email only spaces', { ...validRegister, email: '   ' }, 'email'],
    ['email malformed', { ...validRegister, email: 'not-an-email' }, 'email'],
    ['password missing', { name: validRegister.name, email: validRegister.email }, 'password'],
    ['password shorter than 8', { ...validRegister, password: 'Abc1234' }, 'password'],
    ['password without a digit', { ...validRegister, password: 'OnlyLetters' }, 'password'],
    ['password without a letter', { ...validRegister, password: '12345678' }, 'password'],
    [
      'password over 72 bytes (ASCII)',
      { ...validRegister, password: 'a1' + 'x'.repeat(71) },
      'password',
    ],
    // 37 two-byte characters + "1" = 75 bytes but only 38 characters: a length check on
    // characters would wrongly accept it, and bcrypt would silently truncate at 72 bytes.
    [
      'password over 72 bytes (multibyte)',
      { ...validRegister, password: 'é'.repeat(37) + '1' },
      'password',
    ],
  ])('rejects: %s', (_label, input, field) => {
    const result = registerSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain(field);
  });

  it('accepts the password boundaries: 8 bytes and exactly 72 bytes', () => {
    expect(registerSchema.safeParse({ ...validRegister, password: 'abcdefg1' }).success).toBe(true);
    expect(
      registerSchema.safeParse({ ...validRegister, password: 'a1' + 'x'.repeat(70) }).success,
    ).toBe(true);
  });

  it('rejects unknown keys such as role, so a client cannot ask for ADMIN', () => {
    const result = registerSchema.safeParse({ ...validRegister, role: 'ADMIN' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const unknownKeys = result.error.issues.find((issue) => issue.code === 'unrecognized_keys');
      expect(unknownKeys).toBeDefined();
      expect(unknownKeys).toMatchObject({ keys: ['role'] });
    }
  });
});

describe('registerSchema normalisation (T1 1.2)', () => {
  it('trims and lowercases the email', () => {
    const result = registerSchema.parse({ ...validRegister, email: '  Akash@Example.COM ' });
    expect(result.email).toBe('akash@example.com');
  });

  it('trims the name', () => {
    const result = registerSchema.parse({ ...validRegister, name: '  Akash  ' });
    expect(result.name).toBe('Akash');
  });

  it('leaves the password exactly as typed (spaces can be part of a password)', () => {
    const result = registerSchema.parse({ ...validRegister, password: ' Secret pass1 ' });
    expect(result.password).toBe(' Secret pass1 ');
  });
});

describe('loginSchema', () => {
  it('accepts valid credentials and normalises the email the same way as registration', () => {
    const result = loginSchema.parse({ email: ' Akash@Example.com ', password: 'whatever' });
    expect(result).toEqual({ email: 'akash@example.com', password: 'whatever' });
  });

  it.each([
    ['email missing', { password: 'x' }],
    ['email malformed', { email: 'nope', password: 'x' }],
    ['email only spaces', { email: '   ', password: 'x' }],
    ['password missing', { email: 'akash@example.com' }],
    ['password empty', { email: 'akash@example.com', password: '' }],
    ['unknown key', { email: 'akash@example.com', password: 'x', role: 'ADMIN' }],
  ])('rejects: %s', (_label, input) => {
    expect(loginSchema.safeParse(input).success).toBe(false);
  });
});
