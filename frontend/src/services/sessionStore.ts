import type { User } from './types';

/** What is kept in localStorage between visits. */
export interface Session {
  token: string;
  user: User;
  /** When the token stops working, in milliseconds since 1970 (login time plus `expiresIn`). */
  expiresAt: number;
}

/** The one localStorage key. Its value is the JSON of a Session. */
export const SESSION_KEY = 'event-booking.session';

export function saveSession(session: Session): void {
  void session;
}

/** The stored session, or null if there is none, it is damaged, or it has expired. */
export function loadSession(now: number = Date.now()): Session | null {
  void now;
  return null;
}

export function clearSession(): void {
  // not implemented yet
}

/** The token to send with a request, or null when nobody is signed in. */
export function getStoredToken(now: number = Date.now()): string | null {
  void now;
  return null;
}
