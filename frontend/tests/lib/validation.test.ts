import { passwordRules, validateLogin, validateRegister } from '../../src/lib/validation';
import { BACKEND_FIELD_MESSAGES as MESSAGE } from '../msw/backendCopy';

const valid = { name: 'Asha Rao', email: 'asha@example.com', password: 'Secret123' };

describe('validateLogin', () => {
  it('finds nothing wrong with an email and a password', () => {
    expect(validateLogin({ email: 'asha@example.com', password: 'x' })).toEqual({});
  });

  it('says what the API says when both are empty', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({
      email: MESSAGE.emailInvalid,
      password: MESSAGE.passwordRequired,
    });
  });

  it.each(['asha', 'asha@', '@example.com', 'asha@example', 'asha example@x.com'])(
    'refuses %s as an email',
    (email) => {
      expect(validateLogin({ email, password: 'x' })).toEqual({ email: MESSAGE.emailInvalid });
    },
  );

  it('ignores spaces around the email, as the API does', () => {
    expect(validateLogin({ email: '  asha@example.com  ', password: 'x' })).toEqual({});
  });

  it('accepts a password of only spaces: login only checks that something was sent', () => {
    expect(validateLogin({ email: 'asha@example.com', password: '   ' })).toEqual({});
  });

  it('does not apply the registration strength rules to login', () => {
    expect(validateLogin({ email: 'asha@example.com', password: 'a' })).toEqual({});
  });
});

describe('validateRegister: name and email', () => {
  it('finds nothing wrong with a good form', () => {
    expect(validateRegister(valid)).toEqual({});
  });

  it.each(['', '   '])('requires a name, and a name of only spaces counts as none (%j)', (name) => {
    expect(validateRegister({ ...valid, name })).toEqual({ name: MESSAGE.nameRequired });
  });

  it('allows a name of exactly 100 characters, and refuses 101', () => {
    expect(validateRegister({ ...valid, name: 'a'.repeat(100) })).toEqual({});
    expect(validateRegister({ ...valid, name: 'a'.repeat(101) })).toEqual({
      name: MESSAGE.nameTooLong,
    });
  });

  it('counts a name without the spaces around it', () => {
    expect(validateRegister({ ...valid, name: `  ${'a'.repeat(100)}  ` })).toEqual({});
  });

  it('refuses an email that is not one, with the API wording', () => {
    expect(validateRegister({ ...valid, email: 'nope' })).toEqual({ email: MESSAGE.emailInvalid });
  });

  it('refuses an email longer than 254 characters, with the length message', () => {
    const email = `${'a'.repeat(250)}@example.com`;

    expect(validateRegister({ ...valid, email })).toEqual({ email: MESSAGE.emailTooLong });
  });

  it('reports every field that is wrong at once', () => {
    expect(validateRegister({ name: '', email: 'x', password: '' })).toEqual({
      name: MESSAGE.nameRequired,
      email: MESSAGE.emailInvalid,
      password: MESSAGE.passwordTooShort,
    });
  });
});

