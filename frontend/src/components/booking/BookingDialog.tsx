import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  bookingTotal,
  clampQuantity,
  maxTicketsFor,
  MAX_TICKETS_PER_BOOKING,
} from '../../lib/bookingQuantity';
import { STARTING_SOON } from '../../lib/countdown';
import { formatDate, formatTimeWithZone } from '../../lib/dates';
import { seatsLine, type EventStatus } from '../../lib/eventStatus';
import { formErrorsFrom } from '../../lib/formErrors';
import { formatMoney, moneyParts } from '../../lib/money';
import { useCountdown } from '../../lib/useCountdown';
import { useEventStatus } from '../../lib/useEventStatus';
import { ApiError } from '../../services/apiError';
import { bookEvent } from '../../services/bookingService';
import type { ApiEvent, Booking } from '../../services/types';
import { Icon } from '../brand/Icon';
import { Price } from '../brand/Price';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TicketCard } from './TicketCard';

interface BookingDialogProps {
  /** The event being booked. The page passes its newest copy, so the limits follow the seats left. */
  event: ApiEvent;
  /** Called when the dialog should go away: Cancel, Escape, or Done after a booking. */
  onClose: () => void;
  /** Called once with the confirmed booking, so the page can refresh its seat counts. */
  onBooked?: (booking: Booking) => void;
  /** Called when the server refused because the event changed (sold out, started, fewer seats, gone). */
  onRefused?: () => void;
}

/** Why booking is shut, when the server has told us something the page has not caught up with yet. */
type Shut = { reason: 'soldout' | 'started' | 'gone'; seats: number };

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Everything else on the page is put out of reach while the dialog is open, and given back after. */
function useModalBackdrop(layer: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const own = layer.current;
    const others = Array.from(document.body.children).filter(
      (element): element is HTMLElement => element instanceof HTMLElement && element !== own,
    );
    const before = others.map((element) => ({
      element,
      hidden: element.getAttribute('aria-hidden'),
      inert: element.hasAttribute('inert'),
    }));
    for (const element of others) {
      element.setAttribute('aria-hidden', 'true');
      element.setAttribute('inert', '');
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      for (const { element, hidden, inert } of before) {
        if (hidden === null) element.removeAttribute('aria-hidden');
        else element.setAttribute('aria-hidden', hidden);
        if (!inert) element.removeAttribute('inert');
      }
    };
  }, [layer]);
}

/** One reason in words for each way booking can be shut, and the label of the disabled button. */
const SHUT_COPY = {
  soldout: { line: 'No seats left', button: 'Sold out' },
  started: { line: 'Booking closed', button: 'Event started' },
  gone: { line: 'This event is no longer available', button: 'Unavailable' },
} as const;

/**
 * The dialog for booking tickets: choose how many, see the total, confirm, then see the ticket.
 * While it is open the page behind is out of reach, Tab stays inside, and Escape closes it, except
 * while a request is on its way, because closing then would lose the ticket.
 */
