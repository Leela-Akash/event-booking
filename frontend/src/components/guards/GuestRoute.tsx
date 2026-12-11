import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../context/AuthContext';

/**
 * Where a visitor was trying to go before the guards sent them to log in, if that is a path on
 * this site. Anything else (text, another site, a missing path) is ignored.
 */
function placeToReturnTo(state: unknown): string | null {
  const from = (state as { from?: { pathname?: unknown; search?: unknown; hash?: unknown } } | null)
    ?.from;
  if (typeof from?.pathname !== 'string') return null;
  if (!from.pathname.startsWith('/') || from.pathname.startsWith('//')) return null;
  const search = typeof from.search === 'string' ? from.search : '';
  const hash = typeof from.hash === 'string' ? from.hash : '';
  return `${from.pathname}${search}${hash}`;
}

/**
 * For the login and register pages: a signed-in user has no reason to see them, so they are sent
 * back to where they were going, or to the events.
 */
export function GuestRoute() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (isAuthenticated)
    return <Navigate to={placeToReturnTo(location.state) ?? '/events'} replace />;
  return <Outlet />;
}
