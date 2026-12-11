import { Outlet } from 'react-router';
import { NavBar } from './NavBar';

/** The page frame: the navigation, then the current page. */
export function AppShell() {
  return (
    <>
      <NavBar />
      <main>
        <Outlet />
      </main>
    </>
  );
}
