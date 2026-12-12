import { render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '../../src/context/AuthContext';
import { AppShell } from '../../src/components/layout/AppShell';
import { renderRoutes } from '../utils/renderApp';
import { seedSession } from '../utils/session';

function ShellRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/events" element={<h1>Events page</h1>} />
        <Route path="/bookings" element={<h1>Bookings page</h1>} />
      </Route>
    </Routes>
  );
}

describe('AppShell: moving around with a keyboard or a screen reader', () => {
  it('starts with a skip link that goes to the main content', async () => {
    seedSession();
    const { user } = renderRoutes(<ShellRoutes />, { route: '/events' });

    await user.tab();

    const skip = screen.getByRole('link', { name: /skip to content/i });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('does not take focus on the first page load', () => {
    seedSession();

    renderRoutes(<ShellRoutes />, { route: '/events' });

    expect(screen.getByRole('main')).not.toHaveFocus();
  });

  it('moves focus to the new page when the user navigates, so it is announced and not lost', async () => {
    seedSession();
    const { user } = renderRoutes(<ShellRoutes />, { route: '/events' });

    await user.click(screen.getByRole('link', { name: 'My bookings' }));

    expect(await screen.findByRole('heading', { name: 'Bookings page' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('leaves focus where it is when only the query string changes: Next and Search stay on their button', async () => {
    seedSession();
    const { user } = renderRoutes(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/events" element={<Link to="/events?page=2">Next page</Link>} />
        </Route>
      </Routes>,
      { route: '/events' },
    );
    const next = screen.getByRole('link', { name: 'Next page' });

    await user.click(next);

    expect(next).toHaveFocus();
    expect(screen.getByRole('main')).not.toHaveFocus();
  });

  it('does not take focus on the first page load in development, where StrictMode runs effects twice', () => {
    seedSession();

    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/events']}>
          <AuthProvider>
            <ShellRoutes />
          </AuthProvider>
        </MemoryRouter>
      </StrictMode>,
    );

    expect(screen.getByRole('main')).not.toHaveFocus();
  });
});
