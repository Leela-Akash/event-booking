interface SeatTicksProps {
  /** How many of the `of` marks are inked. */
  filled: number;
  of?: number;
  /** Turns the ink sindoor red when few seats are left. */
  low?: boolean;
  /** Spoken description, for example "38 of 500 seats left". */
  label: string;
}

/** A row of punch marks that shows how many seats are left, readable without colour. */
export function SeatTicks({ filled, of = 24, low = false, label }: SeatTicksProps) {
  return (
    <div className="ticks" data-low={low} role="img" aria-label={label}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} data-on={i < filled} />
      ))}
    </div>
  );
}
