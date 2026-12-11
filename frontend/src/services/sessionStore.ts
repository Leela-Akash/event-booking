import type { Role, User } from './types';

/** What is kept in localStorage between visits. */
export interface Session {
  token: string;
  user: User;
  /** When the token stops working, in milliseconds since 1970 (login time plus `expiresIn`). */
  expiresAt: number;
}

/** The one localStorage key. Its value is the JSON of a Session. */
export const SESSION_KEY = 'event-booking.session';

const ROLES: readonly Role[] = ['USER', 'ADMIN'];

const isText = (value: unknown): value is string => typeof value === 'string';

export function isUser(value: unknown): value is User {
  if (typeof value !== 'object' || value === null) return false;
  const user = value as Record<string, unknown>;
  return (
    isText(user.id) &&
    isText(user.name) &&
    isText(user.email) &&
    isText(user.createdAt) &&
    ROLES.includes(user.role as Role)
  );
}

function isSession(value: unknown): value is Session {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const session = value as Record<string, unknown>;
  return (
    isText(session.token) &&
    session.token !== '' &&
    isUser(session.user) &&
    typeof session.expiresAt === 'number' &&
    Number.isFinite(session.expiresAt)
  );
}

export function saveSession(session: Session): void {
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

/**
 * The stored session, or null if there is none, it is damaged, or it has expired. A damaged
 * or expired one is removed, so it is not tried again.
 */
export function loadSession(now: number = Date.now()): Session | null {
  const raw = window.localStorage.getItem(SESSION_KEY);
  if (raw === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }

  if (!isSession(parsed) || parsed.expiresAt <= now) {
    clearSession();
    return null;
  }
  return parsed;
}

export function clearSession(): void {
  window.localStorage.removeItem(SESSION_KEY);
}

/** The token to send with a request, or null when nobody is signed in. */
export function getStoredToken(now: number = Date.now()): string | null {
  return loadSession(now)?.token ?? null;
}
