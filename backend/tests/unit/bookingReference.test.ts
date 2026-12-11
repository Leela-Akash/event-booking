import { generateBookingReference } from '../../src/utils/bookingReference';

// Crockford Base32: digits and letters with I, L, O and U left out, so a reference read out
// over the phone or typed from a screenshot cannot be confused (0 and O, 1 and I and L).
const FORMAT = /^EB-[0-9A-HJKMNP-TV-Z]{16}$/;

const bytes = (...values: number[]) => Uint8Array.from(values);

describe('generateBookingReference (T3 3.2, BR10)', () => {
  it('is EB- followed by 16 Crockford Base32 characters', () => {
    expect(generateBookingReference()).toMatch(FORMAT);
  });

  it('draws exactly 10 random bytes, which is 80 bits of entropy', () => {
    const asked: number[] = [];

    generateBookingReference((size) => {
      asked.push(size);
      return new Uint8Array(size);
    });

    expect(asked).toEqual([10]);
  });

  it.each([
    ['all zero bits', bytes(0, 0, 0, 0, 0, 0, 0, 0, 0, 0), 'EB-0000000000000000'],
    [
      'all one bits',
      bytes(255, 255, 255, 255, 255, 255, 255, 255, 255, 255),
      'EB-ZZZZZZZZZZZZZZZZ',
    ],
    [
      'the first sixteen symbols in order',
      bytes(0x00, 0x44, 0x32, 0x14, 0xc7, 0x42, 0x54, 0xb6, 0x35, 0xcf),
      'EB-0123456789ABCDEF',
    ],
    [
      'the last sixteen symbols in order',
      bytes(0x84, 0x65, 0x3a, 0x56, 0xd7, 0xc6, 0x75, 0xbe, 0x77, 0xdf),
      'EB-GHJKMNPQRSTVWXYZ',
    ],
  ])('encodes %s in five-bit groups', (_label, input, expected) => {
    expect(generateBookingReference(() => input)).toBe(expected);
  });

  it('gives a different reference every time: 1,000 in a row, none repeated', () => {
    const references = new Set(Array.from({ length: 1000 }, () => generateBookingReference()));

    expect(references.size).toBe(1000);
  });

  it('only ever uses characters from the alphabet, never I, L, O or U', () => {
    const sample = Array.from({ length: 500 }, () => generateBookingReference()).join('');

    expect(sample.replaceAll('EB-', '')).toMatch(/^[0-9A-HJKMNP-TV-Z]+$/);
  });

  it('is not a UUID and does not look like a database id', () => {
    expect(generateBookingReference()).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it('refuses a random source that returns the wrong number of bytes, instead of making a weak reference', () => {
    expect(() => generateBookingReference(() => new Uint8Array(4))).toThrow();
  });
});
