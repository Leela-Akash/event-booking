import { Link } from 'react-router';
import { usePageTitle } from '../lib/usePageTitle';

/** Shown to a signed-in user who opens a page meant for administrators. */
export default function ForbiddenPage() {
  usePageTitle('No access');
  return (
    <section className="mx-auto max-w-xl px-5 py-16">
      <p className="label">403</p>
      <h1 className="mt-2 font-display text-4xl font-semibold">
        You don&rsquo;t have access to this page
      </h1>
      <p className="mt-3 text-ink-2">This page is for administrators.</p>
      <Link to="/events" className="btn mt-6" data-variant="secondary">
        Back to events
      </Link>
    </section>
  );
}
