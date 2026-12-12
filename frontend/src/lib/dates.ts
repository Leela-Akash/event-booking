/** An instant as "Sat, 19 Dec 2026, 7:30 PM" in the viewer's own time zone. Skeleton: empty. */
export function formatDateTime(iso: string): string {
  void iso;
  return '';
}

/** Just the time, "7:30 PM", in the viewer's time zone. Skeleton: empty. */
export function formatTime(iso: string): string {
  void iso;
  return '';
}

export interface DateTile {
  /** "19" */
  day: string;
  /** "Dec" */
  month: string;
  /** "Sat" */
  weekday: string;
}

/** The pieces of the date tile on a card, in the viewer's time zone. Skeleton: empty. */
export function dateTile(iso: string): DateTile {
  void iso;
  return { day: '', month: '', weekday: '' };
}
