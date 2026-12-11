import jwt from 'jsonwebtoken';
import type { TokenSigner } from '../services/AuthService';
import type { Role, User } from '../types/user';
import { systemClock, type Clock } from './clock';

export const JWT_ISSUER = 'event-booking-api';
export const JWT_AUDIENCE = 'event-booking-web';

export interface TokenClaims {
  userId: string;
  role: Role;
}

export interface TokenServiceOptions {
  secret: string;
  expiresInSeconds: number;
  clock?: Clock;
}

export class TokenService implements TokenSigner {
  private readonly clock: Clock;

  constructor(private readonly options: TokenServiceOptions) {
    this.clock = options.clock ?? systemClock;
  }

  // SKELETON: a naive first draft. It signs a token but with no expiry, issuer or
  // audience and the library defaults. Replaced in the GREEN commit.
  sign(user: Pick<User, 'id' | 'role'>): { token: string; expiresInSeconds: number } {
    return {
      token: jwt.sign({ sub: user.id, role: user.role }, this.options.secret),
      expiresInSeconds: this.options.expiresInSeconds,
    };
  }

  // SKELETON: the classic mistake of decoding a token instead of verifying it. It
  // reads the claims but never checks the signature, algorithm, expiry, issuer or
  // audience, so a forged token is accepted.
  verify(token: string): TokenClaims {
    const claims = jwt.decode(token) as { sub?: string; role?: Role } | null;
    return { userId: claims?.sub ?? '', role: claims?.role ?? 'USER' };
  }
}
