import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { vi } from 'vitest';
import { ErrorBoundary } from '../../src/components/ErrorBoundary';
import { AppShell } from '../../src/components/layout/AppShell';
import { renderRoutes } from '../utils/renderApp';
import { seedSession } from '../utils/session';

function Broken(): never {
  throw new Error('a page that cannot render');
}

describe('ErrorBoundary', () => {
  // React logs every error it catches; the tests expect them.
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows what went wrong in words, with a way out, instead of a blank page', () => {
    render(
      <MemoryRouter>
        <ErrorBoundary resetKey="/events">
          <Broken />
        </ErrorBoundary>
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to events' })).toHaveAttribute('href', '/events');
  });

  it('shows the page itself when nothing is wrong', () => {
    render(
      <MemoryRouter>
        <ErrorBoundary resetKey="/events">
          <h1>Fine page</h1>
        </ErrorBoundary>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Fine page' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tries again when the user moves to another page: one broken page does not break the rest', () => {
    const view = render(
      <MemoryRouter>
        <ErrorBoundary resetKey="/events">
          <Broken />
        </ErrorBoundary>
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();

    view.rerender(
      <MemoryRouter>
        <ErrorBoundary resetKey="/bookings">
          <h1>Bookings page</h1>
        </ErrorBoundary>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Bookings page' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('a page that throws inside the app shell', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('keeps the navigation, so the user can go somewhere else', async () => {
    seedSession();
    const { user } = renderRoutes(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/events" element={<Broken />} />
          <Route path="/bookings" element={<h1>Bookings page</h1>} />
        </Route>
      </Routes>,
      { route: '/events' },
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    await user.click(screen.getByRole('link', { name: 'My bookings' }));

    expect(await screen.findByRole('heading', { name: 'Bookings page' })).toBeInTheDocument();
  });
});
