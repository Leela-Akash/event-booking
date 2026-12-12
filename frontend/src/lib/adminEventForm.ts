import type { ApiEvent, EventCategory } from '../services/types';
import type { EventInput, NewEventInput } from '../services/adminEventService';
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

/** The form filled in from an event, for editing: the start in local time, the price in rupees. */
export function formFromEvent(event: ApiEvent): EventFormValues {
  void event;
  return emptyEventForm();
}

/**
 * What is wrong with the form, in the backend's own words where it has them, or nothing for a field
 * that is fine. "edit" has no seat count: seats change only through "add seats".
 */
export function validateEventForm(
  values: EventFormValues,
  mode: 'create' | 'edit',
  nowMs: number,
  original?: ApiEvent,
): FieldErrors<EventField> {
  void values;
  void mode;
  void nowMs;
  void original;
  return {};
}

/** The request body for a form that has passed validateEventForm. */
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
  void values;
  void mode;
  void original;
  return {
    code: '',
    name: '',
    venue: '',
    category: 'OTHER',
    startsAt: '',
    ticketPriceInPaise: 0,
    ...(mode === 'create' ? { totalSeats: 0 } : {}),
  } as EventInput | NewEventInput;
}

/** True when the form says exactly what the event already says: there is nothing to save. */
export function isUnchanged(values: EventFormValues, event: ApiEvent): boolean {
  void values;
  void event;
  return false;
}

/** What is wrong with the number of seats to add, or null. */
export function validateSeatsToAdd(text: string): string | null {
  void text;
  return null;
}
