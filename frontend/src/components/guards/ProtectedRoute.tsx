import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../context/AuthContext';

/** Lets signed-in users through; sends everyone else to the login page, remembering where. */
export function ProtectedRoute() {
  const { isAuthenticated, loggedOutAt } = useAuth();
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
  return <Outlet />;
}
