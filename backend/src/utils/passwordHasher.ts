/** Port for password hashing, so the service never depends on bcrypt directly. */
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  compare(plain: string, hash: string): Promise<boolean>;
}

export class BcryptPasswordHasher implements PasswordHasher {
  constructor(private readonly rounds: number) {}

  // SKELETON: stores the password as given and compares it as plain text. Replaced in
  // the GREEN commit.
  async hash(plain: string): Promise<string> {
    return plain;
  }

  async compare(plain: string, hash: string): Promise<boolean> {
    return plain === hash;
  }
}
