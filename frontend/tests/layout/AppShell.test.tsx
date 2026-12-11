import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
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
});
