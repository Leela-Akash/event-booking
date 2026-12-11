import jwt from 'jsonwebtoken';
import { AppError } from '../errors/AppError';
import type { TokenSigner } from '../services/AuthService';
import type { Role, User } from '../types/user';
import { systemClock, type Clock } from './clock';

export const JWT_ISSUER = 'event-booking-api';
export const JWT_AUDIENCE = 'event-booking-web';

// Pinned on both sign and verify. If verify accepted whatever algorithm the token names,
// an attacker could choose "none" (no signature) or switch algorithms.
const ALGORITHM = 'HS256';

export interface TokenClaims {
  userId: string;
  role: Role;
}

export interface TokenServiceOptions {
  secret: string;
  expiresInSeconds: number;
  clock?: Clock;
}

function isRole(value: unknown): value is Role {
  return value === 'USER' || value === 'ADMIN';
}

function toUnixSeconds(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

export class TokenService implements TokenSigner {
  private readonly clock: Clock;

  constructor(private readonly options: TokenServiceOptions) {
    this.clock = options.clock ?? systemClock;
  }

  sign(user: Pick<User, 'id' | 'role'>): { token: string; expiresInSeconds: number } {
    const token = jwt.sign(
      // iat comes from the injected clock; jsonwebtoken adds expiresIn to it for exp.
      { role: user.role, iat: toUnixSeconds(this.clock()) },
      this.options.secret,
      {
        algorithm: ALGORITHM,
        subject: user.id,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        expiresIn: this.options.expiresInSeconds,
      },
    );
    return { token, expiresInSeconds: this.options.expiresInSeconds };
  }

  /** Returns the claims of a genuine, unexpired token, or throws 401 UNAUTHORIZED. */
  verify(token: string): TokenClaims {
    let payload: string | jwt.JwtPayload;
    try {
      payload = jwt.verify(token, this.options.secret, {
        algorithms: [ALGORITHM],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        // Expiry is judged by the injected clock, so tests never have to wait.
        clockTimestamp: toUnixSeconds(this.clock()),
      });
    } catch {
      throw this.invalidToken();
    }

    // A correctly signed token must still carry the claims we rely on.
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || !payload.sub) {
      throw this.invalidToken();
    }
    if (!isRole(payload.role)) {
      throw this.invalidToken();
    }
    return { userId: payload.sub, role: payload.role };
  }

  // One error for every failure: the client cannot tell "expired" from "forged", and the
  // real reason is not leaked.
  private invalidToken(): AppError {
    return new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
  }
}
