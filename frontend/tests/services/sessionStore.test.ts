import {
  clearSession,
  getStoredToken,
  loadSession,
  saveSession,
  SESSION_KEY,
  type Session,
} from '../../src/services/sessionStore';
import { makeUser, NOW } from '../msw/factories';
import { HOUR_MS, seedSession, STORAGE_KEY, storedSession } from '../utils/session';

const NOW_MS = NOW.getTime();

const aSession = (overrides: Partial<Session> = {}): Session => ({
  token: 'abc.def.ghi',
  user: makeUser(),
  expiresAt: NOW_MS + HOUR_MS,
  ...overrides,
});

describe('session store', () => {
  it('keeps the session under one key, as JSON with the token, the user and the expiry', () => {
    const session = aSession();

    saveSession(session);

    expect(SESSION_KEY).toBe('event-booking.session');
    expect(storedSession()).toEqual({
      token: session.token,
      user: session.user,
      expiresAt: session.expiresAt,
    });
  });

  it('gives back what was saved', () => {
    const session = aSession();
    saveSession(session);

    expect(loadSession(NOW_MS)).toEqual(session);
  });

  it('replaces an earlier session when a new one is saved', () => {
    saveSession(aSession({ token: 'first' }));
    saveSession(aSession({ token: 'second' }));

    expect(loadSession(NOW_MS)?.token).toBe('second');
  });

  it('gives null when nothing is stored', () => {
    expect(loadSession(NOW_MS)).toBeNull();
  });

  it('drops damaged JSON and removes it, so it cannot be tried again', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not json');

    expect(loadSession(NOW_MS)).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it.each([
    ['no token', { user: makeUser(), expiresAt: NOW_MS + HOUR_MS }],
    ['an empty token', { token: '', user: makeUser(), expiresAt: NOW_MS + HOUR_MS }],
    ['no user', { token: 't', expiresAt: NOW_MS + HOUR_MS }],
    [
      'a user with an unknown role',
      { token: 't', user: { ...makeUser(), role: 'ROOT' }, expiresAt: NOW_MS + HOUR_MS },
    ],
    ['an expiry that is not a number', { token: 't', user: makeUser(), expiresAt: '2027-01-01' }],
    ['a list instead of an object', []],
    ['JSON null', null],
  ])('drops and removes a stored value with %s', (_name, value) => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));

    expect(loadSession(NOW_MS)).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('treats a session as valid one millisecond before it expires', () => {
    const session = seedSession({ expiresAt: NOW_MS + 1 });

    expect(loadSession(NOW_MS)).toEqual(session);
  });

  it('treats a session as expired at the exact moment it expires, and removes it', () => {
    seedSession({ expiresAt: NOW_MS });

    expect(loadSession(NOW_MS)).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('uses the current time when none is given', () => {
    seedSession({ expiresAt: NOW_MS + HOUR_MS });

    vi.setSystemTime(NOW_MS + HOUR_MS - 1);
    expect(loadSession()).not.toBeNull();

    vi.setSystemTime(NOW_MS + HOUR_MS);
    expect(loadSession()).toBeNull();
  });

  it('clears the stored session', () => {
    seedSession();

    clearSession();

    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('gives the token to send with requests, or null when signed out or expired', () => {
    expect(getStoredToken(NOW_MS)).toBeNull();

    seedSession({ token: 'the-token' });
    expect(getStoredToken(NOW_MS)).toBe('the-token');

    expect(getStoredToken(NOW_MS + HOUR_MS)).toBeNull();
  });
});

describe('when the browser will not let the page use storage', () => {
  const blocked = (method: 'getItem' | 'setItem' | 'removeItem', name = 'SecurityError') =>
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('Storage is not available', name);
    });

  // A session kept only in memory must not leak into the next test.
  afterEach(() => {
    vi.restoreAllMocks();
    clearSession();
  });

  it('reads as signed out, and does not throw, when storage cannot be read', () => {
    blocked('getItem');

    expect(loadSession()).toBeNull();
    expect(getStoredToken()).toBeNull();
  });

  it('keeps the session for this visit when storage refuses to save it', () => {
    blocked('setItem', 'QuotaExceededError');
    const session = aSession();

    expect(() => saveSession(session)).not.toThrow();

    expect(loadSession(NOW_MS)).toEqual(session);
    expect(getStoredToken(NOW_MS)).toBe(session.token);
  });

  it("does not hand back the previous person's session when the new one could not be saved", () => {
    // Storage holds user A's session that has not expired; signing in as B cannot be saved.
    const userA = aSession({ token: 'token-of-a', user: makeUser({ email: 'a@example.com' }) });
    const userB = aSession({ token: 'token-of-b', user: makeUser({ email: 'b@example.com' }) });
    saveSession(userA);
    blocked('setItem', 'QuotaExceededError');

    saveSession(userB);

    expect(loadSession(NOW_MS)).toEqual(userB);
    expect(getStoredToken(NOW_MS)).toBe('token-of-b');
  });

  it('still prefers the new session when the old one cannot be removed either', () => {
    const userA = aSession({ token: 'token-of-a' });
    const userB = aSession({ token: 'token-of-b' });
    saveSession(userA);
    blocked('setItem', 'QuotaExceededError');
    blocked('removeItem');

    saveSession(userB);

    expect(getStoredToken(NOW_MS)).toBe('token-of-b');
  });

  it('forgets a session kept only for this visit when it is cleared or has expired', () => {
    blocked('setItem', 'QuotaExceededError');
    saveSession(aSession());

    expect(loadSession(NOW_MS + HOUR_MS)).toBeNull();
    saveSession(aSession());
    clearSession();
    expect(loadSession(NOW_MS)).toBeNull();
  });

  it('does not throw when storage cannot be written to for removal', () => {
    seedSession();
    blocked('removeItem');

    expect(() => clearSession()).not.toThrow();
  });
});
