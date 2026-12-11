export type Role = 'USER' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
}

/** What the API may expose about a user. Deliberately has no passwordHash. */
export type PublicUser = Pick<User, 'id' | 'name' | 'email' | 'role' | 'createdAt'>;
