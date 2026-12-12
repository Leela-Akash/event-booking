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

/**
 * The time with the zone's own short name, "7:30 PM IST" for a viewer in India and "9:00 AM EST"
 * for one in New York. A zone with no short name of its own is written as an offset, "GMT+4".
 * The zone defaults to the viewer's; a test or a caller can name one. Skeleton: empty.
 */
export function formatTimeWithZone(iso: string, timeZone?: string): string {
  void iso;
  void timeZone;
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
