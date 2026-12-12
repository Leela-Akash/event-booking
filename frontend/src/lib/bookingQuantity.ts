/** The most tickets one booking may hold. The backend enforces the same number (booking.schemas.ts). */
export const MAX_TICKETS_PER_BOOKING = 10;

/**
 * The most tickets someone can ask for at once: the cap, or the seats left if that is fewer, and
 * never below zero. Skeleton: always 0.
 */
export function maxTicketsFor(seatsAvailable: number): number {
  void seatsAvailable;
  return 0;
}

/**
 * A wanted number of tickets brought inside what is allowed: at least 1 and at most
 * `maxTicketsFor(seatsAvailable)`; 0 when no seat is left. Skeleton: always 0.
 */
export function clampQuantity(quantity: number, seatsAvailable: number): number {
  void quantity;
  void seatsAvailable;
  return 0;
}

/** What a booking costs in paise: tickets times the unit price. Skeleton: always 0. */
export function bookingTotal(quantity: number, unitPriceInPaise: number): number {
  void quantity;
  void unitPriceInPaise;
  return 0;
}
