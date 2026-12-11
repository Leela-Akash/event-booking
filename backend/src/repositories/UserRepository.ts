import type { Role, User } from '../types/user';

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
}

/** Thrown by a repository when the email is already taken, whatever the database. */
export class DuplicateEmailError extends Error {
  constructor() {
    super('Email is already registered');
    this.name = 'DuplicateEmailError';
  }
}

export interface UserRepository {
  /** Rejects with DuplicateEmailError if the email already exists. */
  create(data: NewUser): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
}
