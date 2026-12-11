import { Outlet } from 'react-router';

/** For the login and register pages: a signed-in user has no reason to see them. */
export function GuestRoute() {
  return <Outlet />;
}
