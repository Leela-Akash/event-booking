type Zone = string | undefined;

function parts(iso: string, options: Intl.DateTimeFormatOptions, timeZone?: Zone) {
  const found: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat('en-US', { ...options, timeZone }).formatToParts(
    new Date(iso),
  )) {
    found[part.type] = part.value;
  }
  return found;
}

const CLOCK: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', hour12: true };

function clock(found: Record<string, string>): string {
  return `${found.hour}:${found.minute} ${found.dayPeriod}`;
}

/** An instant as "Sat, 19 Dec 2026, 7:30 PM" in the viewer's own time zone. */
export function formatDateTime(iso: string): string {
  const found = parts(iso, {
    ...CLOCK,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${found.weekday}, ${found.day} ${found.month} ${found.year}, ${clock(found)}`;
}

/** Just the date, "Sat, 19 Dec 2026", in the viewer's time zone. */
export function formatDate(iso: string): string {
  const found = parts(iso, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return `${found.weekday}, ${found.day} ${found.month} ${found.year}`;
}

/** Just the time, "7:30 PM", in the viewer's time zone. */
export function formatTime(iso: string): string {
  return clock(parts(iso, CLOCK));
}

/** A name like "GMT+5:30" is only an offset: the zone has no short name in that language. */
const isOffset = (name: string | undefined) => !name || /^(GMT|UTC)[+-]/.test(name);

/**
 * The time with the zone's own short name, "7:30 PM IST" for a viewer in India and "9:00 AM EST"
 * for one in New York. English as spoken in the United States has no short name for Indian time
 * and writes "GMT+5:30"; English as spoken in India does, so it is asked when the first has only
 * an offset. A zone that neither names is written as an offset, "GMT+4". The zone defaults to the
 * viewer's; a test or a caller can name one.
 */
export function formatTimeWithZone(iso: string, timeZone?: string): string {
  const base = parts(iso, { ...CLOCK, timeZoneName: 'short' }, timeZone);
  let zone = base.timeZoneName;
  if (isOffset(zone)) {
    const indian = new Intl.DateTimeFormat('en-IN', { ...CLOCK, timeZone, timeZoneName: 'short' })
      .formatToParts(new Date(iso))
      .find((part) => part.type === 'timeZoneName')?.value;
    if (!isOffset(indian)) zone = indian;
  }
  return `${clock(base)} ${zone}`;
}

export interface DateTile {
  /** "19" */
  day: string;
  /** "Dec" */
  month: string;
  /** "Sat" */
  weekday: string;
}

/** The pieces of the date tile on a card, in the viewer's time zone. */
export function dateTile(iso: string): DateTile {
  const found = parts(iso, { day: 'numeric', month: 'short', weekday: 'short' });
  return { day: found.day ?? '', month: found.month ?? '', weekday: found.weekday ?? '' };
}
