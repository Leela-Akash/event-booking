import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';

// The style guide exists only in development. `import.meta.env.DEV` is replaced by `false`
// in a production build, so this import, and the page behind it, never reach the bundle.
const StyleguidePage = import.meta.env.DEV ? lazy(() => import('./pages/StyleguidePage')) : null;

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            <main className="min-h-screen p-8">
              <h1 className="text-3xl font-semibold">Event Booking</h1>
            </main>
          }
        />
        {StyleguidePage ? (
          <Route
            path="/styleguide"
            element={
              <Suspense fallback={null}>
                <StyleguidePage />
              </Suspense>
            }
          />
        ) : null}
      </Routes>
    </BrowserRouter>
  );
}
