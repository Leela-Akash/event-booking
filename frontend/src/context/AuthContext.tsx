import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiClient } from '../services/apiClient';
import * as authService from '../services/authService';
import {
  clearSession,
  loadSession,
  saveSession,
  SESSION_KEY,
  type Session,
} from '../services/sessionStore';
import type { RegisterInput, User } from '../services/types';

export interface AuthContextValue {
  /** The signed-in user, or null. */
  user: User | null;
  isAuthenticated: boolean;
  /** For showing or hiding admin links only. The API still checks the role on every request. */
  isAdmin: boolean;
  /** Set when a session ended on its own, so the login page can say why. */
  sessionNotice: 'expired' | null;
  /**
   * The key of the location the user was on when they chose to log out. A guard that is still
   * on that location does not remember it as somewhere to return to: the next person to log in
   * on this browser should not land on the previous person's page.
   */
  loggedOutAt: string | null;
  login: (email: string, password: string) => Promise<User>;
  /**
   * Creates the account, then signs in with the same credentials. Resolves with
   * `loggedIn: false` if the account was created but signing in failed, so the page can send
   * the user to log in themselves. A failure to create the account rejects.
   */
  register: (input: RegisterInput) => Promise<{ loggedIn: boolean }>;
  logout: (leavingLocationKey?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** The longest delay setTimeout accepts; a longer one fires at once. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

export function AuthProvider({ children }: { children: ReactNode }) {
  // Read on the first render, so a signed-in user never sees a signed-out flash.
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [sessionNotice, setSessionNotice] = useState<'expired' | null>(null);
  const [loggedOutAt, setLoggedOutAt] = useState<string | null>(null);

  // Sign the user out at the moment the token stops working.
  useEffect(() => {
    if (!session) return;
    // A timer cannot wait longer than MAX_TIMEOUT_MS, so on waking it checks the clock and, if the
    // session still has time left, waits again instead of ending it early.
    const tick = () => {
      const remaining = session.expiresAt - Date.now();
      if (remaining > 0) {
        timer = setTimeout(tick, Math.min(remaining, MAX_TIMEOUT_MS));
        return;
      }
      clearSession();
      setSession(null);
      setSessionNotice('expired');
    };
    let timer = setTimeout(
      tick,
      Math.min(Math.max(session.expiresAt - Date.now(), 0), MAX_TIMEOUT_MS),
    );
    return () => clearTimeout(timer);
  }, [session]);

  // A 401 from any request has already cleared storage; follow it.
  useEffect(
    () =>
      apiClient.onUnauthorized(() => {
        setSession(null);
        setSessionNotice('expired');
      }),
    [],
  );

  // Another tab logged in or out: follow what it left in storage.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== SESSION_KEY) return;
      setSession(loadSession());
      // The user has acted in another tab, so an old "session expired" message no longer applies.
      setSessionNotice(null);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  async function login(email: string, password: string): Promise<User> {
    const result = await authService.login(email, password);
    const next: Session = {
      token: result.token,
      user: result.user,
      expiresAt: Date.now() + result.expiresIn * 1000,
    };
    saveSession(next);
    setSession(next);
    setSessionNotice(null);
    return result.user;
  }

  const value: AuthContextValue = {
    user: session?.user ?? null,
    isAuthenticated: session !== null,
    isAdmin: session?.user.role === 'ADMIN',
    sessionNotice,
    loggedOutAt,
    login,
    async register(input) {
      await authService.register(input);
      try {
        await login(input.email, input.password);
        return { loggedIn: true };
      } catch {
        // The account exists; only the sign-in after it failed, so the user can log in themselves.
        return { loggedIn: false };
      }
    },
    logout(leavingLocationKey) {
      clearSession();
      setSession(null);
      setSessionNotice(null);
      setLoggedOutAt(leavingLocationKey ?? null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside an AuthProvider');
  return value;
}
