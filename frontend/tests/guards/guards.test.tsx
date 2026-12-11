import { act, screen } from '@testing-library/react';
import { http } from 'msw';
import { Link, Route, Routes, useLocation } from 'react-router';
import { AdminRoute } from '../../src/components/guards/AdminRoute';
import { GuestRoute } from '../../src/components/guards/GuestRoute';
import { ProtectedRoute } from '../../src/components/guards/ProtectedRoute';
import { apiClient } from '../../src/services/apiClient';
import { apiUrl, unauthorized } from '../msw/handlers';
import { makeAdmin, makeUser, NOW } from '../msw/factories';
import { server } from '../msw/server';
import { seedSession } from '../utils/session';
import { renderRoutes } from '../utils/renderApp';

const NOW_MS = NOW.getTime();

/** Shows where the visitor was trying to go, as the login page will need to know. */
function LoginProbe() {
  const location = useLocation();
  const from = (location.state as { from?: { pathname: string; search: string } } | null)?.from;
  return <p>{`Login page${from ? ` (came from ${from.pathname}${from.search})` : ''}`}</p>;
}

function EventsPage() {
  return (
    <div>
      <p>Events page</p>
      <button onClick={() => void apiClient.get('/bookings/me').catch(() => undefined)}>
        load bookings
      </button>
    </div>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginProbe />} />
      <Route element={<GuestRoute />}>
        <Route path="/register" element={<p>Register page</p>} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/events" element={<EventsPage />} />
      </Route>
      <Route element={<AdminRoute />}>
        <Route path="/admin" element={<p>Admin page</p>} />
      </Route>
    </Routes>
  );
}

describe('ProtectedRoute', () => {
  it('sends a signed-out visitor to login and remembers where they were going', () => {
    renderRoutes(<AppRoutes />, { route: '/events?category=SPORTS' });

    expect(screen.getByText('Login page (came from /events?category=SPORTS)')).toBeInTheDocument();
    expect(screen.queryByText('Events page')).not.toBeInTheDocument();
  });

  it('shows the page to a signed-in user', () => {
    seedSession();

    renderRoutes(<AppRoutes />, { route: '/events' });

    expect(screen.getByText('Events page')).toBeInTheDocument();
  });

  it('treats a stored session that has expired as signed out', () => {
    seedSession({ expiresAt: NOW_MS - 1 });

    renderRoutes(<AppRoutes />, { route: '/events' });

    expect(screen.getByText(/Login page/)).toBeInTheDocument();
    expect(screen.queryByText('Events page')).not.toBeInTheDocument();
  });

  it('sends the user to login the moment the session expires while the page is open', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    seedSession({ expiresAt: NOW_MS + 60_000 });
    renderRoutes(<AppRoutes />, { route: '/events' });
    expect(screen.getByText('Events page')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(screen.getByText(/Login page/)).toBeInTheDocument();
    expect(screen.queryByText('Events page')).not.toBeInTheDocument();
  });

  it('sends the user to login when the API answers 401 to anything they do', async () => {
    server.use(http.get(apiUrl('/bookings/me'), () => unauthorized()));
    seedSession();
    const { user } = renderRoutes(<AppRoutes />, { route: '/events' });

    await user.click(screen.getByRole('button', { name: 'load bookings' }));

    expect(await screen.findByText(/Login page/)).toBeInTheDocument();
  });
});

describe('AdminRoute', () => {
  it('sends a signed-out visitor to login', () => {
    renderRoutes(<AppRoutes />, { route: '/admin' });

    expect(screen.getByText('Login page (came from /admin)')).toBeInTheDocument();
  });

  it('tells a regular user they have no access, instead of showing the page', () => {
    seedSession({ user: makeUser({ role: 'USER' }) });

    renderRoutes(<AppRoutes />, { route: '/admin' });

    expect(
      screen.getByRole('heading', { level: 1, name: /don.t have access/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Admin page')).not.toBeInTheDocument();
  });

  it('gives the no-access page a way back to the events', () => {
    seedSession({ user: makeUser({ role: 'USER' }) });

    renderRoutes(<AppRoutes />, { route: '/admin' });

    expect(screen.getByRole('link', { name: /back to events/i })).toHaveAttribute(
      'href',
      '/events',
    );
  });

  it('shows the page to an administrator', () => {
    seedSession({ user: makeAdmin() });

    renderRoutes(<AppRoutes />, { route: '/admin' });

    expect(screen.getByText('Admin page')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /don.t have access/i })).not.toBeInTheDocument();
  });
});

describe('GuestRoute', () => {
  it('shows the page to a signed-out visitor', () => {
    renderRoutes(<AppRoutes />, { route: '/register' });

    expect(screen.getByText('Register page')).toBeInTheDocument();
  });

  it('sends a signed-in user on to the events', () => {
    seedSession();

    renderRoutes(<AppRoutes />, { route: '/register' });

    expect(screen.getByText('Events page')).toBeInTheDocument();
    expect(screen.queryByText('Register page')).not.toBeInTheDocument();
  });

  it('sends a user who has just signed in back to where they were going', () => {
    seedSession({ user: makeAdmin() });

    renderRoutes(<AppRoutes />, {
      route: { pathname: '/register', state: { from: { pathname: '/admin', search: '' } } },
    });

    expect(screen.getByText('Admin page')).toBeInTheDocument();
  });

  it.each([
    ['text', 'https://elsewhere.example/'],
    ['an address on another site', { pathname: '//elsewhere.example/admin' }],
    ['no path', {}],
  ])('goes to the events when the remembered place is %s', (_what, from) => {
    seedSession({ user: makeAdmin() });

    renderRoutes(<AppRoutes />, { route: { pathname: '/register', state: { from } } });

    expect(screen.getByText('Events page')).toBeInTheDocument();
  });
});

describe('links in the no-access page', () => {
  it('is a real link, so it works without scripts running', () => {
    seedSession();
    renderRoutes(
      <Routes>
        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<Link to="/">never shown</Link>} />
        </Route>
      </Routes>,
      { route: '/admin' },
    );

    expect(screen.getByRole('link', { name: /back to events/i }).tagName).toBe('A');
  });
});
