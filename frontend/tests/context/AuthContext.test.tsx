import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { http, HttpResponse } from 'msw';
import { AuthProvider, useAuth } from '../../src/context/AuthContext';
import { apiClient } from '../../src/services/apiClient';
import type { ApiError } from '../../src/services/apiError';
import { adminLogin, apiUrl, unauthorized } from '../msw/handlers';
import { makeAdmin, makeErrorBody, makeLoginResult, makeUser, NOW } from '../msw/factories';
import { server, trackRequests } from '../msw/server';
import { HOUR_MS, onlyRequest, seedSession, STORAGE_KEY, storedSession } from '../utils/session';

const NOW_MS = NOW.getTime();

/** A tiny page that shows what the auth context says and has buttons to drive it. */
function Probe() {
  const auth = useAuth();
  const [error, setError] = useState('none');
  return (
    <div>
      <p>{auth.user ? `${auth.user.name} (${auth.user.role})` : 'anonymous'}</p>
      <p>{`admin: ${auth.isAdmin}`}</p>
      <p>{`signed in: ${auth.isAuthenticated}`}</p>
      <p>{`notice: ${auth.sessionNotice ?? 'none'}`}</p>
      <p>{`error: ${error}`}</p>
      <button
        onClick={() =>
          auth.login('asha@example.com', 'Secret123').catch((e: ApiError) => setError(e.code))
        }
      >
        log in
      </button>
      <button onClick={() => auth.logout()}>log out</button>
      <button onClick={() => void apiClient.get('/bookings/me').catch(() => undefined)}>
        load bookings
      </button>
    </div>
  );
}

const renderProbe = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );

describe('AuthContext: the starting state', () => {
  it('starts signed out when nothing is stored', () => {
    renderProbe();

    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(screen.getByText('signed in: false')).toBeInTheDocument();
    expect(screen.getByText('admin: false')).toBeInTheDocument();
  });

  it('starts signed out, instead of crashing, when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage is not available', 'SecurityError');
    });

    renderProbe();

    expect(screen.getByText('anonymous')).toBeInTheDocument();
  });

  it('starts signed in from a stored session, on the first render', () => {
    seedSession({ user: makeUser({ name: 'Asha Rao', role: 'USER' }) });

    renderProbe();

    expect(screen.getByText('Asha Rao (USER)')).toBeInTheDocument();
    expect(screen.getByText('signed in: true')).toBeInTheDocument();
    expect(screen.getByText('admin: false')).toBeInTheDocument();
  });

  it('knows an administrator from a stored session', () => {
    seedSession({ user: makeAdmin({ name: 'Admin Dev' }) });

    renderProbe();

    expect(screen.getByText('Admin Dev (ADMIN)')).toBeInTheDocument();
    expect(screen.getByText('admin: true')).toBeInTheDocument();
  });

  it('drops an expired stored session on load, without a notice', () => {
    seedSession({ expiresAt: NOW_MS - 1 });

    renderProbe();

    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(screen.getByText('notice: none')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('drops a damaged stored session on load', () => {
    window.localStorage.setItem(STORAGE_KEY, '{broken');

    renderProbe();

    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('refuses to be used outside its provider, with a message that says what to do', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Probe />)).toThrow(/AuthProvider/);

    quiet.mockRestore();
  });
});

