import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { formErrorsFrom } from '../../lib/formErrors';
import { validateSeatsToAdd } from '../../lib/adminEventForm';
import { useFocusRequest } from '../../lib/useFocusRequest';
import { useDialogKeys, useModalBackdrop } from '../../lib/useModal';
import { addSeats } from '../../services/adminEventService';
import { ApiError } from '../../services/apiError';
import type { ApiEvent } from '../../services/types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

interface AddSeatsDialogProps {
  event: ApiEvent;
  onClose: () => void;
  /** Called once with the event as the server returned it, with its new seat counts. */
  onSaved: (event: ApiEvent) => void;
  /** Called with the server's own words when the event has started or is gone. The page looks again. */
  onRefused: (message: string) => void;
}

/** The dialog for adding seats to an event: one number, checked, then sent alone. */
export function AddSeatsDialog({ event, onClose, onSaved, onRefused }: AddSeatsDialogProps) {
  const titleId = useId();
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const focusField = useFocusRequest(form);

  const [seats, setSeats] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refocus, setRefocus] = useState(0);

  useModalBackdrop(layer);
  useDialogKeys(panel, busy, onClose);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    if (refocus === 0) return;
    submitButton.current?.focus();
  }, [refocus]);

  async function submit(submitted: FormEvent) {
    submitted.preventDefault();
    if (busy) return;
    setMessage(null);

    const wrong = validateSeatsToAdd(seats);
    setError(wrong ?? undefined);
    if (wrong) {
      focusField('seats');
      return;
    }

    setBusy(true);
    try {
      const grown = await addSeats(event.id, Number(seats.trim()));
      setBusy(false);
      onSaved(grown);
    } catch (failure) {
      setBusy(false);
      if (
        failure instanceof ApiError &&
        (failure.status === 404 || failure.code === 'EVENT_STARTED')
      ) {
        onRefused(failure.message);
        return;
      }
      const shown = formErrorsFrom(failure, {
        fields: ['seats'],
        codeToField: { SEAT_LIMIT_EXCEEDED: 'seats' },
      });
      setError(shown.fields.seats);
      setMessage(shown.form);
      if (shown.fields.seats) focusField('seats');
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
          Add seats
        </h2>
        <div>
          <p className="font-display text-2xl font-semibold">{event.name}</p>
          <p className="mt-1 text-ink-2">
            {event.seatsAvailable} of {event.totalSeats} seats left
          </p>
        </div>

        <form
          ref={form}
          noValidate
          onSubmit={(submitted) => void submit(submitted)}
          className="dialog__form"
        >
          <TextField
            label="Seats to add"
            name="seats"
            value={seats}
            onChange={setSeats}
            error={error}
          />

          {message ? <Alert>{message}</Alert> : null}

          <div className="dialog__actions">
            <Button ref={submitButton} type="submit" loading={busy}>
              Add seats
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
