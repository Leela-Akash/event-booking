import bcrypt from 'bcryptjs';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../src/middleware/errorHandler';
import { requireAdmin } from '../../src/middleware/requireAdmin';
import { TokenService } from '../../src/utils/tokenService';
import { createTestContext, resetDatabase } from '../helpers/testApp';

const { prisma, app, container, env } = createTestContext();

const credentials = { name: 'Akash', email: 'akash@example.com', password: 'SecurePass123' };

const register = (body?: object) => request(app).post('/api/auth/register').send(body);
const login = (body?: object) => request(app).post('/api/auth/login').send(body);

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

function errorDetails(body: { error: { details?: Array<{ field: string }> } }) {
  return body.error.details ?? [];
}

describe('POST /api/auth/register (T1 1.12)', () => {
  it('creates a USER and answers 201 with only the public profile', async () => {
    const response = await register({ ...credentials, email: '  Akash@Example.COM ' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      data: {
        user: {
          id: expect.any(String),
          name: 'Akash',
          email: 'akash@example.com',
          role: 'USER',
          createdAt: expect.any(String),
        },
      },
    });
    const { createdAt } = response.body.data.user;
    expect(new Date(createdAt).toISOString()).toBe(createdAt);
  });

  it('never returns the password or its hash', async () => {
    const response = await register(credentials);

    const row = await prisma.user.findUniqueOrThrow({ where: { email: credentials.email } });
    const body = JSON.stringify(response.body);
    expect(body).not.toContain('passwordHash');
    expect(body).not.toContain('password_hash');
    expect(body).not.toContain(row.passwordHash);
    expect(body).not.toContain(credentials.password);
  });

  it('stores a real bcrypt hash at the configured cost, not the password', async () => {
    await register(credentials);

    const row = await prisma.user.findUniqueOrThrow({ where: { email: credentials.email } });
    const cost = String(env.bcryptRounds).padStart(2, '0');
    expect(row.passwordHash).toMatch(new RegExp(`^\\$2[aby]\\$${cost}\\$`));
    expect(row.passwordHash).not.toBe(credentials.password);
    await expect(bcrypt.compare(credentials.password, row.passwordHash)).resolves.toBe(true);
    await expect(bcrypt.compare('SomethingElse1', row.passwordHash)).resolves.toBe(false);
  });
});

