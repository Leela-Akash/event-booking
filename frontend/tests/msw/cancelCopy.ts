/**
 * What the real backend says when a cancel is refused, word for word. The cancel tests reply with
 * these, so a screen that passes them shows what a user would really see.
 * tests/contract/cancelCopy.test.ts proves each string is still in the backend's source.
 */
export const CANCEL_ERRORS = {
  alreadyCancelled: {
    status: 409,
    code: 'BOOKING_ALREADY_CANCELLED',
    message: 'This booking is already cancelled',
  },
  eventStarted: {
    status: 409,
    code: 'EVENT_STARTED',
    message: 'This event has already started, so the booking can no longer be cancelled',
  },
  notFound: { status: 404, code: 'BOOKING_NOT_FOUND', message: 'Booking not found' },
} as const;
