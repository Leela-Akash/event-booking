import { expect } from 'vitest';
import type { User } from '../../src/services/types';
import { makeUser, NOW } from '../msw/factories';
import type { RecordedRequest } from '../msw/server';

/**
 * The stored format is part of the contract, so it is written out by hand here and not with
 * the app's own code: if the app changes the key or the shape, these tests notice.
 */
export const STORAGE_KEY = 'event-booking.session';

export const HOUR_MS = 3_600_000;

export interface SeededSession {
  token: string;
  user: User;
  expiresAt: number;
}

/** Puts a signed-in session in localStorage, valid for an hour from the fixed NOW. */
export function seedSession(overrides: Partial<SeededSession> = {}): SeededSession {
  const session: SeededSession = {
    token: 'seed-token',
    user: makeUser(),
    expiresAt: NOW.getTime() + HOUR_MS,
    ...overrides,
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  return session;
}

/** What is in localStorage right now, parsed, or null. */
export function storedSession(): unknown {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  return raw === null ? null : JSON.parse(raw);
}

/** Asserts exactly one request was recorded and returns it. */
export function onlyRequest(requests: RecordedRequest[]): RecordedRequest {
  expect(requests).toHaveLength(1);
  return requests[0]!;
}
