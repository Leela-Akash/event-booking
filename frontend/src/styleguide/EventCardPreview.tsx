import type { CSSProperties } from 'react';
import { BlockPrint } from '../components/brand/BlockPrint';
import { Icon } from '../components/brand/Icon';
import { Price } from '../components/brand/Price';
import { SeatTicks } from '../components/brand/SeatTicks';
import { Stamp } from '../components/brand/Stamp';
import { Button } from '../components/ui/Button';
import { Tag } from '../components/ui/Tag';
import { CATEGORY_STYLE } from '../lib/categories';
import type { EventCategory } from '../services/types';

export type PreviewState = 'available' | 'low' | 'soldout' | 'started';

const COPY: Record<PreviewState, { filled: number; seats: string; action: string }> = {
  available: { filled: 17, seats: '358 of 500 seats left', action: 'Book tickets' },
  low: { filled: 2, seats: 'Only 12 of 500 seats left', action: 'Book tickets' },
  soldout: { filled: 0, seats: 'No seats left', action: 'Sold out' },
  started: { filled: 6, seats: 'Booking closed', action: 'Event started' },
};

/**
 * A fixed example of the event card, used only on the style guide so the look can be judged
 * before any behaviour exists. The real card is built test-first in Group C from the same
 * classes and brand parts.
 */
export function EventCardPreview({
  state,
  kind = 'CONCERT',
}: {
  state: PreviewState;
  kind?: EventCategory;
}) {
  const category = CATEGORY_STYLE[kind];
  const copy = COPY[state];
  const closed = state === 'soldout' || state === 'started';

  return (
    <article
      className="poster"
      data-state={state === 'low' ? 'available' : state}
      style={{ '--cat': category.color } as CSSProperties}
    >
      <div className="poster__top">
        <div className="poster__head">
          <BlockPrint kind={category.pattern} className="poster__print" />
          <Tag pip={category.color} className="poster__cat">
            {category.label}
          </Tag>
          {state === 'started' ? null : (
            <div className="poster__clock">
              <small>Starts in</small>
              <b>{state === 'available' ? '2d 4h' : '11h 20m'}</b>
            </div>
          )}
        </div>
        <div className="poster__date">
          <span className="poster__day">19</span>
          <span className="label text-ink">Dec · Sat</span>
        </div>
      </div>

      {state === 'soldout' ? (
        <Stamp className="poster__stamp" tilt={-8}>
          Sold out
        </Stamp>
      ) : null}
      {state === 'started' ? (
        <Stamp className="poster__stamp" tone="ink" tilt={6}>
          Event started
        </Stamp>
      ) : null}

      <div className="poster__body">
        <h3 className="poster__name">Winter Indie Night (Demo)</h3>
        <p className="poster__meta">
          <Icon name="pin" size={16} />
          <span>Jio World Garden, Mumbai</span>
        </p>
        <p className="poster__meta">
          <Icon name="clock" size={16} />
          <span className="font-mono text-[0.8125rem] tracking-wide">7:30 PM IST</span>
        </p>

        <div className="poster__foot">
          <div className="poster__buy">
            <div className="grid gap-1.5">
              <span className="label">Per ticket</span>
              <Price amount="1,499" className="text-[2.6rem]" />
            </div>
            <Button disabled={closed}>
              {copy.action}
              {closed ? null : <Icon name="arrow" size={16} />}
            </Button>
          </div>
          <div className="grid gap-1.5">
            <SeatTicks filled={copy.filled} low={state === 'low'} label={copy.seats} />
            <p className="label flex min-h-[1.6rem] items-center justify-between">
              <span>{copy.seats}</span>
              {state === 'low' ? <Tag tone="sindoor">Almost gone</Tag> : null}
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
