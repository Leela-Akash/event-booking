import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../context/AuthContext';
import { Wordmark } from '../brand/Wordmark';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-10 items-center px-1 text-[0.9375rem] font-semibold decoration-[2px] underline-offset-[0.4em] hover:underline ${
    isActive ? 'underline decoration-turmeric' : ''
  }`;

export function NavBar() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  function handleLogout() {
    logout(location.key);
    navigate('/login');
  }

  return (
    <nav
      aria-label="Main"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b-[3px] border-double border-ink/55 px-5 py-3 sm:px-8"
    >
      <Link to="/events" aria-label="Event Booking">
        <Wordmark />
      </Link>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {isAuthenticated ? (
          <>
            <NavLink to="/events" className={linkClass}>
              Events
            </NavLink>
            <NavLink to="/bookings" className={linkClass}>
              My bookings
            </NavLink>
            {isAdmin ? (
              <NavLink to="/admin" className={linkClass}>
                Admin
              </NavLink>
            ) : null}
            <span className="label">{user?.name}</span>
            <button
              type="button"
              className="btn"
              data-variant="secondary"
              data-size="sm"
              onClick={handleLogout}
            >
              Log out
            </button>
          </>
        ) : (
          <>
            <NavLink to="/login" className={linkClass}>
              Log in
            </NavLink>
            <NavLink to="/register" className={linkClass}>
              Register
            </NavLink>
          </>
        )}
      </div>
    </nav>
  );
}
