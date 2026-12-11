import type {
  ApiEvent,
  Booking,
  ErrorBody,
  LoginResult,
  Pagination,
  User,
} from '../../src/services/types';

/** The fixed "now" for tests that use fake timers: 15 December 2026, 15:30 in India. */
export const NOW = new Date('2026-12-15T10:00:00.000Z');
export const DAY_MS = 24 * 60 * 60 * 1000;

let counter = 0;
/** A valid, unique UUID for each call, so two factory objects never share an id. */
function nextId(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
}

/** An ISO instant this many milliseconds after NOW. */
export function afterNow(ms: number): string {
  return new Date(NOW.getTime() + ms).toISOString();
}

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: nextId(),
    name: 'Asha Rao',
    email: 'asha@example.com',
    role: 'USER',
    createdAt: afterNow(-30 * DAY_MS),
    ...overrides,
  };
}

export function makeAdmin(overrides: Partial<User> = {}): User {
  return makeUser({
    name: 'Administrator',
    email: 'admin@example.com',
    role: 'ADMIN',
    ...overrides,
  });
}

/** An upcoming event with plenty of seats; override what a test cares about. */
export function makeEvent(overrides: Partial<ApiEvent> = {}): ApiEvent {
  const totalSeats = overrides.totalSeats ?? 500;
  return {
    id: nextId(),
    code: 'DEMO-MUM-01',
    name: 'Winter Indie Night (Demo)',
    venue: 'Jio World Garden, Mumbai',
    category: 'CONCERT',
    startsAt: afterNow(14 * DAY_MS),
    ticketPriceInPaise: 149_900,
    totalSeats,
    seatsAvailable: totalSeats,
    createdAt: afterNow(-7 * DAY_MS),
    updatedAt: afterNow(-7 * DAY_MS),
    ...overrides,
  };
}

/** A confirmed booking of two tickets for an upcoming event. */
export function makeBooking(overrides: Partial<Booking> = {}): Booking {
  const event = overrides.event ?? {
    id: nextId(),
    code: 'DEMO-MUM-01',
    name: 'Winter Indie Night (Demo)',
    venue: 'Jio World Garden, Mumbai',
    category: 'CONCERT' as const,
    startsAt: afterNow(14 * DAY_MS),
  };
  const tickets = overrides.tickets ?? 2;
  const unitPriceInPaise = overrides.unitPriceInPaise ?? 149_900;
  return {
    id: nextId(),
    bookingReference: 'EB-7K3QX9M2D4VHT8WA',
    tickets,
    unitPriceInPaise,
    totalPriceInPaise: tickets * unitPriceInPaise,
    status: 'CONFIRMED',
    bookedAt: afterNow(-1 * DAY_MS),
    cancelledAt: null,
    event,
    ...overrides,
  };
}

export function makePagination(overrides: Partial<Pagination> = {}): Pagination {
  return { page: 1, pageSize: 12, total: 1, totalPages: 1, ...overrides };
}

/** What POST /api/auth/login returns, with a token that is only a placeholder string. */
export function makeLoginResult(overrides: Partial<LoginResult> = {}): LoginResult {
  return { token: 'test-token', expiresIn: 3600, user: makeUser(), ...overrides };
}

export function makeErrorBody(
  code: string,
  message: string,
  details?: ErrorBody['error']['details'],
): ErrorBody {
  return { error: { code, message, ...(details ? { details } : {}) } };
}
