import bcrypt from 'bcryptjs';

/** Port for password hashing, so the service never depends on bcrypt directly. */
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  compare(plain: string, hash: string): Promise<boolean>;
}

/**
 * bcrypt is deliberately slow and salts every hash itself, so equal passwords give
 * different hashes. The cost (rounds) comes from config: 12 in production, 4 in tests.
 */
export class BcryptPasswordHasher implements PasswordHasher {
  constructor(private readonly rounds: number) {}

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.rounds);
  }

  compare(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }
}
