import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { NOW } from './msw/factories';
import { server } from './msw/server';

// findBy and waitFor give a slow machine more than the default second before giving up.
configure({ asyncUtilTimeout: 5000 });

// A request that no handler answers fails the test instead of going to the real network.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));

// "Now" is the same instant in every test, so a session that expires "in an hour" does not
// quietly become expired when the real calendar passes the fixture dates. Only Date is
// frozen here; a test that needs timers calls vi.useFakeTimers() itself.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

// A spy a test made (on console, on Storage) must not outlive it, even when the test fails halfway.
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  server.resetHandlers();
  server.events.removeAllListeners();
  window.localStorage.clear();
  vi.useRealTimers();
});

afterAll(() => server.close());
