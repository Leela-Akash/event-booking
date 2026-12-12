import { useEffect, useState } from 'react';
import { subscribeToTicker } from './ticker';

/** The current time in milliseconds, refreshed every second from the shared ticker. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => subscribeToTicker(() => setNow(Date.now())), []);
  return now;
}
