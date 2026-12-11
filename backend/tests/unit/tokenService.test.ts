import jwt from 'jsonwebtoken';
import { JWT_AUDIENCE, JWT_ISSUER, TokenService } from '../../src/utils/tokenService';

const SECRET = 'unit-test-secret-0123456789abcdef-0123456789';
const OTHER_SECRET = 'a-completely-different-secret-0123456789abcdef';
const EXPIRES_IN = 3600;
const START = new Date('2027-01-01T00:00:00.000Z');
const START_SECONDS = Math.floor(START.getTime() / 1000);
const user = { id: 'user-1', role: 'USER' } as const;

function serviceAt(now: Date, secret = SECRET): TokenService {
  return new TokenService({ secret, expiresInSeconds: EXPIRES_IN, clock: () => now });
}

function secondsAfterStart(seconds: number): Date {
  return new Date(START.getTime() + seconds * 1000);
}

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

const goodClaims = { sub: 'user-1', role: 'USER', iss: JWT_ISSUER, aud: JWT_AUDIENCE };

/**
 * Builds a token with jsonwebtoken directly. iat is pinned to the test clock, otherwise
 * these tokens would be "expired" by the 2027 test clock and fail for the wrong reason.
 */
function craft(
  claims: Record<string, unknown> = goodClaims,
  secret = SECRET,
  algorithm: jwt.Algorithm = 'HS256',
): string {
  return jwt.sign({ ...claims, iat: START_SECONDS }, secret, { algorithm, expiresIn: EXPIRES_IN });
}

function tamperedPayload(): string {
  const [header, , signature] = serviceAt(START).sign(user).token.split('.');
  const forged = base64url({
    ...goodClaims,
    role: 'ADMIN',
    iat: START_SECONDS,
    exp: START_SECONDS + EXPIRES_IN,
  });
  return `${header}.${forged}.${signature}`;
}

function tamperedSignature(): string {
  const token = serviceAt(START).sign(user).token;
  const flipped = token.endsWith('A') ? 'B' : 'A';
  return token.slice(0, -1) + flipped;
}

function algNoneToken(): string {
  const header = base64url({ alg: 'none', typ: 'JWT' });
  const payload = base64url({
    ...goodClaims,
    iat: START_SECONDS,
    exp: START_SECONDS + EXPIRES_IN,
  });
  return `${header}.${payload}.`;
}

// Every one of these must be refused, and refused with the same error.
const hostileTokens: Record<string, () => string> = {
  'payload edited to role ADMIN, original signature kept': tamperedPayload,
  'signature altered': tamperedSignature,
  'signed with a different secret': () => craft(goodClaims, OTHER_SECRET),
  'algorithm "none" with no signature': algNoneToken,
  'signed with HS512 instead of the pinned HS256': () => craft(goodClaims, SECRET, 'HS512'),
  'wrong issuer': () => craft({ ...goodClaims, iss: 'someone-else' }),
  'wrong audience': () => craft({ ...goodClaims, aud: 'another-app' }),
  'unknown role claim': () => craft({ ...goodClaims, role: 'SUPERUSER' }),
  'no subject claim': () => craft({ role: 'USER', iss: JWT_ISSUER, aud: JWT_AUDIENCE }),
  'random text': () => 'not-a-token',
  'empty string': () => '',
};

const unauthorized = expect.objectContaining({ status: 401, code: 'UNAUTHORIZED' });

describe('TokenService (T1 1.9)', () => {
  describe('sign and verify', () => {
    it.each(['USER', 'ADMIN'] as const)('round-trips a %s user', (role) => {
      const service = serviceAt(START);

      const { token } = service.sign({ id: 'user-1', role });

      expect(service.verify(token)).toEqual({ userId: 'user-1', role });
    });

    it('reports the configured lifetime in seconds', () => {
      expect(serviceAt(START).sign(user).expiresInSeconds).toBe(EXPIRES_IN);
    });

    it('issues a signed HS256 token with subject, role, issuer, audience and expiry', () => {
      const { token } = serviceAt(START).sign(user);

      const decoded = jwt.decode(token, { complete: true });

      expect(decoded?.header.alg).toBe('HS256');
      expect(decoded?.payload).toEqual({
        sub: 'user-1',
        role: 'USER',
        iss: JWT_ISSUER,
        aud: JWT_AUDIENCE,
        iat: START_SECONDS,
        exp: START_SECONDS + EXPIRES_IN,
      });
    });

    it('accepts a hand-crafted token with correct claims, so the hostile cases fail for the right reason', () => {
      expect(serviceAt(START).verify(craft())).toEqual({ userId: 'user-1', role: 'USER' });
    });
  });

  describe('expiry', () => {
    it('is still valid one second before it expires', () => {
      const { token } = serviceAt(START).sign(user);

      expect(serviceAt(secondsAfterStart(EXPIRES_IN - 1)).verify(token).userId).toBe('user-1');
    });

    it.each([EXPIRES_IN, EXPIRES_IN + 1, EXPIRES_IN * 24])(
      'is refused %s seconds after issue',
      (seconds) => {
        const { token } = serviceAt(START).sign(user);

        expect(() => serviceAt(secondsAfterStart(seconds)).verify(token)).toThrow(unauthorized);
      },
    );
  });

  describe('hostile tokens', () => {
    it.each(Object.entries(hostileTokens))('refuses: %s', (_label, build) => {
      expect(() => serviceAt(START).verify(build())).toThrow(unauthorized);
    });

    it('gives the same message for every failure, so the error is not an oracle', () => {
      const messages = new Set(
        Object.values(hostileTokens).map((build) => {
          try {
            serviceAt(START).verify(build());
            return 'ACCEPTED';
          } catch (error) {
            return error instanceof Error ? error.message : String(error);
          }
        }),
      );

      expect([...messages]).toEqual(['Invalid or expired token']);
    });
  });
});
