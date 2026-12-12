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

/**
 * Used only when the browser refuses to save the session (storage blocked, or full), so the
 * user can still sign in and use the app for this visit. It is gone when the page closes.
 */
let memorySession: Session | null = null;

export function saveSession(session: Session): void {
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    memorySession = null;
  } catch {
    memorySession = session;
    // An older session may still be stored: take it away, so it is not read as the current one.
    // (loadSession also prefers the one kept in memory, in case this removal fails as well.)
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // Storage is blocked, so the stored one cannot be removed; the one in memory wins.
    }
  }
}

function readStored(): string | null {
  try {
    return window.localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

/**
 * The stored session, or null if there is none, it is damaged, or it has expired. A damaged
 * or expired one is removed, so it is not tried again.
 */
export function loadSession(now: number = Date.now()): Session | null {
  const raw = readStored();
  if (raw === null && memorySession === null) return null;

  // A session kept in memory is the newest one: it is only there because saving it failed.
  let candidate: unknown = memorySession;
  if (memorySession === null && raw !== null) {
    try {
      candidate = JSON.parse(raw);
    } catch {
      candidate = undefined;
    }
  }

  if (!isSession(candidate) || candidate.expiresAt <= now) {
    clearSession();
    return null;
  }
  return candidate;
}

export function clearSession(): void {
  memorySession = null;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage is blocked, so there is nothing stored to remove.
  }
}

/** The token to send with a request, or null when nobody is signed in. */
export function getStoredToken(now: number = Date.now()): string | null {
  return loadSession(now)?.token ?? null;
}
