export interface MoneyParts {
  /** The whole rupees, grouped the Indian way ("1,499", "1,23,456"). */
  amount: string;
  /** Two digits of paise, or null when the price is a whole number of rupees. */
  paise: string | null;
  free: boolean;
}

const INDIAN = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** The same price in pieces, for the printed-fare Price component. */
export function moneyParts(paise: number): MoneyParts {
  const rupees = Math.floor(paise / 100);
  const remainder = paise % 100;
  return {
    amount: INDIAN.format(rupees),
    paise: remainder === 0 ? null : String(remainder).padStart(2, '0'),
    free: paise === 0,
  };
}

/** A price in paise as text for sentences and labels: "₹1,499", "₹799.50", "Free". */
export function formatMoney(paise: number): string {
  const parts = moneyParts(paise);
  if (parts.free) return 'Free';
  return `₹${parts.amount}${parts.paise ? `.${parts.paise}` : ''}`;
}
