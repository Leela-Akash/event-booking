import type { PublicUser, User } from '../types/user';

/**
 * The only place a User becomes something the API may expose. It is an allow-list: a column
 * added to User later is never exposed unless it is added here on purpose.
 */
export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}
