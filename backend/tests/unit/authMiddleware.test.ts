import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../src/errors/AppError';
import { authenticate } from '../../src/middleware/authenticate';
import { requireAdmin } from '../../src/middleware/requireAdmin';
import type { Role, User } from '../../src/types/user';
import { TokenService } from '../../src/utils/tokenService';
import { InMemoryUserRepository } from '../helpers/fakes';

const SECRET = 'unit-test-secret-0123456789abcdef-0123456789';
const START = new Date('2027-01-01T00:00:00.000Z');

type Next = jest.Mock<(error?: unknown) => void>;

function tokenServiceAt(now: Date): TokenService {
  return new TokenService({ secret: SECRET, expiresInSeconds: 3600, clock: () => now });
}

async function setup() {
  const users = new InMemoryUserRepository();
  const tokens = tokenServiceAt(START);
  const findById = jest.spyOn(users, 'findById');
  const handler = authenticate({ tokens, users });

  async function addUser(role: Role = 'USER'): Promise<User> {
    return users.create({
      name: 'Akash',
      email: `${role.toLowerCase()}@example.com`,
      passwordHash: 'stored-hash-value',
      role,
    });
  }

  return { users, tokens, findById, handler, addUser };
}

async function run(handler: RequestHandler, authorization?: string) {
  const req = {
    headers: authorization === undefined ? {} : { authorization },
  } as unknown as Request;
  const next: Next = jest.fn();
  await handler(req, {} as Response, next);
  return { req, next };
}

function expectError(next: Next, status: number, code: string): void {
  expect(next).toHaveBeenCalledTimes(1);
  const error: unknown = next.mock.calls[0]?.[0];
  expect(error).toBeInstanceOf(AppError);
  expect(error).toMatchObject({ status, code });
}

function expectPassedThrough(next: Next): void {
  expect(next).toHaveBeenCalledTimes(1);
  expect(next).toHaveBeenCalledWith();
}

describe('authenticate (T1 1.10)', () => {
  it.each([
    ['no Authorization header', undefined],
    ['an empty header', ''],
    ['a Basic scheme', 'Basic dXNlcjpwYXNz'],
    ['an unknown scheme', 'Token abc.def.ghi'],
    ['Bearer with no token', 'Bearer'],
    ['Bearer followed only by a space', 'Bearer '],
    ['Bearer with two tokens', 'Bearer abc.def.ghi extra'],
  ])('refuses %s with 401', async (_label, header) => {
    const { handler } = await setup();

    const { next } = await run(handler, header);

    expectError(next, 401, 'UNAUTHORIZED');
  });

  it('refuses a token that is not a real JWT, without touching the database', async () => {
    const { handler, findById } = await setup();

    const { next } = await run(handler, 'Bearer not-a-real-token');

    expectError(next, 401, 'UNAUTHORIZED');
    expect(findById).not.toHaveBeenCalled();
  });

  it('refuses an expired token', async () => {
    const { handler, addUser } = await setup();
    const user = await addUser();
    const { token } = tokenServiceAt(new Date(START.getTime() - 2 * 3600 * 1000)).sign(user);

    const { next } = await run(handler, `Bearer ${token}`);

    expectError(next, 401, 'UNAUTHORIZED');
  });

  it('refuses a valid token whose user no longer exists', async () => {
    const { handler, addUser, tokens, users } = await setup();
    const user = await addUser();
    const { token } = tokens.sign(user);
    users.remove(user.id);

    const { next } = await run(handler, `Bearer ${token}`);

    expectError(next, 401, 'UNAUTHORIZED');
  });

  it('accepts a valid token and sets req.user without a passwordHash', async () => {
    const { handler, addUser, tokens } = await setup();
    const user = await addUser();
    const { token } = tokens.sign(user);

    const { req, next } = await run(handler, `Bearer ${token}`);

    expectPassedThrough(next);
    expect(req.user).toEqual({
      id: user.id,
      name: 'Akash',
      email: 'user@example.com',
      role: 'USER',
      createdAt: user.createdAt,
    });
    expect(req.user).not.toHaveProperty('passwordHash');
  });

  it('accepts the Bearer scheme in any letter case', async () => {
    const { handler, addUser, tokens } = await setup();
    const user = await addUser();
    const { token } = tokens.sign(user);

    const { req, next } = await run(handler, `bearer ${token}`);

    expectPassedThrough(next);
    expect(req.user?.id).toBe(user.id);
  });

  it('takes the role from the database, so a promotion is not needed in the token', async () => {
    const { handler, addUser, tokens } = await setup();
    const admin = await addUser('ADMIN');
    const { token } = tokens.sign({ id: admin.id, role: 'USER' });

    const { req } = await run(handler, `Bearer ${token}`);

    expect(req.user?.role).toBe('ADMIN');
  });

  it('takes the role from the database, so a demoted admin loses access at once', async () => {
    const { handler, addUser, tokens } = await setup();
    const demoted = await addUser('USER');
    const { token } = tokens.sign({ id: demoted.id, role: 'ADMIN' });

    const { req } = await run(handler, `Bearer ${token}`);

    expect(req.user?.role).toBe('USER');
  });
});

describe('requireAdmin (T1 1.11)', () => {
  function requestWithRole(role: Role | undefined): Request {
    const user = role && { id: 'u1', name: 'A', email: 'a@example.com', role, createdAt: START };
    return { user } as unknown as Request;
  }

  async function runRequireAdmin(role: Role | undefined) {
    const next: Next = jest.fn();
    await requireAdmin(requestWithRole(role), {} as Response, next);
    return next;
  }

  it('lets an ADMIN through', async () => {
    expectPassedThrough(await runRequireAdmin('ADMIN'));
  });

  it('refuses a USER with 403 FORBIDDEN', async () => {
    expectError(await runRequireAdmin('USER'), 403, 'FORBIDDEN');
  });

  it('refuses with 401 when authenticate has not run, instead of failing open', async () => {
    expectError(await runRequireAdmin(undefined), 401, 'UNAUTHORIZED');
  });
});
