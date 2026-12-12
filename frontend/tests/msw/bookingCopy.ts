/**
 * What the real backend says when a booking is refused or invalid, word for word. The booking tests
 * reply with these, so a screen that passes them shows what a user would really see.
 * tests/contract/bookingCopy.test.ts proves each string is still in the backend's source.
 */
export const BOOKING_ERRORS = {
  eventStarted: { status: 409, code: 'EVENT_STARTED', message: 'This event has already started' },
  eventSoldOut: { status: 409, code: 'EVENT_SOLD_OUT', message: 'This event is sold out' },
  eventNotFound: { status: 404, code: 'EVENT_NOT_FOUND', message: 'Event not found' },
  tooMany: {
    status: 400,
    code: 'VALIDATION_ERROR',
    message: 'Request validation failed',
    field: 'tickets',
    detail: 'You can book at most 10 tickets at once',
  },
} as const;

/** The refusal for asking for more seats than are left, as the backend words it. */
export function insufficientSeats(left: number, wanted: number) {
  return {
    status: 409,
    code: 'INSUFFICIENT_SEATS',
    message: `Only ${left} seat(s) remaining, but ${wanted} requested`,
  } as const;
}
