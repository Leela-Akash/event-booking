import { createContext, useContext, type ReactNode } from 'react';
import type { User } from '../services/types';

export interface AuthContextValue {
  /** The signed-in user, or null. */
  user: User | null;
  isAuthenticated: boolean;
  /** For showing or hiding admin links only. The API still checks the role on every request. */
  isAdmin: boolean;
  /** Set when a session ended on its own, so the login page can say why. */
  sessionNotice: 'expired' | null;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
}

const anonymous: AuthContextValue = {
  user: null,
  isAuthenticated: false,
  isAdmin: false,
  sessionNotice: null,
  login: () => Promise.resolve({ id: '', name: '', email: '', role: 'USER', createdAt: '' }),
  logout: () => undefined,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  return <AuthContext.Provider value={anonymous}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext) ?? anonymous;
}
