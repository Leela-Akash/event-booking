import { loadEnv } from '../../src/config/env';

const validSource = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking_test',
  JWT_SECRET: 'a-secret-that-is-at-least-thirty-two-characters-long',
};

const without = (key: keyof typeof validSource) =>
  Object.fromEntries(Object.entries(validSource).filter(([name]) => name !== key));

describe('loadEnv', () => {
  it('returns typed configuration with defaults for optional values', () => {
    const env = loadEnv(validSource);

    expect(env).toEqual({
      nodeEnv: 'test',
      port: 3000,
      databaseUrl: validSource.DATABASE_URL,
      jwtSecret: validSource.JWT_SECRET,
      jwtExpiresInSeconds: 3600,
      bcryptRounds: 12,
      corsOrigins: [],
    });
  });

  it('parses numeric and list values', () => {
    const env = loadEnv({
      ...validSource,
      PORT: '8080',
      JWT_EXPIRES_IN_SECONDS: '900',
      BCRYPT_ROUNDS: '4',
      CORS_ORIGINS: 'http://localhost:5173, https://app.example.com',
    });

    expect(env.port).toBe(8080);
    expect(env.jwtExpiresInSeconds).toBe(900);
    expect(env.bcryptRounds).toBe(4);
    expect(env.corsOrigins).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('fails with a clear message when JWT_SECRET is missing', () => {
    expect(() => loadEnv(without('JWT_SECRET'))).toThrow(/JWT_SECRET/);
  });

  it('fails when JWT_SECRET is shorter than 32 characters', () => {
    expect(() => loadEnv({ ...validSource, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/);
  });

  it('fails when DATABASE_URL is missing', () => {
    expect(() => loadEnv(without('DATABASE_URL'))).toThrow(/DATABASE_URL/);
  });

  it('never includes the secret value in its error message', () => {
    try {
      loadEnv({ ...validSource, JWT_SECRET: 'short-secret', PORT: 'not-a-number' });
      throw new Error('expected loadEnv to throw');
    } catch (error) {
      expect((error as Error).message).not.toContain('short-secret');
    }
  });
});
