import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CATEGORY_STYLE } from '../../lib/categories';
import { formatDate, formatTimeWithZone } from '../../lib/dates';
import { moneyParts } from '../../lib/money';
import type { Booking } from '../../services/types';
import { BlockPrint } from '../brand/BlockPrint';
import { Icon } from '../brand/Icon';
import { Price } from '../brand/Price';
import { Stamp } from '../brand/Stamp';
import { Tag } from '../ui/Tag';

interface TicketCardProps {
  booking: Booking;
}

/** How long each message about copying stays: "Copied" is quick news, the advice needs reading. */
const COPIED_MS = 3000;
const FAILED_MS = 8000;
const COPY_FAILED = 'Could not copy. Select the reference and copy it yourself.';

type CopyState = 'idle' | 'copied' | 'failed';

/** Copies text, and says how it went. Every way the browser can refuse becomes the same "failed". */
function useCopy(text: string) {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    let outcome: CopyState;
    try {
      // `navigator.clipboard` is missing on a page that is not served securely, and the call may
      // throw at once or reject: all three are caught here.
      await navigator.clipboard.writeText(text);
      outcome = 'copied';
    } catch {
      outcome = 'failed';
    }
    setState(outcome);
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => setState('idle'),
      outcome === 'copied' ? COPIED_MS : FAILED_MS,
    );
  }

  return { state, copy };
}

/**
 * The digital ticket for one booking: the event, when and where, how many, what was paid, the
 * booking reference with a button to copy it, and a QR code that holds the reference and nothing
 * else. A cancelled booking is shown as void.
 */
export function TicketCard({ booking }: TicketCardProps) {
  const { event, bookingReference: reference } = booking;
  const category = CATEGORY_STYLE[event.category];
  const cancelled = booking.status === 'CANCELLED';
  const total = moneyParts(booking.totalPriceInPaise);
  const { state, copy } = useCopy(reference);

  return (
    <article
      className="ticket"
      data-status={booking.status}
      data-entrance={!cancelled}
      style={{ '--cat': category.color } as CSSProperties}
      aria-label={`Ticket ${reference}, ${cancelled ? 'cancelled' : 'confirmed'}`}
    >
      <div className="ticket__paper">
        <div className="ticket__main">
          <div className="ticket__band">
            <BlockPrint kind={category.pattern} className="absolute inset-0 h-full w-full" />
            <Tag pip={category.color} className="ticket__band-label">
              {category.label}
            </Tag>
            <Tag tone="ink" className="ticket__admit">
              {booking.tickets === 1 ? '1 ticket' : `${booking.tickets} tickets`}
            </Tag>
          </div>

          <div className="ticket__body">
            <h3 className="ticket__title">{event.name}</h3>
            <dl className="ticket__fields">
              <div className="ticket__field">
                <dt className="label">Date</dt>
                <dd>{formatDate(event.startsAt)}</dd>
              </div>
              <div className="ticket__field">
                <dt className="label">Time</dt>
                <dd>{formatTimeWithZone(event.startsAt)}</dd>
              </div>
              <div className="ticket__field">
                <dt className="label">Paid</dt>
                <dd>
                  <Price
                    amount={total.amount}
                    paise={total.paise ?? undefined}
                    free={total.free}
                    className="text-[1.5rem]"
                  />
                </dd>
              </div>
              <div className="ticket__field" data-wide="true">
                <dt className="label">Venue</dt>
                <dd>{event.venue}</dd>
              </div>
              <div className="ticket__field" data-wide="true">
                <dt className="label">Booking reference</dt>
                <dd className="ticket__ref-row">
                  <span className="ticket__ref">{reference}</span>
                  <button
                    type="button"
                    className="ticket__copy"
                    aria-label="Copy booking reference"
                    onClick={() => void copy()}
                  >
                    <Icon name="copy" size={16} />
                    Copy
                  </button>
                  {/* In the page from the start and empty, so what it later says is announced. */}
                  <span className="ticket__copy-note" role="status" aria-live="polite">
                    {state === 'copied' ? 'Copied' : state === 'failed' ? COPY_FAILED : null}
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <span className="ticket__tear" aria-hidden="true" />

        <div className="ticket__stub">
          {/* The reference is printed as text beside it, so the picture adds nothing to a screen reader. */}
          <div className="ticket__qr" aria-hidden="true">
            <QRCodeSVG value={reference} size={112} level="M" fgColor="#1b1511" bgColor="#ffffff" />
          </div>
          <p className="ticket__serial">{cancelled ? 'Void' : 'Booking ref'}</p>
        </div>
      </div>

      {cancelled ? <Stamp className="ticket__cancel-stamp">Cancelled</Stamp> : null}
    </article>
  );
}
