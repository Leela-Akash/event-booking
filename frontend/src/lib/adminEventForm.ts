import type { ApiEvent, EventCategory } from '../services/types';
import type { EventInput, NewEventInput } from '../services/adminEventService';
import { formatMoney } from './money';
import type { FieldErrors } from './validation';

/** The form's fields, in the order they appear. The names are the API's, so its messages find them. */
export const EVENT_FIELDS = [
  'code',
  'name',
  'venue',
  'category',
  'startsAt',
  'ticketPriceInPaise',
  'totalSeats',
] as const;

export type EventField = (typeof EVENT_FIELDS)[number];

/** What is typed in the form. Everything is text until it is checked: that is what an input holds. */
export interface EventFormValues {
  code: string;
  name: string;
  venue: string;
  /** An EventCategory, or '' until one is chosen. */
  category: EventCategory | '';
  /** What a datetime-local input holds: "2026-12-20T19:30", in the viewer's own time zone. */
  startsAt: string;
  /** Rupees as typed: "499", "499.50", "0". */
  ticketPriceInPaise: string;
  totalSeats: string;
}

/*
 * These are the backend's rules (backend/src/schemas/event.schemas.ts) with its own wording, so a
 * mistake caught here reads as it would if the server had caught it. The server stays the
 * authority: this only saves a round trip.
 */
const MIN_CODE = 3;
const MAX_CODE = 32;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/;
const MAX_NAME = 150;
const MAX_VENUE = 200;
const MAX_PRICE_IN_PAISE = 10_000_000;
const MAX_TOTAL_SEATS = 1_000_000;
const MAX_SEATS_PER_ADDITION = 100_000;

const MESSAGE = {
  codeRequired: 'Code is required',
  codeShort: `Code must be at least ${MIN_CODE} characters`,
  codeLong: `Code must be at most ${MAX_CODE} characters`,
  codeChars: 'Code may only contain letters, digits, - and _',
  nameRequired: 'Name is required',
  nameLong: `Name must be at most ${MAX_NAME} characters`,
  venueRequired: 'Venue is required',
  venueLong: `Venue must be at most ${MAX_VENUE} characters`,
  categoryRequired: 'Choose a category',
  startRequired: 'Start time is required',
  startInPast: 'Start time must be in the future',
  priceRequired: 'Price is required',
  priceNotNumber: 'Price must be a number of rupees, like 499 or 499.50',
  priceNegative: 'Price cannot be negative',
  priceDecimals: 'Price can have at most 2 decimal places',
  priceTooHigh: `Price must be at most ${formatMoney(MAX_PRICE_IN_PAISE)}`,
  seatsWhole: 'Total seats must be a whole number',
  seatsAtLeastOne: 'An event needs at least 1 seat',
  seatsMost: `Total seats must be at most ${MAX_TOTAL_SEATS}`,
  addWhole: 'Seats must be a whole number',
  addAtLeastOne: 'Add at least 1 seat',
  addMost: `Add at most ${MAX_SEATS_PER_ADDITION} seats at a time`,
} as const;

