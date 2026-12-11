import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../context/AuthContext';
import ForbiddenPage from '../../pages/ForbiddenPage';

/** Lets administrators through. The API checks the role again on every request. */
export function AdminRoute() {
  const { isAuthenticated, isAdmin, loggedOutAt } = useAuth();
  const location = useLocation();
  // After a deliberate logout the page being left is not where the next person should land.
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={loggedOutAt === location.key ? undefined : { from: location }}
      />
    );
  }
  if (!isAdmin) return <ForbiddenPage />;
  return <Outlet />;
}
