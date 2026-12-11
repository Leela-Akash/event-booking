import type { components } from './api-types';

/** The API's shapes, taken from the generated types so they can never drift from the backend. */
type Schemas = components['schemas'];

export type ApiEvent = Schemas['Event'];
export type EventSummary = Schemas['EventSummary'];
export type EventCategory = ApiEvent['category'];
export type Booking = Schemas['Booking'];
export type BookingStatus = Booking['status'];
export type User = Schemas['User'];
export type Role = User['role'];
export type LoginResult = Schemas['LoginResult'];
export type Pagination = Schemas['Pagination'];
export type ErrorBody = Schemas['ErrorResponse'];
export type ErrorDetail = NonNullable<ErrorBody['error']['details']>[number];

/** Every category the API accepts, in the order the filter and the forms list them. */
export const EVENT_CATEGORIES = [
  'CONCERT',
  'CONFERENCE',
  'SPORTS',
  'THEATRE',
  'FESTIVAL',
  'OTHER',
] as const satisfies readonly EventCategory[];
