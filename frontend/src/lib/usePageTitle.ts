import { useEffect } from 'react';

const APP_NAME = 'Event Booking';

/** Titles the browser tab "<page> · Event Booking", so a screen reader and the history say where you are. */
export function usePageTitle(page: string): void {
  useEffect(() => {
    document.title = `${page} · ${APP_NAME}`;
  }, [page]);
}
