/** The most tickets one booking may hold. The backend enforces the same number (booking.schemas.ts). */
export const MAX_TICKETS_PER_BOOKING = 10;

/** The most tickets someone can ask for at once: the cap, or the seats left if that is fewer. */
export function maxTicketsFor(seatsAvailable: number): number {
  return Math.max(0, Math.min(MAX_TICKETS_PER_BOOKING, seatsAvailable));
}

/**
 * A wanted number of tickets brought inside what is allowed: at least 1 and at most
 * `maxTicketsFor(seatsAvailable)`; 0 when no seat is left, because there is then nothing to choose.
 */
export function clampQuantity(quantity: number, seatsAvailable: number): number {
  const most = maxTicketsFor(seatsAvailable);
  if (most === 0) return 0;
  return Math.min(most, Math.max(1, quantity));
}

/** What a booking costs in paise: tickets times the unit price. */
export function bookingTotal(quantity: number, unitPriceInPaise: number): number {
  return quantity * unitPriceInPaise;
}
