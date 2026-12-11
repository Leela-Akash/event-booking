import { randomBytes } from 'node:crypto';

export type RandomBytes = (size: number) => Uint8Array;

// SKELETON: always returns the same well-formed reference and ignores the random source.
// Replaced in the GREEN commit.
export function generateBookingReference(random: RandomBytes = randomBytes): string {
  void random;
  return 'EB-0000000000000000';
}
