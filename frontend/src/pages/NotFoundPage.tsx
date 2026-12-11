import { Link } from 'react-router';
import { usePageTitle } from '../lib/usePageTitle';

export default function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <section className="mx-auto max-w-xl px-5 py-16">
      <p className="label">404</p>
      <h1 className="mt-2 font-display text-4xl font-semibold">Page not found</h1>
      <Link to="/events" className="btn mt-6" data-variant="secondary">
        Back to events
      </Link>
    </section>
  );
}