describe('POST /api/auth/register, duplicates (T1 1.13)', () => {
  it('answers 409 EMAIL_ALREADY_REGISTERED for the same email', async () => {
    await register(credentials).expect(201);

    const response = await register(credentials);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'EMAIL_ALREADY_REGISTERED', message: expect.any(String) },
    });
    expect(await prisma.user.count()).toBe(1);
  });

  it('answers 409 when only the letter case differs', async () => {
    await register(credentials).expect(201);

    const response = await register({ ...credentials, email: 'AKASH@EXAMPLE.COM' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
    expect(await prisma.user.count()).toBe(1);
  });

  it('lets exactly one of two simultaneous registrations win, via the database constraint', async () => {
    const responses = await Promise.all([register(credentials), register(credentials)]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe('POST /api/auth/register, invalid input (T1 1.14)', () => {
  it.each([
    ['a password shorter than 8', { ...credentials, password: 'Short1a' }, 'password'],
    ['a password without a digit', { ...credentials, password: 'OnlyLettersHere' }, 'password'],
    ['a password without a letter', { ...credentials, password: '1234567890' }, 'password'],
    ['a password over 72 bytes', { ...credentials, password: 'a1' + 'x'.repeat(71) }, 'password'],
    ['a malformed email', { ...credentials, email: 'not-an-email' }, 'email'],
    ['a missing name', { email: credentials.email, password: credentials.password }, 'name'],
    ['a name of only spaces', { ...credentials, name: '   ' }, 'name'],
  ])('rejects %s with 400, naming the field, and creates no user', async (_label, body, field) => {
    const response = await register(body);

    expect(await prisma.user.count()).toBe(0);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(errorDetails(response.body)).toEqual(
      expect.arrayContaining([expect.objectContaining({ field, message: expect.any(String) })]),
    );
  });

  it('rejects a request with no body at all', async () => {
    const response = await register();

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('cannot be used to become an admin: role ADMIN is refused and no admin exists', async () => {
    const response = await register({ ...credentials, role: 'ADMIN' });

    // The database is checked first: a leaked admin account matters more than the status.
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(0);
    expect(await prisma.user.count()).toBe(0);
    expect(response.status).toBe(400);
    expect(errorDetails(response.body)).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'role' })]),
    );
  });
});

describe('POST /api/auth/login (T1 1.15)', () => {
  beforeEach(async () => {
    await register(credentials).expect(201);
  });

  it('answers 200 with a token that identifies the user', async () => {
    const response = await login({ email: credentials.email, password: credentials.password });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      token: expect.any(String),
      expiresIn: env.jwtExpiresInSeconds,
      user: {
        id: expect.any(String),
        name: 'Akash',
        email: 'akash@example.com',
        role: 'USER',
        createdAt: expect.any(String),
      },
    });
    expect(container.tokens.verify(response.body.data.token)).toEqual({
      userId: response.body.data.user.id,
      role: 'USER',
    });
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it('matches the email whatever its letter case', async () => {
    const response = await login({ email: 'AKASH@Example.COM', password: credentials.password });

    expect(response.status).toBe(200);
    expect(response.body.data.user.email).toBe('akash@example.com');
  });

  it('answers 401 INVALID_CREDENTIALS for a wrong password', async () => {
    const response = await login({ email: credentials.email, password: 'WrongPass999' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(response.body.data).toBeUndefined();
  });

  it('answers a wrong password and an unknown email with the very same response', async () => {
    const wrongPassword = await login({ email: credentials.email, password: 'WrongPass999' });
    const unknownEmail = await login({ email: 'nobody@example.com', password: 'WrongPass999' });

    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it.each([
    ['a missing password', { email: credentials.email }, 'password'],
    ['an empty password', { email: credentials.email, password: '' }, 'password'],
    ['a malformed email', { email: 'nope', password: 'x' }, 'email'],
  ])('rejects %s with 400', async (_label, body, field) => {
    const response = await login(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(errorDetails(response.body)).toEqual(
      expect.arrayContaining([expect.objectContaining({ field })]),
    );
  });
});

describe('protected routes (T1 1.16)', () => {
  // Throwaway routes that use the real authenticate and requireAdmin against the real
  // database, so no endpoint outside the brief is added to the public API.
  const protectedApp = express();
  protectedApp.get('/protected', container.authenticate, (req, res) => {
    res.json({ data: { id: req.user?.id, role: req.user?.role } });
  });
  protectedApp.get('/admin-only', container.authenticate, requireAdmin, (_req, res) => {
    res.json({ data: 'admin area' });
  });
  protectedApp.use(errorHandler);

  async function signUpAndLogin() {
    await register(credentials).expect(201);
    const response = await login({ email: credentials.email, password: credentials.password });
    return { token: response.body.data.token as string, userId: response.body.data.user.id };
  }

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  it.each(['/protected', '/admin-only'])('%s answers 401 without a token', async (path) => {
    const response = await request(protectedApp).get(path);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('answers 401 for a token that is not a JWT', async () => {
    const response = await request(protectedApp).get('/protected').set(bearer('garbage'));

    expect(response.status).toBe(401);
  });

  it('answers 401 for a token signed with another secret', async () => {
    const { userId } = await signUpAndLogin();
    const forged = new TokenService({
      secret: 'a-different-secret-that-is-long-enough-0123456789',
      expiresInSeconds: 3600,
    }).sign({ id: userId, role: 'ADMIN' });

    const response = await request(protectedApp).get('/admin-only').set(bearer(forged.token));

    expect(response.status).toBe(401);
  });

  it('answers 401 for an expired token', async () => {
    const { userId } = await signUpAndLogin();
    const twoHoursAgo = () => new Date(Date.now() - 2 * 3600 * 1000);
    const expired = new TokenService({
      secret: env.jwtSecret,
      expiresInSeconds: env.jwtExpiresInSeconds,
      clock: twoHoursAgo,
    }).sign({ id: userId, role: 'USER' });

    const response = await request(protectedApp).get('/protected').set(bearer(expired.token));

    expect(response.status).toBe(401);
  });

  it('answers 401 for a valid token whose user has been deleted', async () => {
    const { token, userId } = await signUpAndLogin();
    await prisma.user.delete({ where: { id: userId } });

    const response = await request(protectedApp).get('/protected').set(bearer(token));

    expect(response.status).toBe(401);
  });

  it('lets a signed-in user reach a protected route', async () => {
    const { token, userId } = await signUpAndLogin();

    const response = await request(protectedApp).get('/protected').set(bearer(token));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { id: userId, role: 'USER' } });
  });

  it('answers 403 FORBIDDEN when a USER reaches an admin route', async () => {
    const { token } = await signUpAndLogin();

    const response = await request(protectedApp).get('/admin-only').set(bearer(token));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('lets an ADMIN reach an admin route', async () => {
    const admin = await container.users.create({
      name: 'Admin',
      email: 'admin@example.com',
      passwordHash: await bcrypt.hash('AdminPass123', 4),
      role: 'ADMIN',
    });

    const response = await request(protectedApp)
      .get('/admin-only')
      .set(bearer(container.tokens.sign(admin).token));

    expect(response.status).toBe(200);
  });

  it('loses admin access the moment the admin is demoted, with the same token', async () => {
    const admin = await container.users.create({
      name: 'Admin',
      email: 'admin@example.com',
      passwordHash: await bcrypt.hash('AdminPass123', 4),
      role: 'ADMIN',
    });
    const { token } = container.tokens.sign(admin);
    await request(protectedApp).get('/admin-only').set(bearer(token)).expect(200);

    await prisma.user.update({ where: { id: admin.id }, data: { role: 'USER' } });
    const response = await request(protectedApp).get('/admin-only').set(bearer(token));

    expect(response.status).toBe(403);
  });
});
