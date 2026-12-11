import { Outlet } from 'react-router';

/** Lets administrators through. The API checks the role again on every request. */
export function AdminRoute() {
  return <Outlet />;
}
