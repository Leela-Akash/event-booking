/**
 * What the real backend says when an administrator's request is refused, word for word, and the
 * messages the admin forms must show for a mistake caught in the browser. The admin tests reply and
 * assert with these. tests/contract/adminCopy.test.ts proves each is still in the backend's source.
 */
export const ADMIN_ERRORS = {
  codeExists: {
    status: 409,
    code: 'EVENT_CODE_EXISTS',
    message: 'An event with this code already exists',
  },
  hasBookings: {
    status: 409,
    code: 'EVENT_HAS_BOOKINGS',
    message: 'This event has bookings and cannot be deleted',
  },
  notFound: { status: 404, code: 'EVENT_NOT_FOUND', message: 'Event not found' },
  eventStarted: {
    status: 409,
    code: 'EVENT_STARTED',
    message: 'This event has already started, so seats can no longer be added',
  },
  seatLimit: {
    status: 409,
    code: 'SEAT_LIMIT_EXCEEDED',
    message:
      'An event can have at most 1000000 seats; this one has 999990, so at most 10 more can be added',
  },
} as const;

/**
 * The browser's own checks use the backend's wording. `evidence` is what must still be in the
 * backend's source for the wording to be true: a literal, or the template the sentence is made from.
 */
export const FORM_MESSAGES = {
  codeRequired: { message: 'Code is required', evidence: ["'Code is required'"] },
  codeShort: {
    message: 'Code must be at least 3 characters',
    evidence: ["'Code must be at least 3 characters'"],
  },
  codeLong: {
    message: 'Code must be at most 32 characters',
    evidence: ["'Code must be at most 32 characters'"],
  },
  codeChars: {
    message: 'Code may only contain letters, digits, - and _',
    evidence: ["'Code may only contain letters, digits, - and _'"],
  },
  nameRequired: {
    message: 'Name is required',
    evidence: ["text('Name', 150)", '`${label} is required`'],
  },
  nameLong: {
    message: 'Name must be at most 150 characters',
    evidence: ["text('Name', 150)", '`${label} must be at most ${max} characters`'],
  },
  venueRequired: {
    message: 'Venue is required',
    evidence: ["text('Venue', 200)", '`${label} is required`'],
  },
  venueLong: {
    message: 'Venue must be at most 200 characters',
    evidence: ["text('Venue', 200)", '`${label} must be at most ${max} characters`'],
  },
  startsInPast: {
    message: 'Start time must be in the future',
    evidence: ["'Start time must be in the future'"],
  },
  priceNegative: { message: 'Price cannot be negative', evidence: ["'Price cannot be negative'"] },
  // The price limit is the backend's number, said in rupees: 10000000 paise.
  priceLimitPaise: { message: '₹1,00,000', evidence: ['MAX_PRICE_IN_PAISE = 10_000_000'] },
  seatsWhole: {
    message: 'Total seats must be a whole number',
    evidence: ["'Total seats must be a whole number'"],
  },
  seatsAtLeastOne: {
    message: 'An event needs at least 1 seat',
    evidence: ["'An event needs at least 1 seat'"],
  },
  seatsMost: {
    message: 'Total seats must be at most 1000000',
    evidence: ['`Total seats must be at most ${MAX_TOTAL_SEATS}`'],
  },
  addWhole: {
    message: 'Seats must be a whole number',
    evidence: ["'Seats must be a whole number'"],
  },
  addAtLeastOne: { message: 'Add at least 1 seat', evidence: ["'Add at least 1 seat'"] },
  addMost: {
    message: 'Add at most 100000 seats at a time',
    evidence: [
      '`Add at most ${MAX_SEATS_PER_ADDITION} seats at a time`',
      'MAX_SEATS_PER_ADDITION = 100_000',
    ],
  },
} as const;
