import { randomUUID } from 'node:crypto';
import { AppError } from '../errors/AppError';
import { DuplicateEmailError, type UserRepository } from '../repositories/UserRepository';
import type { LoginInput, RegisterInput } from '../schemas/auth.schemas';
import type { PublicUser, User } from '../types/user';
import type { PasswordHasher } from '../utils/passwordHasher';

/** What AuthService needs from the token module; TokenService will satisfy it. */
export interface TokenSigner {
  sign(user: Pick<User, 'id' | 'role'>): { token: string; expiresInSeconds: number };
}

export interface LoginResult {
  token: string;
  expiresIn: number;
  user: PublicUser;
}

// Allow-list: a column added to User later is never exposed unless it is added here.
function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

// The schemas already normalise, but the service is also called directly (seed, tests).
function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class AuthService {
  private decoyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenSigner,
  ) {}

  async register(input: RegisterInput): Promise<PublicUser> {
    const passwordHash = await this.hasher.hash(input.password);
    try {
      const user = await this.users.create({
        name: input.name,
        email: normaliseEmail(input.email),
        passwordHash,
        // Fixed here, never read from the input: nobody can register as an admin.
        role: 'USER',
      });
      return toPublicUser(user);
    } catch (error) {
      if (error instanceof DuplicateEmailError) {
        throw new AppError(409, 'EMAIL_ALREADY_REGISTERED', 'This email is already registered');
      }
      throw error;
    }
  }

  async login(input: LoginInput): Promise<LoginResult> {
    const user = await this.users.findByEmail(normaliseEmail(input.email));

    // Always run one comparison, even for an unknown email, so response time does not
    // reveal whether the account exists.
    const hashToCompare = user ? user.passwordHash : await this.getDecoyHash();
    const passwordMatches = await this.hasher.compare(input.password, hashToCompare);

    // One identical error for "no such user" and "wrong password" prevents enumeration.
    if (!user || !passwordMatches) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const { token, expiresInSeconds } = this.tokens.sign({ id: user.id, role: user.role });
    return { token, expiresIn: expiresInSeconds, user: toPublicUser(user) };
  }

  // Made by the real hasher, once, so it has the same cost factor as genuine hashes.
  private getDecoyHash(): Promise<string> {
    this.decoyHash ??= this.hasher.hash(randomUUID());
    return this.decoyHash;
  }
}
