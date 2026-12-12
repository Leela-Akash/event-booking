import type { CSSProperties } from 'react';
import { CATEGORY_STYLE } from '../../lib/categories';
import { STARTING_SOON } from '../../lib/countdown';
import { dateTile, formatTimeWithZone } from '../../lib/dates';
import type { EventStatus } from '../../lib/eventStatus';
import { moneyParts } from '../../lib/money';
import { useCountdown } from '../../lib/useCountdown';
import { useEventStatus } from '../../lib/useEventStatus';
import type { ApiEvent } from '../../services/types';
import { BlockPrint } from '../brand/BlockPrint';
import { Icon } from '../brand/Icon';
import { Price } from '../brand/Price';
import { SeatTicks } from '../brand/SeatTicks';
import { Stamp } from '../brand/Stamp';
import { Button } from '../ui/Button';
import { Tag } from '../ui/Tag';

interface EventCardProps {
  event: ApiEvent;
  /** Called with the event when the visitor presses "Book tickets". Booking itself is Group D. */
  onBook?: (event: ApiEvent) => void;
}

const TICKS = 24;

function seatsLine(status: EventStatus, left: number, total: number): string {
  if (status === 'soldout') return 'No seats left';
  if (status === 'started') return 'Booking closed';
  return status === 'low'
    ? `Only ${left} of ${total} seats left`
    : `${left} of ${total} seats left`;
}

/** One event as a small poster: what, where, when, how much, how many seats, and a Book button. */
export function EventCard({ event, onBook }: EventCardProps) {
  const status = useEventStatus(event);
  const countdown = useCountdown(event.startsAt);
  const category = CATEGORY_STYLE[event.category];
  const tile = dateTile(event.startsAt);
  const price = moneyParts(event.ticketPriceInPaise);
  const closed = status === 'soldout' || status === 'started';
  const seats = seatsLine(status, event.seatsAvailable, event.totalSeats);
  const filled =
    event.seatsAvailable <= 0
      ? 0
      : Math.max(1, Math.round((TICKS * event.seatsAvailable) / event.totalSeats));
  const action =
    status === 'soldout' ? 'Sold out' : status === 'started' ? 'Event started' : 'Book tickets';

  return (
    <article
      className="poster"
      // "Low" is still bookable, so it wears the available face; the red ink is on the seat marks.
      data-state={status === 'low' ? 'available' : status}
      style={{ '--cat': category.color } as CSSProperties}
    >
      <div className="poster__top">
        <div className="poster__head">
          <BlockPrint kind={category.pattern} className="poster__print" />
          <Tag pip={category.color} className="poster__cat">
            {category.label}
          </Tag>
          {status === 'started' ? null : (
            <div className="poster__clock">
              {countdown.label === STARTING_SOON ? null : <small>Starts in</small>}
              <b>{countdown.label}</b>
            </div>
          )}
        </div>
        <div className="poster__date">
          <span className="poster__day">{tile.day}</span>
          <span className="label text-ink">
            {tile.month} · {tile.weekday}
          </span>
        </div>
      </div>

      {status === 'soldout' ? (
        <Stamp className="poster__stamp" tilt={-8}>
          Sold out
        </Stamp>
      ) : null}
      {status === 'started' ? (
        <Stamp className="poster__stamp" tone="ink" tilt={6}>
          Event started
        </Stamp>
      ) : null}

      <div className="poster__body">
        <h3 className="poster__name">{event.name}</h3>
        <p className="poster__meta">
          <Icon name="pin" size={16} />
          <span>{event.venue}</span>
        </p>
        <p className="poster__meta">
          <Icon name="clock" size={16} />
          <span className="font-mono text-[0.8125rem] tracking-wide">
            {formatTimeWithZone(event.startsAt)}
          </span>
        </p>

        <div className="poster__foot">
          <div className="poster__buy">
            <div className="grid gap-1.5">
              <span className="label">Per ticket</span>
              <Price
                amount={price.amount}
                paise={price.paise ?? undefined}
                free={price.free}
                className="text-[2.6rem]"
              />
            </div>
            <Button
              disabled={closed}
              aria-label={closed ? `${action}: ${event.name}` : `${action} for ${event.name}`}
              onClick={() => onBook?.(event)}
            >
              {action}
              {closed ? null : <Icon name="arrow" size={16} />}
            </Button>
          </div>
          <div className="grid gap-1.5">
            <SeatTicks filled={filled} of={TICKS} low={status === 'low'} label={seats} />
            <p className="label flex min-h-[1.6rem] items-center justify-between">
              <span>{seats}</span>
              {status === 'low' ? <Tag tone="sindoor">Almost gone</Tag> : null}
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