export function BookingDialog({ event, onClose, onBooked, onRefused }: BookingDialogProps) {
  const titleId = useId();
  const hintId = useId();
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const mounted = useRef(true);

  const [wanted, setWanted] = useState(1);
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [shut, setShut] = useState<Shut | null>(null);
  const [refocus, setRefocus] = useState(0);

  const status: EventStatus = useEventStatus(event);
  const countdown = useCountdown(event.startsAt, 'long');

  // What the server said wins over what this page last heard, until the page hears something new.
  const reason =
    status === 'started' || shut?.reason === 'started'
      ? 'started'
      : shut?.reason === 'gone'
        ? 'gone'
        : status === 'soldout' ||
            (shut?.reason === 'soldout' && shut.seats === event.seatsAvailable)
          ? 'soldout'
          : null;

  const quantity = clampQuantity(wanted, event.seatsAvailable);
  const most = maxTicketsFor(event.seatsAvailable);
  const atMost = reason === null && quantity === most;
  const hint = atMost
    ? event.seatsAvailable >= MAX_TICKETS_PER_BOOKING
      ? `You can book at most ${MAX_TICKETS_PER_BOOKING} tickets at once`
      : `Only ${event.seatsAvailable} ${event.seatsAvailable === 1 ? 'seat' : 'seats'} left`
    : null;
  const unit = moneyParts(event.ticketPriceInPaise);
  const total = bookingTotal(quantity, event.ticketPriceInPaise);

  useModalBackdrop(layer);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The cursor goes to the title when the dialog opens, and again when the ticket replaces the form.
  const done = booking !== null;
  useEffect(() => {
    heading.current?.focus();
  }, [done]);

  // After a failure the pressed button has been disabled, so the cursor has fallen out of the
  // dialog: put it back on the button if it can be used again, and on the title if not.
  useEffect(() => {
    if (refocus === 0) return;
    const button = confirmButton.current;
    (button && !button.disabled ? button : heading.current)?.focus();
  }, [refocus]);

  // Escape and Tab are read on the page, not on a control, so they work wherever the cursor is.
  useEffect(() => {
    function onKeyDown(keyboard: KeyboardEvent) {
      if (keyboard.key === 'Escape') {
        if (!busy) {
          keyboard.preventDefault();
          onClose();
        }
        return;
      }
      if (keyboard.key !== 'Tab' || !panel.current) return;
      const stops = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) {
        keyboard.preventDefault();
        return;
      }
      const here = stops.indexOf(document.activeElement as HTMLElement);
      if (keyboard.shiftKey && here <= 0) {
        keyboard.preventDefault();
        last.focus();
      } else if (!keyboard.shiftKey && (here === -1 || here === stops.length - 1)) {
        keyboard.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function submit() {
    if (busy || reason !== null) return;
    setMessage(null);
    setBusy(true);
    try {
      const made = await bookEvent(event.id, quantity);
      if (mounted.current) {
        setBooking(made);
        setBusy(false);
      }
      onBooked?.(made);
    } catch (error) {
      if (mounted.current) {
        const shown = formErrorsFrom(error, { fields: ['tickets'] });
        setMessage(shown.fields.tickets ?? shown.form);
        if (error instanceof ApiError && error.code === 'EVENT_SOLD_OUT') {
          setShut({ reason: 'soldout', seats: event.seatsAvailable });
        } else if (error instanceof ApiError && error.code === 'EVENT_STARTED') {
          setShut({ reason: 'started', seats: event.seatsAvailable });
        } else if (error instanceof ApiError && error.code === 'EVENT_NOT_FOUND') {
          setShut({ reason: 'gone', seats: event.seatsAvailable });
        }
        setBusy(false);
        setRefocus((count) => count + 1);
      }
      // The event changed under us (sold out, started, fewer seats, gone): the page looks again.
      if (error instanceof ApiError && (error.status === 409 || error.status === 404))
        onRefused?.();
    }
  }

  const step = (by: 1 | -1) => {
    if (busy) return;
    setWanted(clampQuantity(quantity + by, event.seatsAvailable));
  };

  return createPortal(
    <div className="dialog-layer" ref={layer}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-state={done ? 'done' : 'form'}
        ref={panel}
      >
        <h2 className="dialog__title" id={titleId} tabIndex={-1} ref={heading}>
          {done ? 'Booking confirmed' : `Book tickets for ${event.name}`}
        </h2>

        {done ? (
          <>
            <TicketCard booking={booking} />
            <div className="dialog__actions">
              <Button onClick={onClose}>Done</Button>
            </div>
          </>
        ) : (
          <>
            <div className="dialog__facts">
              <p className="poster__meta">
                <Icon name="pin" size={16} />
                <span>{event.venue}</span>
              </p>
              <p className="poster__meta">
                <Icon name="calendar" size={16} />
                <span>{formatDate(event.startsAt)}</span>
              </p>
              <p className="poster__meta">
                <Icon name="clock" size={16} />
                <span className="font-mono text-[0.8125rem] tracking-wide">
                  {formatTimeWithZone(event.startsAt)}
                </span>
              </p>
              {reason === 'started' || reason === 'gone' ? null : (
                <p className="dialog__countdown">
                  {countdown.label === STARTING_SOON ? null : <small>Starts in</small>}
                  <b>{countdown.label}</b>
                </p>
              )}
            </div>

            <div className="dialog__price">
              <div className="grid gap-1.5">
                <span className="label">Per ticket</span>
                <Price
                  amount={unit.amount}
                  paise={unit.paise ?? undefined}
                  free={unit.free}
                  className="text-[2rem]"
                />
              </div>
              <p className="label">
                {reason === null
                  ? seatsLine(status, event.seatsAvailable, event.totalSeats)
                  : SHUT_COPY[reason].line}
              </p>
            </div>

            {reason === null ? (
              <div className="dialog__choose">
                <div role="group" aria-label="Number of tickets" className="stepper">
                  <button
                    type="button"
                    className="stepper__button"
                    aria-label="Fewer tickets"
                    aria-disabled={busy || quantity <= 1 ? 'true' : undefined}
                    onClick={() => step(-1)}
                  >
                    <Icon name="minus" size={18} />
                  </button>
                  <span className="stepper__count" role="status" aria-label="Tickets">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    className="stepper__button"
                    aria-label="More tickets"
                    aria-disabled={busy || atMost ? 'true' : undefined}
                    aria-describedby={hint ? hintId : undefined}
                    onClick={() => step(1)}
                  >
                    <Icon name="plus" size={18} />
                  </button>
                </div>
                <div className="grid gap-1.5 text-right">
                  <span className="label">Total</span>
                  <span className="dialog__total" role="status" aria-label="Total">
                    {unit.free ? 'Free' : formatMoney(total)}
                  </span>
                </div>
              </div>
            ) : null}
            {hint ? (
              <p className="dialog__hint" id={hintId}>
                {hint}
              </p>
            ) : null}

            {message ? <Alert>{message}</Alert> : null}

            <div className="dialog__actions">
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button
                ref={confirmButton}
                onClick={() => void submit()}
                loading={busy}
                disabled={reason !== null}
              >
                {reason === null ? 'Confirm booking' : SHUT_COPY[reason].button}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
