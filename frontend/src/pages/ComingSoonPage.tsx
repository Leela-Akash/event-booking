import { usePageTitle } from '../lib/usePageTitle';

/** A stand-in for a page that a later group builds, so the guards and navigation can be run. */
export default function ComingSoonPage({ title, group }: { title: string; group: string }) {
  usePageTitle(title);
  return (
    <section className="mx-auto max-w-3xl px-5 py-16">
      <p className="label">Group {group}</p>
      <h1 className="mt-2 font-display text-5xl font-semibold">{title}</h1>
      <p className="mt-3 text-ink-2">This page is built in a later step.</p>
    </section>
  );
}
