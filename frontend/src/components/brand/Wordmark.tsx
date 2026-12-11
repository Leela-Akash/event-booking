/** The name of the app, set like a masthead: serif capitals between two rules. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex flex-col items-start leading-none ${className}`}>
      <span className="font-display text-[1.45rem] font-semibold tracking-[-0.03em]">
        Event Booking
      </span>
      <span className="label mt-1 border-t-[3px] border-double border-ink/60 pt-1 text-[0.5625rem]">
        Tickets · est. 2026
      </span>
    </span>
  );
}
