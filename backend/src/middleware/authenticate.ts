import type { RequestHandler } from 'express';
import type { UserRepository } from '../repositories/UserRepository';
import type { PublicUser } from '../types/user';
import type { TokenClaims } from '../utils/tokenService';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by authenticate. Loaded from the database on every request. */
    user?: PublicUser;
  }
}

export interface AuthenticateDependencies {
  tokens: { verify(token: string): TokenClaims };
  users: Pick<UserRepository, 'findById'>;
}

// SKELETON: a naive first draft that lets every request through without looking at the
// token and never sets req.user. Replaced in the GREEN commit.
export function authenticate(deps: AuthenticateDependencies): RequestHandler {
  void deps;
  return (_req, _res, next) => {
    next();
  };
}
