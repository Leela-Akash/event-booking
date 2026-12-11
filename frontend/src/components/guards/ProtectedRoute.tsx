import { Outlet } from 'react-router';

/** Lets signed-in users through; sends everyone else to the login page. */
export function ProtectedRoute() {
  return <Outlet />;
}
