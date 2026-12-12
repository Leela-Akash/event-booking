import { screen, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router';
import { AdminRoute } from '../../src/components/guards/AdminRoute';
import { ProtectedRoute } from '../../src/components/guards/ProtectedRoute';
import { AppShell } from '../../src/components/layout/AppShell';
import { makeAdmin, makeUser } from '../msw/factories';
import { renderRoutes } from '../utils/renderApp';
import { seedSession, storedSession } from '../utils/session';

function ShellRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/events" element={<h1>Events page</h1>} />
        <Route path="/bookings" element={<h1>Bookings page</h1>} />
        <Route path="/admin" element={<h1>Admin page</h1>} />
        <Route path="/login" element={<h1>Login page</h1>} />
        <Route path="/register" element={<h1>Register page</h1>} />
      </Route>
    </Routes>
  );
}

const nav = () => screen.getByRole('navigation', { name: 'Main' });

describe('NavBar', () => {
  it('has a main navigation with the app name linking to the events', () => {
    seedSession();

    renderRoutes(<ShellRoutes />, { route: '/events' });

    expect(within(nav()).getByRole('link', { name: /event booking/i })).toHaveAttribute(
      'href',
      '/events',
    );
  });

  it('shows a regular user the events and their bookings, but no admin link', () => {
    seedSession({ user: makeUser({ name: 'Asha Rao', role: 'USER' }) });

    renderRoutes(<ShellRoutes />, { route: '/events' });

    expect(within(nav()).getByRole('link', { name: 'Events' })).toHaveAttribute('href', '/events');
    expect(within(nav()).getByRole('link', { name: 'My bookings' })).toHaveAttribute(
      'href',
      '/bookings',
    );
    expect(within(nav()).queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    expect(within(nav()).getByText('Asha Rao')).toBeInTheDocument();
    expect(within(nav()).getByRole('button', { name: 'Log out' })).toBeInTheDocument();
    expect(within(nav()).queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
  });

  it('shows an administrator the admin link', () => {
    seedSession({ user: makeAdmin() });

    renderRoutes(<ShellRoutes />, { route: '/events' });

    expect(within(nav()).getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
  });

  it('shows a signed-out visitor only the way in', () => {
    renderRoutes(<ShellRoutes />, { route: '/login' });

    expect(within(nav()).getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(within(nav()).getByRole('link', { name: 'Register' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(within(nav()).queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
    expect(within(nav()).queryByRole('link', { name: 'Events' })).not.toBeInTheDocument();
    expect(within(nav()).queryByRole('link', { name: 'My bookings' })).not.toBeInTheDocument();
    expect(within(nav()).queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('marks the page the user is on', () => {
    seedSession();

    renderRoutes(<ShellRoutes />, { route: '/bookings' });

    expect(within(nav()).getByRole('link', { name: 'My bookings' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav()).getByRole('link', { name: 'Events' })).not.toHaveAttribute('aria-current');
  });

  it('draws the mark for the current page in ink, which can be seen, and not in turmeric (1.7 to 1 on the page)', () => {
    seedSession();

    renderRoutes(<ShellRoutes />, { route: '/bookings' });

    const current = within(nav()).getByRole('link', { name: 'My bookings' });
    expect(current).toHaveClass('underline', 'decoration-ink');
    expect(current).not.toHaveClass('decoration-turmeric');
  });

  it('logs out: clears the stored session and goes to the login page', async () => {
    seedSession();
    const { user } = renderRoutes(<ShellRoutes />, { route: '/events' });

    await user.click(within(nav()).getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Login page' })).toBeInTheDocument();
    expect(storedSession()).toBeNull();
    expect(within(nav()).getByRole('link', { name: 'Log in' })).toBeInTheDocument();
  });

  it('shows the current page inside the main landmark', () => {
    seedSession();

    renderRoutes(<ShellRoutes />, { route: '/events' });

    expect(
      within(screen.getByRole('main')).getByRole('heading', { name: 'Events page' }),
    ).toBeInTheDocument();
  });
});

describe('NavBar: logging out from a page that needs a session', () => {
  /** A login page that says where the visitor was trying to go, as the real one will need to. */
  function LoginProbe() {
    const state = useLocation().state as { from?: { pathname: string } } | null;
    return (
      <div>
        <h1>Login page</h1>
        <p>{state?.from ? `came from ${state.from.pathname}` : 'came from nowhere'}</p>
      </div>
    );
  }

  function GuardedRoutes() {
    return (
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/login" element={<LoginProbe />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/bookings" element={<h1>Bookings page</h1>} />
          </Route>
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<h1>Admin page</h1>} />
          </Route>
        </Route>
      </Routes>
    );
  }

  it.each([
    ['an administrator on /admin', '/admin', makeAdmin()],
    ['a user on /bookings', '/bookings', makeUser()],
  ])(
    'does not leave %s as the place to return to after logging out',
    async (_who, route, signedIn) => {
      seedSession({ user: signedIn });
      const { user } = renderRoutes(<GuardedRoutes />, { route });

      await user.click(within(nav()).getByRole('button', { name: 'Log out' }));

      expect(await screen.findByRole('heading', { name: 'Login page' })).toBeInTheDocument();
      expect(screen.getByText('came from nowhere')).toBeInTheDocument();
    },
  );

  it('still remembers where a signed-out visitor was going', () => {
    renderRoutes(<GuardedRoutes />, { route: '/admin' });

    expect(screen.getByText('came from /admin')).toBeInTheDocument();
  });
});