describe('AuthContext: logging in and out', () => {
  it('sends the credentials, stores the token, user and expiry, and signs in', async () => {
    const { requests } = trackRequests();
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'log in' }));

    expect(await screen.findByText('Asha Rao (USER)')).toBeInTheDocument();
    const request = onlyRequest(requests);
    expect(request.method).toBe('POST');
    expect(request.url.pathname).toBe('/api/auth/login');
    expect(JSON.parse(await request.body())).toEqual({
      email: 'asha@example.com',
      password: 'Secret123',
    });
    expect(storedSession()).toEqual({
      token: 'test-token',
      user: expect.objectContaining({ email: 'asha@example.com', role: 'USER' }),
      expiresAt: NOW_MS + 3600 * 1000,
    });
  });

  it('signs an administrator in as an administrator', async () => {
    server.use(adminLogin);
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'log in' }));

    expect(await screen.findByText('Administrator (ADMIN)')).toBeInTheDocument();
    expect(screen.getByText('admin: true')).toBeInTheDocument();
  });

  it('leaves the user signed out after a wrong password, stores nothing, and tells the caller why', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json(makeErrorBody('INVALID_CREDENTIALS', 'Invalid email or password'), {
          status: 401,
        }),
      ),
    );
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'log in' }));

    expect(await screen.findByText('error: INVALID_CREDENTIALS')).toBeInTheDocument();
    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(screen.getByText('notice: none')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it.each([
    ['no expiry', { token: 't', user: makeUser() }],
    ['an expiry that is not a number', { token: 't', user: makeUser(), expiresIn: '3600' }],
    ['no token', { user: makeUser(), expiresIn: 3600 }],
    ['no user', { token: 't', expiresIn: 3600 }],
  ])('does not sign in on a login reply with %s, and stores nothing', async (_name, reply) => {
    server.use(http.post(apiUrl('/auth/login'), () => HttpResponse.json({ data: reply })));
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'log in' }));

    expect(await screen.findByText('error: UNEXPECTED_RESPONSE')).toBeInTheDocument();
    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('signs in for this visit, with requests carrying the token, when storage cannot save the session', async () => {
    const { requests } = trackRequests();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded', 'QuotaExceededError');
    });
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json({ data: makeLoginResult({ token: 'kept-in-memory' }) }),
      ),
      http.get(apiUrl('/bookings/me'), () => HttpResponse.json({ data: [] })),
    );
    renderProbe();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'log in' }));
    expect(await screen.findByText('signed in: true')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'load bookings' }));

    await vi.waitFor(() =>
      expect(
        requests.find((r) => r.url.pathname === '/api/bookings/me')?.headers.get('authorization'),
      ).toBe('Bearer kept-in-memory'),
    );
    await user.click(screen.getByRole('button', { name: 'log out' }));
  });

  it('clears the stored session and the user on logout', async () => {
    seedSession({ user: makeUser({ name: 'Asha Rao' }) });
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'log out' }));

    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('does not show an expiry notice after a logout the user asked for', async () => {
    seedSession();
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'log out' }));

    expect(screen.getByText('notice: none')).toBeInTheDocument();
  });
});

describe('AuthContext: a session that ends on its own', () => {
  it('signs the user out the moment the session expires, and says why', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    seedSession({ user: makeUser({ name: 'Asha Rao' }), expiresAt: NOW_MS + 60_000 });
    renderProbe();

    act(() => {
      vi.advanceTimersByTime(59_999);
    });
    expect(screen.getByText('Asha Rao (USER)')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(screen.getByText('notice: expired')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('signs out at the real expiry, not early, when it is further away than a timer can wait', () => {
    const DAY = 24 * HOUR_MS;
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    seedSession({ user: makeUser({ name: 'Asha Rao' }), expiresAt: NOW_MS + 40 * DAY });
    renderProbe();

    // A timer cannot wait longer than about 24.8 days; the session must outlive that.
    act(() => {
      vi.advanceTimersByTime(30 * DAY);
    });
    expect(screen.getByText('Asha Rao (USER)')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(10 * DAY);
    });
    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(screen.getByText('notice: expired')).toBeInTheDocument();
  });

  it('cancels the expiry timer when the page goes away, so it cannot touch storage later', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const session = seedSession({ expiresAt: NOW_MS + 60_000 });
    const { unmount } = renderProbe();

    unmount();
    act(() => {
      vi.advanceTimersByTime(120_000);
    });

    expect(storedSession()).toEqual(session);
  });

  it('ends the session, with the same notice, when any request gets a 401', async () => {
    server.use(http.get(apiUrl('/bookings/me'), () => unauthorized()));
    seedSession({ user: makeUser({ name: 'Asha Rao' }) });
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'load bookings' }));

    expect(await screen.findByText('notice: expired')).toBeInTheDocument();
    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('clears the notice when the user logs in again', async () => {
    server.use(http.get(apiUrl('/bookings/me'), () => unauthorized()));
    seedSession();
    renderProbe();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'load bookings' }));
    expect(await screen.findByText('notice: expired')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'log in' }));

    expect(await screen.findByText('Asha Rao (USER)')).toBeInTheDocument();
    expect(screen.getByText('notice: none')).toBeInTheDocument();
  });
});