describe('validateRegister: password', () => {
  const passwordError = (password: string) => validateRegister({ ...valid, password }).password;

  it('accepts exactly 8 characters with a letter and a digit', () => {
    expect(passwordError('abcdefg1')).toBeUndefined();
  });

  it('refuses 7 characters', () => {
    expect(passwordError('abcde12')).toBe(MESSAGE.passwordTooShort);
  });

  it('needs a letter', () => {
    expect(passwordError('12345678')).toBe(MESSAGE.passwordNeedsLetter);
  });

  it('needs a digit', () => {
    expect(passwordError('abcdefgh')).toBe(MESSAGE.passwordNeedsDigit);
  });

  it('counts a letter that is not in the English alphabet', () => {
    expect(passwordError('пароль12')).toBeUndefined();
  });

  it('does not trim: spaces are part of a password and count towards its length', () => {
    expect(passwordError('a1      ')).toBeUndefined();
  });

  it('counts characters, not bytes, for the minimum: an emoji is one character', () => {
    // Seven characters, though 10 bytes: too short.
    expect(passwordError('😀1abcde')).toBe(MESSAGE.passwordTooShort);
    // Eight characters: long enough.
    expect(passwordError('😀1abcdef')).toBeUndefined();
  });

  it('counts bytes, not characters, for the maximum', () => {
    expect(passwordError(`${'a'.repeat(71)}1`)).toBeUndefined(); // 72 bytes
    expect(passwordError(`${'a'.repeat(72)}1`)).toBe(MESSAGE.passwordTooLong); // 73 bytes
    expect(passwordError(`${'é'.repeat(35)}1`)).toBeUndefined(); // 71 bytes, 36 characters
    expect(passwordError(`${'é'.repeat(36)}1`)).toBe(MESSAGE.passwordTooLong); // 73 bytes
  });

  it('gives the first rule that fails, in the order the API checks them', () => {
    expect(passwordError('')).toBe(MESSAGE.passwordTooShort);
    expect(passwordError('abc')).toBe(MESSAGE.passwordTooShort);
    expect(passwordError(`${'é'.repeat(40)}`)).toBe(MESSAGE.passwordTooLong);
  });
});

describe('passwordRules', () => {
  it('lists the rules in a fixed order, each with whether it is met', () => {
    expect(passwordRules('')).toEqual([
      { id: 'length', label: 'At least 8 characters', met: false },
      { id: 'letter', label: 'Contains a letter', met: false },
      { id: 'digit', label: 'Contains a digit', met: false },
      { id: 'bytes', label: 'At most 72 bytes', met: true },
    ]);
  });

  it('marks each rule as the password earns it', () => {
    const met = (password: string) =>
      passwordRules(password)
        .filter((r) => r.met)
        .map((r) => r.id);

    expect(met('abcdefgh')).toEqual(['length', 'letter', 'bytes']);
    expect(met('12345678')).toEqual(['length', 'digit', 'bytes']);
    expect(met('abcdefg1')).toEqual(['length', 'letter', 'digit', 'bytes']);
    expect(met(`${'a'.repeat(72)}1`)).toEqual(['length', 'letter', 'digit']);
  });
});

// The expectations in this block were taken from the backend's own schema (Zod 4.6.7,
// backend/src/schemas/auth.schemas.ts) by running the same inputs through it, not guessed.
describe('email: what the server does to it before it checks it', () => {
  it('lowercases first, so a letter that lowercases into an ASCII one is fine (the Kelvin sign)', () => {
    const email = 'Kate@example.com'; // lowercases to kate@example.com

    expect(validateLogin({ email, password: 'x' })).toEqual({});
    expect(validateRegister({ ...valid, email })).toEqual({});
  });

  it('measures the length after lowercasing: 127 dotted capital Is become 254 characters', () => {
    // "İ" lowercases to two characters, so the server finds this one too long and not "invalid".
    const email = `${'İ'.repeat(127)}@b.co`;

    expect(validateRegister({ ...valid, email })).toEqual({ email: MESSAGE.emailTooLong });
  });
});

describe('lengths are counted in characters, as the server counts them', () => {
  it('lets a name of 100 emoji through and refuses 101: an emoji is one character, two UTF-16 units', () => {
    expect(validateRegister({ ...valid, name: '😀'.repeat(60) })).toEqual({});
    expect(validateRegister({ ...valid, name: '😀'.repeat(100) })).toEqual({});
    expect(validateRegister({ ...valid, name: '😀'.repeat(101) })).toEqual({
      name: MESSAGE.nameTooLong,
    });
  });

  it('does not call an email "too long" for its UTF-16 length: 245 characters is not over 254', () => {
    // 285 UTF-16 units but 245 characters, and not an address either way: the server says
    // "invalid", and so must the form.
    const email = `${'a'.repeat(200)}${'😀'.repeat(40)}@b.co`;

    expect(validateRegister({ ...valid, email })).toEqual({ email: MESSAGE.emailInvalid });
  });
});
