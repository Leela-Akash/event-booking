import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** When this changes (the user went to another page) a page that broke is tried again. */
  resetKey: string;
}

interface ErrorBoundaryState {
  failed: boolean;
}

/**
 * Catches an error thrown while a page renders, so one bad answer from the server (a date that
 * cannot be read, say) shows a message and a way out instead of unmounting the whole app to a
 * blank page. It sits inside the page frame, so the navigation stays.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('A page failed to render', error, info.componentStack);
  }

  componentDidUpdate(previous: ErrorBoundaryProps): void {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="mx-auto max-w-xl px-5 py-16">
        <div role="alert">
          <h1 className="font-display text-4xl font-semibold">Something went wrong</h1>
          <p className="mt-3 text-ink-2">
            This page could not be shown. Reload it, or go back to the events.
          </p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Reload the page
          </button>
          <Link to="/events" className="btn" data-variant="secondary">
            Back to events
          </Link>
        </div>
      </section>
    );
  }
}
