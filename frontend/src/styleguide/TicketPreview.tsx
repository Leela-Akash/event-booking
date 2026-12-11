import type { CSSProperties } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { BlockPrint } from '../components/brand/BlockPrint';
import { Price } from '../components/brand/Price';
import { Stamp } from '../components/brand/Stamp';
import { Tag } from '../components/ui/Tag';
import { CATEGORY_STYLE } from '../lib/categories';

const REFERENCE = 'EB-7K3QX9M2D4VHT8WA';

/**
 * A fixed example of the digital ticket for the style guide. The QR holds the booking
 * reference and nothing else. The real TicketCard is built test-first in Group D.
 */
export function TicketPreview({ status }: { status: 'CONFIRMED' | 'CANCELLED' }) {
  const category = CATEGORY_STYLE.CONCERT;
  const cancelled = status === 'CANCELLED';

  return (
    <article
      className="ticket"
      data-status={status}
      data-entrance={!cancelled}
      style={{ '--cat': category.color } as CSSProperties}
      aria-label={`Ticket ${REFERENCE}, ${cancelled ? 'cancelled' : 'confirmed'}`}
    >
      <div className="ticket__paper">
        <div className="ticket__main">
          <div className="ticket__band">
            <BlockPrint kind={category.pattern} className="absolute inset-0 h-full w-full" />
            <Tag pip={category.color} className="ticket__band-label">
              {category.label}
            </Tag>
            <Tag tone="ink" className="ticket__admit">
              2 tickets
            </Tag>
          </div>

          <div className="ticket__body">
            <h3 className="ticket__title">Winter Indie Night (Demo)</h3>
            <dl className="ticket__fields">
              <div className="ticket__field">
                <dt className="label">Date</dt>
                <dd>Sat, 19 Dec 2026</dd>
              </div>
              <div className="ticket__field">
                <dt className="label">Time</dt>
                <dd>7:30 PM</dd>
              </div>
              <div className="ticket__field">
                <dt className="label">Paid</dt>
                <dd>
                  <Price amount="2,998" className="text-[1.5rem]" />
                </dd>
              </div>
              <div className="ticket__field" data-wide="true">
                <dt className="label">Venue</dt>
                <dd>Jio World Garden, Mumbai</dd>
              </div>
              <div className="ticket__field" data-wide="true">
                <dt className="label">Booking reference</dt>
                <dd className="ticket__ref">{REFERENCE}</dd>
              </div>
            </dl>
          </div>
        </div>

        <span className="ticket__tear" aria-hidden="true" />

        <div className="ticket__stub">
          <div className="ticket__qr">
            {/* White, not a palette colour, on purpose: a QR reader needs the most contrast it can get. */}
            <QRCodeSVG value={REFERENCE} size={112} level="M" fgColor="#1b1511" bgColor="#ffffff" />
          </div>
          <p className="ticket__serial">{cancelled ? 'Void' : 'Booking ref'}</p>
        </div>
      </div>

      {cancelled ? <Stamp className="ticket__cancel-stamp">Cancelled</Stamp> : null}
    </article>
  );
}
