import { useState } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { GuestRoute } from '../../src/components/guards/GuestRoute';
import { ProtectedRoute } from '../../src/components/guards/ProtectedRoute';
import LoginPage from '../../src/pages/LoginPage';
import RegisterPage from '../../src/pages/RegisterPage';
import { apiClient } from '../../src/services/apiClient';

function EventsPage() {
  const [, setDone] = useState(false);
  return (
    <div>
      <h1>Events page</h1>
      <button onClick={() => void apiClient.get('/bookings/me').catch(() => setDone(true))}>
        load bookings
      </button>
    </div>
  );
}

/** Says where the page it is rendered at is, so a test can see that nothing moved. */
function WhereAmI() {
  const location = useLocation();
  return <p>{`at ${location.pathname}`}</p>;
}

/**
 * The login and register pages the way the app serves them: behind GuestRoute, which sends a
 * signed-in user on, to where they were going or to the events.
 */
export function AuthRoutes() {
  return (
    <>
      <Routes>
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/events" element={<EventsPage />} />
          <Route path="/bookings" element={<h1>Bookings page</h1>} />
        </Route>
      </Routes>
      <WhereAmI />
    </>
  );
}

/**
 * The same pages with no guard around them. A page that signs a user in must not move them
 * itself (the guard does that), so here, with no guard, it has to stay where it is.
 */
export function UnguardedAuthRoutes() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/events" element={<h1>Events page</h1>} />
      </Routes>
      <WhereAmI />
    </>
  );
}
