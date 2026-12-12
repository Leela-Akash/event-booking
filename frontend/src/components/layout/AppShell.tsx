import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router';
import { ErrorBoundary } from '../ErrorBoundary';
import { NavBar } from './NavBar';

/** The page frame: a skip link, the navigation, then the current page. */
export function AppShell() {
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(location.pathname);

  // After the user moves to another page, focus goes to its content. Without this, focus stays on
  // a link or button that may no longer exist (after Log out, say) and a screen reader announces
  // nothing. It is the path that counts: Next, Previous and Search only change the query string of
  // the page the user is already on, and their button must keep the cursor. Remembering the last
  // path, and not "is this the first run", also keeps the page from grabbing focus on arrival when
  // StrictMode runs the effect twice in development.
  useEffect(() => {
    if (lastPath.current === location.pathname) return;
    lastPath.current = location.pathname;
    main.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  return (
    <>
      <a href="#main" className="btn skip-link">
        Skip to content
      </a>
      <NavBar />
      <main id="main" ref={main} tabIndex={-1} className="outline-none">
        <ErrorBoundary resetKey={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </>
  );
}
