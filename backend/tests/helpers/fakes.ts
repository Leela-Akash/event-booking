import {
  DuplicateEmailError,
  type NewUser,
  type UserRepository,
} from '../../src/repositories/UserRepository';
import type { TokenSigner } from '../../src/services/AuthService';
import type { User } from '../../src/types/user';
import type { PasswordHasher } from '../../src/utils/passwordHasher';

/** What FakeHasher produces for a password. Never equal to the plaintext. */
export function fakeHashOf(plain: string): string {
  return `fake$${Array.from(plain).reverse().join('')}`;
}

export class FakeHasher implements PasswordHasher {
  readonly hashCalls: string[] = [];
  readonly hashOutputs: string[] = [];
  readonly compareCalls: Array<{ plain: string; hash: string }> = [];

  async hash(plain: string): Promise<string> {
    this.hashCalls.push(plain);
    const output = fakeHashOf(plain);
    this.hashOutputs.push(output);
    return output;
  }

  async compare(plain: string, hash: string): Promise<boolean> {
    this.compareCalls.push({ plain, hash });
    return hash === fakeHashOf(plain);
  }
}

export class InMemoryUserRepository implements UserRepository {
  readonly users: User[] = [];
  /** Exactly what the service asked the repository to store. */
  readonly created: NewUser[] = [];
  /** Set to make the next create() reject with this error (for failure-path tests). */
  failNextCreateWith: Error | null = null;

  async create(data: NewUser): Promise<User> {
    if (this.failNextCreateWith) {
      const error = this.failNextCreateWith;
      this.failNextCreateWith = null;
      throw error;
    }
    if (this.users.some((user) => user.email === data.email)) {
      throw new DuplicateEmailError();
    }
    const at = new Date('2027-01-01T00:00:00.000Z');
    const user: User = {
      id: `user-${this.users.length + 1}`,
      ...data,
      createdAt: at,
      updatedAt: at,
    };
    this.users.push(user);
    this.created.push(data);
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(id: string): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  /** Simulates the account disappearing after a token was issued. */
  remove(id: string): void {
    const index = this.users.findIndex((user) => user.id === id);
    if (index >= 0) this.users.splice(index, 1);
  }
}

export class FakeTokenSigner implements TokenSigner {
  readonly signed: Array<Pick<User, 'id' | 'role'>> = [];

  sign(user: Pick<User, 'id' | 'role'>): { token: string; expiresInSeconds: number } {
    this.signed.push(user);
    return { token: `token-for-${user.id}-${user.role}`, expiresInSeconds: 3600 };
  }
}
