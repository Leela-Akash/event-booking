import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '../../src/context/AuthContext';

/**
 * Renders routes the way the app does: a router, then the auth provider. Sign a user in
 * first with seedSession(). The returned `user` is a userEvent instance for real clicks.
 */
export function renderRoutes(
  routes: ReactNode,
  { route = '/' }: { route?: string | { pathname: string; state?: unknown } } = {},
) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>{routes}</AuthProvider>
    </MemoryRouter>,
  );
  return { user, ...view };
}
