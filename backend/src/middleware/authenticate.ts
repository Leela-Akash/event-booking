import type { RequestHandler } from 'express';
import { AppError } from '../errors/AppError';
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

// "Bearer <token>": the scheme is case-insensitive, and there must be exactly one token.
const BEARER_HEADER = /^Bearer (\S+)$/i;

export function authenticate(deps: AuthenticateDependencies): RequestHandler {
  async function resolveUser(header: string | undefined): Promise<PublicUser> {
    const token = header ? BEARER_HEADER.exec(header)?.[1] : undefined;
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    // Throws 401 for a forged, tampered or expired token, before any database access.
    const claims = deps.tokens.verify(token);

    // Loaded on every request, so a deleted account or a demoted admin is refused at
    // once. The token only says who the caller is; the role comes from the database.
    const user = await deps.users.findById(claims.userId);
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
    }
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    };
  }

  // The two-argument form of then() keeps a failure inside next() from calling next twice.
  return (req, _res, next) =>
    resolveUser(req.headers.authorization).then((user) => {
      req.user = user;
      next();
    }, next);
}
