import { useEffect, useId, useRef, useState } from 'react';
import { formatDate, formatTimeWithZone } from '../../lib/dates';
import { useEventStatus } from '../../lib/useEventStatus';
import { formatMoney } from '../../lib/money';
import { deleteEvent } from '../../services/adminEventService';
import { ApiError } from '../../services/apiError';
import type { ApiEvent } from '../../services/types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Tag } from '../ui/Tag';

interface AdminEventRowProps {
  event: ApiEvent;
  /** The page opens the edit dialog, and puts the cursor back on the button that asked. */
  onEdit: (event: ApiEvent) => void;
  onAddSeats: (event: ApiEvent) => void;
  /** Called once the server has deleted the event. */
  onDeleted: (event: ApiEvent) => void;
  /** Called with the server's own words when the event is already gone. The page looks again. */
  onRefused: (message: string) => void;
}

const FALLBACK_MESSAGE = 'Something went wrong deleting the event. Please try again.';

/**
 * One event in the admin table: what it is, when, its price and seats, and the buttons to edit it,
 * add seats and delete it (after asking). An event that has started is read-only: it can only be
 * deleted. Rendered inside a table body.
 */
export function AdminEventRow({
  event,
  onEdit,
  onAddSeats,
  onDeleted,
  onRefused,
}: AdminEventRowProps) {
  const status = useEventStatus(event);
  const started = status === 'started';
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const opener = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const returnFocus = useRef(false);
  const questionId = useId();

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (asking) {
      // The safe answer first: a stray Enter keeps the event.
      keep.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      opener.current?.focus();
    }
  }, [asking]);

  function closeQuestion(giveCursorBack: boolean) {
    returnFocus.current = giveCursorBack;
    setAsking(false);
  }

  async function confirm() {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    // Both answers are about to be disabled, which would drop the cursor to the page: keep it here.
    panel.current?.focus();
    try {
      await deleteEvent(event.id, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setBusy(false);
      closeQuestion(false);
      onDeleted(event);
    } catch (failure) {
      if (controller.signal.aborted) return;
      setBusy(false);
      if (failure instanceof ApiError && failure.status === 404) {
        closeQuestion(false);
        onRefused(failure.message);
        return;
      }
      setError(failure instanceof ApiError ? failure.message : FALLBACK_MESSAGE);
      closeQuestion(true);
    }
  }

  const seatsLeft = `${event.seatsAvailable} of ${event.totalSeats} seats left`;

  return (
    <>
      <tr className="admin-table__row">
        <th scope="row" className="admin-table__rowhead" data-label="Event">
          <p className="admin-table__name">{event.name}</p>
          <p className="admin-table__code">{event.code}</p>
          <p className="admin-table__venue">{event.venue}</p>
        </th>
        <td data-label="Starts">
          <p>{formatDate(event.startsAt)}</p>
          <p className="admin-table__time">{formatTimeWithZone(event.startsAt)}</p>
          {started ? <Tag tone="void">Started</Tag> : null}
        </td>
        <td data-label="Price">{formatMoney(event.ticketPriceInPaise)}</td>
        <td data-label="Seats">
          <p>{seatsLeft}</p>
          {event.seatsAvailable === 0 && !started ? <Tag tone="sindoor">Sold out</Tag> : null}
        </td>
        <td data-label="Actions">
          <div className="admin-table__actions">
            {started ? (
              <p className="admin-table__readonly">Started events can't be edited</p>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Edit ${event.name}`}
                  onClick={() => onEdit(event)}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Add seats to ${event.name}`}
                  onClick={() => onAddSeats(event)}
                >
                  Add seats
                </Button>
              </>
            )}
            {asking ? (
              <div
                ref={panel}
                role="group"
                aria-labelledby={questionId}
                tabIndex={-1}
                className="booking-confirm"
                onKeyDown={(keyboard) => {
                  if (keyboard.key === 'Escape' && !busy) {
                    keyboard.stopPropagation();
                    closeQuestion(true);
                  }
                }}
              >
                <p id={questionId} className="booking-confirm__question">
                  Delete {event.name}?
                </p>
                <p className="booking-confirm__note">This cannot be undone.</p>
                <div className="booking-confirm__buttons">
                  <Button size="sm" variant="danger" loading={busy} onClick={() => void confirm()}>
                    Yes, delete event
                  </Button>
                  <Button
                    ref={keep}
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => closeQuestion(true)}
                  >
                    Keep event
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                ref={opener}
                size="sm"
                variant="danger"
                aria-label={`Delete ${event.name}`}
                onClick={() => setAsking(true)}
              >
                Delete
              </Button>
            )}
          </div>
        </td>
      </tr>
      {error ? (
        <tr className="admin-table__message">
          <td colSpan={5}>
            <Alert>{error}</Alert>
          </td>
        </tr>
      ) : null}
    </>
  );
}
