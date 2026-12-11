import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../../context/AuthContext';

/** For the login and register pages: a signed-in user has no reason to see them. */
export function GuestRoute() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Navigate to="/events" replace />;
  return <Outlet />;
}