export function emptyEventForm(): EventFormValues {
  return {
    code: '',
    name: '',
    venue: '',
    category: '',
    startsAt: '',
    ticketPriceInPaise: '',
    totalSeats: '',
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** An instant as a datetime-local input holds it: the viewer's own date and time, to the minute. */
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const LOCAL_INPUT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;

/** The instant a datetime-local value means in the viewer's own time zone, or NaN. */
function localInputMs(text: string): number {
  return LOCAL_INPUT.test(text) ? new Date(text).getTime() : Number.NaN;
}

function rupeesText(paise: number): string {
  const whole = Math.floor(paise / 100);
  const cents = paise % 100;
  return cents === 0 ? String(whole) : `${whole}.${pad(cents)}`;
}

/** The paise a price in rupees means, or a message about what is wrong with it. */
function parsePrice(text: string): { paise: number } | { error: string } {
  const typed = text.trim();
  if (typed === '') return { error: MESSAGE.priceRequired };
  if (/^-\d+(\.\d+)?$/.test(typed)) return { error: MESSAGE.priceNegative };
  if (/^\d+\.\d{3,}$/.test(typed)) return { error: MESSAGE.priceDecimals };
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(typed);
  if (!match) return { error: MESSAGE.priceNotNumber };
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || '0');
  if (paise > MAX_PRICE_IN_PAISE) return { error: MESSAGE.priceTooHigh };
  return { paise };
}

/** The form filled in from an event, for editing: the start in local time, the price in rupees. */
export function formFromEvent(event: ApiEvent): EventFormValues {
  return {
    code: event.code,
    name: event.name,
    venue: event.venue,
    category: event.category,
    startsAt: toLocalInput(event.startsAt),
    ticketPriceInPaise: rupeesText(event.ticketPriceInPaise),
    totalSeats: String(event.totalSeats),
  };
}

const length = (text: string) => Array.from(text).length;

/** True when the start in the form is the one the event already has, as far as the form can show. */
function startUntouched(values: EventFormValues, original?: ApiEvent): boolean {
  return original !== undefined && values.startsAt === toLocalInput(original.startsAt);
}

/**
 * What is wrong with the form, in the backend's own words where it has them, or nothing for a field
 * that is fine. "edit" has no seat count: seats change only through "add seats". An edit's start is
 * checked only if it was changed: an untouched start is the event's own, and the server decides
 * about it.
 */
export function validateEventForm(
  values: EventFormValues,
  mode: 'create' | 'edit',
  nowMs: number,
  original?: ApiEvent,
): FieldErrors<EventField> {
  const errors: FieldErrors<EventField> = {};

  const code = values.code.trim().toUpperCase();
  if (code === '') errors.code = MESSAGE.codeRequired;
  else if (length(code) < MIN_CODE) errors.code = MESSAGE.codeShort;
  else if (length(code) > MAX_CODE) errors.code = MESSAGE.codeLong;
  else if (!CODE_PATTERN.test(code)) errors.code = MESSAGE.codeChars;

  const name = values.name.trim();
  if (name === '') errors.name = MESSAGE.nameRequired;
  else if (length(name) > MAX_NAME) errors.name = MESSAGE.nameLong;

  const venue = values.venue.trim();
  if (venue === '') errors.venue = MESSAGE.venueRequired;
  else if (length(venue) > MAX_VENUE) errors.venue = MESSAGE.venueLong;

  if (values.category === '') errors.category = MESSAGE.categoryRequired;

  if (!(mode === 'edit' && startUntouched(values, original))) {
    const start = localInputMs(values.startsAt);
    if (Number.isNaN(start)) errors.startsAt = MESSAGE.startRequired;
    else if (start <= nowMs) errors.startsAt = MESSAGE.startInPast;
  }

  const price = parsePrice(values.ticketPriceInPaise);
  if ('error' in price) errors.ticketPriceInPaise = price.error;

  if (mode === 'create') {
    const seats = values.totalSeats.trim();
    if (!/^-?\d+$/.test(seats)) errors.totalSeats = MESSAGE.seatsWhole;
    else if (Number(seats) < 1) errors.totalSeats = MESSAGE.seatsAtLeastOne;
    else if (Number(seats) > MAX_TOTAL_SEATS) errors.totalSeats = MESSAGE.seatsMost;
  }

  return errors;
}

/**
 * The request body for a form that has passed validateEventForm. An edit given the event it came
 * from sends an untouched start exactly as the event has it, seconds and all: the form only shows
 * minutes, and sending its text back would quietly move the start.
 */
export function eventInputFrom(values: EventFormValues, mode: 'create'): NewEventInput;
export function eventInputFrom(
  values: EventFormValues,
  mode: 'edit',
  original?: ApiEvent,
): EventInput;
export function eventInputFrom(
  values: EventFormValues,
  mode: 'create' | 'edit',
  original?: ApiEvent,
): EventInput | NewEventInput {
  const price = parsePrice(values.ticketPriceInPaise);
  const input: EventInput = {
    code: values.code.trim(),
    name: values.name.trim(),
    venue: values.venue.trim(),
    category: values.category === '' ? 'OTHER' : values.category,
    startsAt:
      mode === 'edit' && original && startUntouched(values, original)
        ? original.startsAt
        : new Date(localInputMs(values.startsAt)).toISOString(),
    ticketPriceInPaise: 'paise' in price ? price.paise : 0,
  };
  return mode === 'create' ? { ...input, totalSeats: Number(values.totalSeats.trim()) } : input;
}

/**
 * True when the form says exactly what the event already says: there is nothing to save. Spaces
 * around text and the letter case of the code do not count, as the server ignores them too.
 */
export function isUnchanged(values: EventFormValues, event: ApiEvent): boolean {
  const price = parsePrice(values.ticketPriceInPaise);
  return (
    values.code.trim().toUpperCase() === event.code.toUpperCase() &&
    values.name.trim() === event.name.trim() &&
    values.venue.trim() === event.venue.trim() &&
    values.category === event.category &&
    startUntouched(values, event) &&
    'paise' in price &&
    price.paise === event.ticketPriceInPaise
  );
}

/** What is wrong with the number of seats to add, or null. */
export function validateSeatsToAdd(text: string): string | null {
  const seats = text.trim();
  if (!/^-?\d+$/.test(seats)) return MESSAGE.addWhole;
  if (Number(seats) < 1) return MESSAGE.addAtLeastOne;
  if (Number(seats) > MAX_SEATS_PER_ADDITION) return MESSAGE.addMost;
  return null;
}
