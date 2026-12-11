interface PriceProps {
  /** The whole rupees, already grouped the Indian way, for example "1,499". */
  amount: string;
  /** Two digits of paise, only when the price is not a whole rupee. */
  paise?: string;
  /** A free ticket shows the word instead of a rupee sign. */
  free?: boolean;
  /** A small caption after the price, for example "per ticket". */
  unit?: string;
  className?: string;
}

/**
 * The rupee sign is set small and raised, in the display face, like the currency mark on an
 * old printed fare table. The numerals are lining and tabular so prices line up in a column.
 */
export function Price({ amount, paise, free = false, unit, className = '' }: PriceProps) {
  const spoken = free ? 'Free' : `₹${amount}${paise ? `.${paise}` : ''}`;
  return (
    <span className={`price ${className}`} data-free={free}>
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true" className="contents">
        {free ? null : <span className="price__sym">₹</span>}
        <span className="price__num">{free ? 'Free' : amount}</span>
        {paise ? <span className="price__paise">{paise}</span> : null}
        {unit ? <span className="price__unit">{unit}</span> : null}
      </span>
    </span>
  );
}
