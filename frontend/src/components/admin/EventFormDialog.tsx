import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  emptyEventForm,
  EVENT_FIELDS,
  eventInputFrom,
  formFromEvent,
  isUnchanged,
  validateEventForm,
  type EventField,
  type EventFormValues,
} from '../../lib/adminEventForm';
import { CATEGORY_STYLE } from '../../lib/categories';
import { formErrorsFrom } from '../../lib/formErrors';
import { useFocusRequest } from '../../lib/useFocusRequest';
import { useDialogKeys, useModalBackdrop } from '../../lib/useModal';
import type { FieldErrors } from '../../lib/validation';
import { createEvent, updateEvent } from '../../services/adminEventService';
import { ApiError } from '../../services/apiError';
import { EVENT_CATEGORIES, type ApiEvent } from '../../services/types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { SelectField } from '../ui/SelectField';
import { TextField } from '../ui/TextField';

interface EventFormDialogProps {
  /** The event to edit, filled in. Without one the form creates a new event. */
  event?: ApiEvent;
  /** Called when the dialog should go away: Cancel, Escape, or an edit with nothing changed. */
  onClose: () => void;
  /** Called once with the event as the server saved it. The page closes the dialog. */
  onSaved: (event: ApiEvent) => void;
  /** Called with the server's own words when the event being edited is gone or has started. The page looks again. */
  onRefused: (message: string) => void;
}

const CATEGORY_OPTIONS = [
  { value: '', label: 'Choose a category' },
  ...EVENT_CATEGORIES.map((category) => ({
    value: category,
    label: CATEGORY_STYLE[category].label,
  })),
];

const STARTED_MESSAGE = 'This event has already started, so it can no longer be edited';

/**
 * The dialog for creating or editing an event: the fields checked in the browser with the backend's
 * own wording, then sent, with what the server says put beside the field it is about. An edit's
 * start is checked and re-sent only if it was changed.
 */
export function EventFormDialog({ event, onClose, onSaved, onRefused }: EventFormDialogProps) {
  const mode = event ? 'edit' : 'create';
  const titleId = useId();
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const focusField = useFocusRequest(form);

  const [values, setValues] = useState<EventFormValues>(() =>
    event ? formFromEvent(event) : emptyEventForm(),
  );
  const [errors, setErrors] = useState<FieldErrors<EventField>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refocus, setRefocus] = useState(0);

  useModalBackdrop(layer);
  useDialogKeys(panel, busy, onClose);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  // After a failure the pressed button was disabled, so the cursor fell out of the dialog: it goes
  // back to the button (a field is handled by the focus request).
  useEffect(() => {
    if (refocus === 0) return;
    submitButton.current?.focus();
  }, [refocus]);

  const set = (field: keyof EventFormValues) => (value: string) =>
    setValues((previous) => ({ ...previous, [field]: value }));

  const firstWrong = (found: FieldErrors<EventField>) => EVENT_FIELDS.find((field) => found[field]);

  async function submit(submitted: FormEvent) {
    submitted.preventDefault();
    if (busy) return;
    setMessage(null);

    const found = validateEventForm(values, mode, Date.now(), event);
    setErrors(found);
    const wrong = firstWrong(found);
    if (wrong) {
      focusField(wrong);
      return;
    }
    // Nothing to save is not an error and needs no request.
    if (event && isUnchanged(values, event)) {
      onClose();
      return;
    }

    setBusy(true);
    try {
      const saved = event
        ? await updateEvent(event.id, eventInputFrom(values, 'edit', event))
        : await createEvent(eventInputFrom(values, 'create'));
      setBusy(false);
      onSaved(saved);
    } catch (failure) {
      setBusy(false);
      if (event && failure instanceof ApiError) {
        if (failure.status === 404) {
          onRefused(failure.message);
          return;
        }
        const startUntouched = values.startsAt === formFromEvent(event).startsAt;
        const complainsAboutStart = failure.details?.some((detail) => detail.field === 'startsAt');
        if (failure.status === 400 && startUntouched && complainsAboutStart) {
          onRefused(STARTED_MESSAGE);
          return;
        }
      }
      const shown = formErrorsFrom(failure, {
        fields: EVENT_FIELDS,
        codeToField: { EVENT_CODE_EXISTS: 'code' },
      });
      setErrors(shown.fields);
      setMessage(shown.form);
      const wrong = firstWrong(shown.fields);
      if (wrong) focusField(wrong);
      else setRefocus((count) => count + 1);
    }
  }

  return createPortal(
    <div className="dialog-layer" ref={layer}>
      <div
        className="dialog dialog--form"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={panel}
      >
        <h2 className="dialog__title" id={titleId} tabIndex={-1} ref={heading}>
          {mode === 'edit' ? 'Edit event' : 'New event'}
        </h2>

        <form
          ref={form}
          noValidate
          onSubmit={(submitted) => void submit(submitted)}
          className="dialog__form"
        >
          <TextField
            label="Code"
            name="code"
            value={values.code}
            onChange={set('code')}
            error={errors.code}
          />
          <TextField
            label="Name"
            name="name"
            value={values.name}
            onChange={set('name')}
            error={errors.name}
          />
          <TextField
            label="Venue"
            name="venue"
            value={values.venue}
            onChange={set('venue')}
            error={errors.venue}
          />
          <SelectField
            label="Category"
            name="category"
            value={values.category}
            onChange={set('category')}
            options={CATEGORY_OPTIONS}
            error={errors.category}
          />
          <TextField
            label="Starts at"
            name="startsAt"
            type="datetime-local"
            value={values.startsAt}
            onChange={set('startsAt')}
            error={errors.startsAt}
            hint="Your local time"
          />
          <TextField
            label="Price (₹)"
            name="ticketPriceInPaise"
            value={values.ticketPriceInPaise}
            onChange={set('ticketPriceInPaise')}
            error={errors.ticketPriceInPaise}
          />
          {mode === 'create' ? (
            <TextField
              label="Total seats"
              name="totalSeats"
              value={values.totalSeats}
              onChange={set('totalSeats')}
              error={errors.totalSeats}
            />
          ) : (
            <p className="text-ink-2">Seats are changed with Add seats.</p>
          )}

          {message ? <Alert>{message}</Alert> : null}

          <div className="dialog__actions">
            <Button ref={submitButton} type="submit" loading={busy}>
              {mode === 'edit' ? 'Save changes' : 'Create event'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
