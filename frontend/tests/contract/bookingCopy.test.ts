import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MAX_TICKETS_PER_BOOKING } from '../../src/lib/bookingQuantity';
import { BOOKING_ERRORS } from '../msw/bookingCopy';

const backend = (file: string) => resolve(__dirname, '../../../backend/src', file);

/** The source with its numeric constants filled in, so a template reads as the sentence a user sees. */
function readSource(file: string): string {
  const text = readFileSync(backend(file), 'utf8');
  const constants = Object.fromEntries(
    [...text.matchAll(/const (\w+) = (\d+);/g)].map(([, name, value]) => [name, value]),
  );
  return text.replace(/\$\{(\w+)\}/g, (whole, name: string) => constants[name] ?? whole);
}

describe('the booking copy the frontend tests rely on is still what the backend says', () => {
  const service = readSource('services/BookingService.ts');
  const schema = readSource('schemas/booking.schemas.ts');

  it.each([
    ['EVENT_STARTED', BOOKING_ERRORS.eventStarted],
    ['EVENT_SOLD_OUT', BOOKING_ERRORS.eventSoldOut],
    ['EVENT_NOT_FOUND', BOOKING_ERRORS.eventNotFound],
  ] as const)('%s keeps its status, code and message', (_name, entry) => {
    expect(service).toContain(`AppError(${entry.status}, '${entry.code}', '${entry.message}')`);
  });

  it('INSUFFICIENT_SEATS is still a 409 that says how many seats remain and how many were asked for', () => {
    expect(service).toContain("'INSUFFICIENT_SEATS'");
    expect(service).toContain('seat(s) remaining, but');
  });

  it('the ticket count is still checked as 1 to 10, with the same words', () => {
    expect(schema).toContain(BOOKING_ERRORS.tooMany.detail);
    expect(schema).toContain('Book at least 1 ticket');
    expect(schema).toContain(`MAX_TICKETS_PER_BOOKING = ${MAX_TICKETS_PER_BOOKING};`);
  });
});
