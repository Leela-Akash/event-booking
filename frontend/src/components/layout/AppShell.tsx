import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router';
import { NavBar } from './NavBar';

/** The page frame: a skip link, the navigation, then the current page. */
export function AppShell() {
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  // After the user moves to another page, focus goes to its content. Without this, focus stays on
  // a link or button that may no longer exist (after Log out, say) and a screen reader announces
  // nothing. The first page load is left alone, so the page does not grab focus on arrival.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    main.current?.focus({ preventScroll: true });
  }, [location.key]);

  return (
    <>
      <a href="#main" className="btn skip-link">
        Skip to content
      </a>
      <NavBar />
      <main id="main" ref={main} tabIndex={-1} className="outline-none">
        <Outlet />
      </main>
    </>
  );
}
