import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ADMIN_ERRORS, FORM_MESSAGES } from '../msw/adminCopy';

const backend = (file: string) =>
  readFileSync(resolve(__dirname, '../../../backend/src', file), 'utf8');

const schemas = backend('schemas/event.schemas.ts');
const service = backend('services/EventService.ts');
const eventTypes = backend('types/event.ts');
const everything = `${schemas}\n${service}\n${eventTypes}`;

describe('the admin copy the frontend tests rely on is still what the backend says', () => {
  it.each([
    ['EVENT_CODE_EXISTS', ADMIN_ERRORS.codeExists],
    ['EVENT_HAS_BOOKINGS', ADMIN_ERRORS.hasBookings],
    ['EVENT_NOT_FOUND', ADMIN_ERRORS.notFound],
  ] as const)('%s keeps its status, code and message', (_name, entry) => {
    expect(service).toContain(`AppError(${entry.status}, '${entry.code}', '${entry.message}')`);
  });

  it('adding seats to a started event still says so in these words', () => {
    expect(service).toContain("'EVENT_STARTED'");
    expect(service).toContain(ADMIN_ERRORS.eventStarted.message);
  });

  it('the seat limit is still a 409 that says how many seats the event has and how many more fit', () => {
    expect(service).toContain("'SEAT_LIMIT_EXCEEDED'");
    expect(service).toContain(
      'An event can have at most ${MAX_TOTAL_SEATS} seats; this one has ${event.totalSeats}, ',
    );
    expect(service).toContain('so at most ${MAX_TOTAL_SEATS - event.totalSeats} more can be added');
    expect(eventTypes).toContain('MAX_TOTAL_SEATS = 1_000_000');
  });

  it.each(Object.entries(FORM_MESSAGES))(
    'the browser check "%s" is still the backend wording',
    (_name, entry) => {
      for (const evidence of entry.evidence) expect(everything).toContain(evidence);
    },
  );

  it('keeps the field rules the browser copies: code length and pattern, name and venue lengths', () => {
    expect(schemas).toContain('.min(3,');
    expect(schemas).toContain('.max(32,');
    expect(schemas).toContain('/^[A-Z0-9][A-Z0-9_-]*$/');
    expect(schemas).toContain("text('Name', 150)");
    expect(schemas).toContain("text('Venue', 200)");
  });
});
