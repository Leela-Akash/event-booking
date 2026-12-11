import { AppError } from '../errors/AppError';
import type { UserRepository } from '../repositories/UserRepository';
import type { LoginInput, RegisterInput } from '../schemas/auth.schemas';
import type { PublicUser, Role, User } from '../types/user';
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

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenSigner,
  ) {}

  // SKELETON: a naive first draft with wrong-but-valid behaviour. It stores the
  // password as given, trusts a role from the input, returns the whole user row
  // and does not translate a duplicate email. Replaced in the GREEN commit.
  async register(input: RegisterInput): Promise<PublicUser> {
    return this.users.create({
      name: input.name,
      email: input.email,
      passwordHash: input.password,
      role: (input as { role?: Role }).role ?? 'USER',
    });
  }

  // SKELETON: finds the user but never checks the password, returns an empty
  // token, and reports an unknown email differently from a wrong password.
  async login(input: LoginInput): Promise<LoginResult> {
    const user = await this.users.findByEmail(input.email);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'No user with that email');
    }
    return { token: '', expiresIn: 0, user };
  }
}
