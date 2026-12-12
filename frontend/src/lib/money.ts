export interface MoneyParts {
  /** The whole rupees, grouped the Indian way ("1,499", "1,23,456"). */
  amount: string;
  /** Two digits of paise, or null when the price is a whole number of rupees. */
  paise: string | null;
  free: boolean;
}

/** A price in paise as text for sentences and labels: "₹1,499", "₹799.50", "Free". Skeleton: empty. */
export function formatMoney(paise: number): string {
  void paise;
  return '';
}

/** The same price in pieces, for the printed-fare Price component. Skeleton: empty. */
export function moneyParts(paise: number): MoneyParts {
  void paise;
  return { amount: '', paise: null, free: false };
}
