import { parseSeedConfig } from '../../src/seed/seedConfig';

const valid = { ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'SeedAdmin123' };

function messageOf(env: NodeJS.ProcessEnv): string {
  try {
    parseSeedConfig(env);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

describe('parseSeedConfig accepts (12.1)', () => {
  it('a complete configuration', () => {
    expect(parseSeedConfig(valid)).toEqual({
      adminEmail: 'admin@example.com',
      adminPassword: 'SeedAdmin123',
      bcryptRounds: 12,
    });
  });

  it('trims and lowercases the email, so it matches how login looks it up', () => {
    const config = parseSeedConfig({ ...valid, ADMIN_EMAIL: '  Admin@Example.COM ' });

    expect(config.adminEmail).toBe('admin@example.com');
  });

  it('keeps the password exactly as given, spaces included', () => {
    const config = parseSeedConfig({ ...valid, ADMIN_PASSWORD: ' Seed Admin 123 ' });

    expect(config.adminPassword).toBe(' Seed Admin 123 ');
  });

  it('reads the bcrypt cost from BCRYPT_ROUNDS, and defaults to 12', () => {
    expect(parseSeedConfig({ ...valid, BCRYPT_ROUNDS: '11' }).bcryptRounds).toBe(11);
    expect(parseSeedConfig(valid).bcryptRounds).toBe(12);
  });
});

describe('parseSeedConfig bcrypt cost: 10 to 14, or lower only in test (12.1)', () => {
  it.each(['10', '12', '14'])('accepts %s outside the test environment', (rounds) => {
    const config = parseSeedConfig({ ...valid, NODE_ENV: 'production', BCRYPT_ROUNDS: rounds });

    expect(config.bcryptRounds).toBe(Number(rounds));
  });

  it.each([
    ['unset', undefined],
    ['development', 'development'],
    ['production', 'production'],
  ])('rejects a cost below 10 when NODE_ENV is %s, saying why', (_label, nodeEnv) => {
    for (const rounds of ['4', '9']) {
      expect(() => parseSeedConfig({ ...valid, NODE_ENV: nodeEnv, BCRYPT_ROUNDS: rounds })).toThrow(
        /BCRYPT_ROUNDS.*at least 10/,
      );
    }
  });

  it('allows a cost below 10 only when NODE_ENV is "test"', () => {
    const config = parseSeedConfig({ ...valid, NODE_ENV: 'test', BCRYPT_ROUNDS: '4' });

    expect(config.bcryptRounds).toBe(4);
  });

  it.each(['15', '31', '100'])('rejects %s in every environment: seeding would hang', (rounds) => {
    for (const nodeEnv of [undefined, 'test', 'production']) {
      expect(() => parseSeedConfig({ ...valid, NODE_ENV: nodeEnv, BCRYPT_ROUNDS: rounds })).toThrow(
        /BCRYPT_ROUNDS.*at most 14/,
      );
    }
  });

  it('keeps the default of 12 whatever NODE_ENV is', () => {
    for (const nodeEnv of [undefined, 'test', 'development', 'production']) {
      expect(parseSeedConfig({ ...valid, NODE_ENV: nodeEnv }).bcryptRounds).toBe(12);
    }
  });
});

describe('parseSeedConfig rejects (12.1)', () => {
  it.each([
    ['a missing ADMIN_EMAIL', { ADMIN_PASSWORD: valid.ADMIN_PASSWORD }, 'ADMIN_EMAIL'],
    ['an empty ADMIN_EMAIL', { ...valid, ADMIN_EMAIL: '' }, 'ADMIN_EMAIL'],
    ['a missing ADMIN_PASSWORD', { ADMIN_EMAIL: valid.ADMIN_EMAIL }, 'ADMIN_PASSWORD'],
    ['an empty ADMIN_PASSWORD', { ...valid, ADMIN_PASSWORD: '' }, 'ADMIN_PASSWORD'],
    ['an email without a domain', { ...valid, ADMIN_EMAIL: 'admin@' }, 'ADMIN_EMAIL'],
    ['an email without an @', { ...valid, ADMIN_EMAIL: 'not-an-email' }, 'ADMIN_EMAIL'],
    ['a password under 8 characters', { ...valid, ADMIN_PASSWORD: 'Short1' }, 'ADMIN_PASSWORD'],
    ['a password with no digit', { ...valid, ADMIN_PASSWORD: 'NoDigitsHere' }, 'ADMIN_PASSWORD'],
    ['a password with no letter', { ...valid, ADMIN_PASSWORD: '1234567890' }, 'ADMIN_PASSWORD'],
    ['a password of only spaces', { ...valid, ADMIN_PASSWORD: '          ' }, 'ADMIN_PASSWORD'],
    [
      'a password over 72 bytes',
      { ...valid, ADMIN_PASSWORD: `${'a'.repeat(72)}1` },
      'ADMIN_PASSWORD',
    ],
    ['a BCRYPT_ROUNDS that is not a number', { ...valid, BCRYPT_ROUNDS: 'abc' }, 'BCRYPT_ROUNDS'],
  ])('%s, naming the variable', (_label, env, variable) => {
    expect(() => parseSeedConfig(env)).toThrow(variable);
  });

  it('reports every problem at once, so one run is enough to fix the configuration', () => {
    const message = messageOf({});

    expect(message).toContain('ADMIN_EMAIL');
    expect(message).toContain('ADMIN_PASSWORD');
  });

  it('never repeats the password in the message', () => {
    const password = 'weakpassword';

    const message = messageOf({ ...valid, ADMIN_PASSWORD: password });

    // The message must exist, so a skeleton that throws nothing cannot pass this by accident.
    expect(message).toContain('ADMIN_PASSWORD');
    expect(message).not.toContain(password);
  });
});
