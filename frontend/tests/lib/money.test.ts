import { formatMoney, moneyParts } from '../../src/lib/money';

describe('formatMoney', () => {
  it.each([
    [149_900, '₹1,499'],
    [79_950, '₹799.50'],
    [100, '₹1'],
    [5, '₹0.05'],
    [99, '₹0.99'],
    [10_000, '₹100'],
    [12_345_600, '₹1,23,456'],
    [10_000_000, '₹1,00,000'],
    [123_456_789, '₹12,34,567.89'],
  ])('writes %i paise as %s, grouped the Indian way', (paise, expected) => {
    expect(formatMoney(paise)).toBe(expected);
  });

  it('writes nothing to pay as "Free", not as ₹0', () => {
    expect(formatMoney(0)).toBe('Free');
  });
});

describe('moneyParts', () => {
  it.each([
    [149_900, { amount: '1,499', paise: null, free: false }],
    [79_950, { amount: '799', paise: '50', free: false }],
    [5, { amount: '0', paise: '05', free: false }],
    [12_345_600, { amount: '1,23,456', paise: null, free: false }],
    [0, { amount: '0', paise: null, free: true }],
  ])('splits %i paise into %j', (paise, expected) => {
    expect(moneyParts(paise)).toEqual(expected);
  });
});
