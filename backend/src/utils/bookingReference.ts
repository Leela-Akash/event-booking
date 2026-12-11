import { randomBytes } from 'node:crypto';

export type RandomBytes = (size: number) => Uint8Array;

// Crockford Base32: no I, L, O or U, so a reference read aloud or typed from a screenshot
// cannot be mixed up (0 and O, 1 and I and L).
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

// 10 bytes = 80 bits = 16 characters of 5 bits each, with nothing left over.
const BYTES = 10;

/**
 * EB- followed by 80 random bits. Random rather than derived from the database id, so a
 * reference cannot be guessed from another one. The random source is injectable so the
 * encoding can be checked against known values.
 */
export function generateBookingReference(random: RandomBytes = randomBytes): string {
  const source = random(BYTES);
  if (source.length !== BYTES) {
    throw new Error(`Booking reference needs ${BYTES} random bytes, got ${source.length}`);
  }

  let bits = 0n;
  for (const byte of source) bits = (bits << 8n) | BigInt(byte);

  let code = '';
  for (let shift = 75n; shift >= 0n; shift -= 5n) {
    code += ALPHABET[Number((bits >> shift) & 31n)];
  }
  return `EB-${code}`;
}