describe('AuthContext: other browser tabs', () => {
  const tellThisTabStorageChanged = (key: string | null) =>
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key, storageArea: window.localStorage }));
    });

  it('signs out when another tab logs out, without a notice', () => {
    seedSession({ user: makeUser({ name: 'Asha Rao' }) });
    renderProbe();
    expect(screen.getByText('Asha Rao (USER)')).toBeInTheDocument();

    window.localStorage.removeItem(STORAGE_KEY);
    tellThisTabStorageChanged(STORAGE_KEY);

    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(screen.getByText('notice: none')).toBeInTheDocument();
  });

  it.each([
    ['logs in', () => seedSession({ user: makeUser({ name: 'Meera Iyer' }) })],
    ['logs out', () => undefined],
  ])('drops the "session expired" notice when another tab %s', async (_what, otherTab) => {
    server.use(http.get(apiUrl('/bookings/me'), () => unauthorized()));
    seedSession();
    renderProbe();
    await userEvent.setup().click(screen.getByRole('button', { name: 'load bookings' }));
    expect(await screen.findByText('notice: expired')).toBeInTheDocument();

    otherTab();
    tellThisTabStorageChanged(STORAGE_KEY);

    expect(screen.getByText('notice: none')).toBeInTheDocument();
  });

  it('signs in when another tab logs in', () => {
    renderProbe();
    expect(screen.getByText('anonymous')).toBeInTheDocument();

    seedSession({ user: makeUser({ name: 'Meera Iyer' }) });
    tellThisTabStorageChanged(STORAGE_KEY);

    expect(screen.getByText('Meera Iyer (USER)')).toBeInTheDocument();
  });

  it('signs out when another tab clears all storage', () => {
    seedSession();
    renderProbe();

    window.localStorage.clear();
    tellThisTabStorageChanged(null);

    expect(screen.getByText('anonymous')).toBeInTheDocument();
  });

  it('ignores changes to other keys', () => {
    seedSession({ user: makeUser({ name: 'Asha Rao' }) });
    renderProbe();
    window.localStorage.removeItem(STORAGE_KEY);

    tellThisTabStorageChanged('some-other-key');

    expect(screen.getByText('Asha Rao (USER)')).toBeInTheDocument();
  });

  it('lets a newer session from another tab replace the old expiry timer', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    seedSession({ user: makeUser({ name: 'Old Session' }), expiresAt: NOW_MS + 60_000 });
    renderProbe();

    seedSession({ user: makeUser({ name: 'New Session' }), expiresAt: NOW_MS + HOUR_MS });
    tellThisTabStorageChanged(STORAGE_KEY);
    act(() => {
      vi.advanceTimersByTime(61_000);
    });

    expect(screen.getByText('New Session (USER)')).toBeInTheDocument();
    expect(screen.getByText('notice: none')).toBeInTheDocument();
  });

  it('stops listening to storage when the page goes away', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderProbe();

    unmount();

    expect(remove).toHaveBeenCalledWith('storage', expect.any(Function));
    remove.mockRestore();
  });
});

describe('the login result', () => {
  it('uses what the API says about the user, not what the form sent', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json({
          data: makeLoginResult({ user: makeUser({ name: 'Name From Server' }), expiresIn: 120 }),
        }),
      ),
    );
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'log in' }));

    expect(await screen.findByText('Name From Server (USER)')).toBeInTheDocument();
    expect(storedSession()).toMatchObject({ expiresAt: NOW_MS + 120_000 });
  });
});
