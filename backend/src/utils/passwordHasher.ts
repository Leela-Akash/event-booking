/** Port for password hashing, so the service never depends on bcrypt directly. */
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  compare(plain: string, hash: string): Promise<boolean>;
}
