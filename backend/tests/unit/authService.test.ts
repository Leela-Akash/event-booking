import { AppError } from '../../src/errors/AppError';
import type { RegisterInput } from '../../src/schemas/auth.schemas';
import { AuthService } from '../../src/services/AuthService';
import { FakeHasher, FakeTokenSigner, InMemoryUserRepository, fakeHashOf } from '../helpers/fakes';

const registration = { name: 'Akash', email: 'akash@example.com', password: 'SecurePass123' };

function setup() {
  const users = new InMemoryUserRepository();
  const hasher = new FakeHasher();
  const tokens = new FakeTokenSigner();
  const service = new AuthService(users, hasher, tokens);
  return { users, hasher, tokens, service };
}

/** Resolves to whatever the promise rejected with, or undefined if it resolved. */
async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('AuthService.register', () => {
  it('stores a hash of the password, never the password itself (T1 1.3)', async () => {
    const { service, users, hasher } = setup();

    await service.register(registration);

    expect(hasher.hashCalls).toEqual([registration.password]);
    expect(users.created).toHaveLength(1);
    expect(users.created[0]?.passwordHash).toBe(fakeHashOf(registration.password));
    expect(users.created[0]?.passwordHash).not.toBe(registration.password);
  });

  it('always creates a USER even if the input carries role ADMIN (T1 1.4)', async () => {
    const { service, users } = setup();
    const sneaky = { ...registration, role: 'ADMIN' } as unknown as RegisterInput;

    const result = await service.register(sneaky);

    expect(users.created[0]?.role).toBe('USER');
    expect(result.role).toBe('USER');
  });

  it('turns a duplicate email into 409 EMAIL_ALREADY_REGISTERED (T1 1.5)', async () => {
    const { service } = setup();
    await service.register(registration);

    const error = await rejection(service.register(registration));

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ status: 409, code: 'EMAIL_ALREADY_REGISTERED' });
  });

  it('treats emails case-insensitively when detecting duplicates (T1 1.5)', async () => {
    const { service } = setup();
    await service.register(registration);

    await expect(
      service.register({ ...registration, email: 'AKASH@Example.com' }),
    ).rejects.toMatchObject({ status: 409, code: 'EMAIL_ALREADY_REGISTERED' });
  });

  it('does not disguise unrelated repository failures as 409', async () => {
    const { service, users } = setup();
    const outage = new Error('connection lost');
    users.failNextCreateWith = outage;

    const error = await rejection(service.register(registration));

    expect(error).toBe(outage);
  });

  it('returns only public fields, with no passwordHash (T1 1.6)', async () => {
    const { service } = setup();

    const result = await service.register(registration);

    expect(result).toEqual({
      id: 'user-1',
      name: 'Akash',
      email: 'akash@example.com',
      role: 'USER',
      createdAt: new Date('2027-01-01T00:00:00.000Z'),
    });
    expect(result).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(result)).not.toContain(fakeHashOf(registration.password));
  });
});

describe('AuthService.login', () => {
  async function registeredService() {
    const context = setup();
    await context.service.register(registration);
    context.hasher.compareCalls.length = 0;
    return context;
  }

  it('returns a token and the public user for correct credentials (T1 1.7)', async () => {
    const { service } = await registeredService();

    const result = await service.login({
      email: registration.email,
      password: registration.password,
    });

    expect(result.token).toBe('token-for-user-1-USER');
    expect(result.expiresIn).toBe(3600);
    expect(result.user).toEqual({
      id: 'user-1',
      name: 'Akash',
      email: 'akash@example.com',
      role: 'USER',
      createdAt: new Date('2027-01-01T00:00:00.000Z'),
    });
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('matches the email case-insensitively (T1 1.7)', async () => {
    const { service } = await registeredService();

    await expect(
      service.login({ email: 'AKASH@Example.COM', password: registration.password }),
    ).resolves.toMatchObject({ user: { email: 'akash@example.com' } });
  });

  it('rejects a wrong password with 401 INVALID_CREDENTIALS and issues no token (T1 1.8)', async () => {
    const { service, tokens } = await registeredService();

    const error = await rejection(
      service.login({ email: registration.email, password: 'WrongPass999' }),
    );

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(tokens.signed).toEqual([]);
  });

  it('rejects an unknown email with 401 INVALID_CREDENTIALS and issues no token (T1 1.8)', async () => {
    const { service, tokens } = await registeredService();

    const error = await rejection(
      service.login({ email: 'nobody@example.com', password: 'WrongPass999' }),
    );

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(tokens.signed).toEqual([]);
  });

  it('gives the caller exactly the same error for an unknown email and a wrong password (T1 1.8)', async () => {
    const { service } = await registeredService();

    const wrongPassword = await rejection(
      service.login({ email: registration.email, password: 'WrongPass999' }),
    );
    const unknownEmail = await rejection(
      service.login({ email: 'nobody@example.com', password: 'WrongPass999' }),
    );

    expect(wrongPassword).toBeInstanceOf(AppError);
    expect(unknownEmail).toBeInstanceOf(AppError);
    const a = wrongPassword as AppError;
    const b = unknownEmail as AppError;
    expect({ status: b.status, code: b.code, message: b.message, details: b.details }).toEqual({
      status: a.status,
      code: a.code,
      message: a.message,
      details: a.details,
    });
  });

  it('still runs one password comparison for an unknown email, so timing does not reveal it (T1 1.8)', async () => {
    const { service, hasher } = await registeredService();

    await rejection(service.login({ email: 'nobody@example.com', password: 'WrongPass999' }));

    expect(hasher.compareCalls).toHaveLength(1);
    // The decoy hash must come from the real hasher, so it has the same cost factor as real ones.
    expect(hasher.hashOutputs).toContain(hasher.compareCalls[0]?.hash);
  });

  it('compares against the stored hash for a known email (T1 1.8)', async () => {
    const { service, hasher, users } = await registeredService();

    await rejection(service.login({ email: registration.email, password: 'WrongPass999' }));

    expect(hasher.compareCalls).toEqual([
      { plain: 'WrongPass999', hash: users.users[0]?.passwordHash },
    ]);
  });
});
