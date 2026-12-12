import type { ReactNode } from 'react';
import { BlockPrint } from '../components/brand/BlockPrint';
import { Icon, type IconName } from '../components/brand/Icon';
import { Price } from '../components/brand/Price';
import { Stamp } from '../components/brand/Stamp';
import { Wordmark } from '../components/brand/Wordmark';
import { Button } from '../components/ui/Button';
import { Tag } from '../components/ui/Tag';
import { CATEGORY_STYLE } from '../lib/categories';
import { EVENT_CATEGORIES } from '../services/types';
import { EventCardPreview } from '../styleguide/EventCardPreview';
import { FormControlsSpecimen } from '../styleguide/FormControlsSpecimen';
import { TicketPreview } from '../styleguide/TicketPreview';

const SWATCHES: { name: string; token: string; hex: string; note: string }[] = [
  { name: 'Paper', token: 'paper', hex: '#F0E5CB', note: 'the page' },
  { name: 'Cream', token: 'cream', hex: '#FBF5E6', note: 'cards, fields' },
  { name: 'Buff', token: 'buff', hex: '#F5E3AE', note: 'ticket card-stock' },
  { name: 'Ink', token: 'ink', hex: '#1B1511', note: 'text, borders, shadows' },
  { name: 'Ink 2', token: 'ink-2', hex: '#4D4238', note: 'secondary text' },
  { name: 'Turmeric', token: 'turmeric', hex: '#E9A416', note: 'primary action' },
  { name: 'Sindoor', token: 'sindoor', hex: '#BD3520', note: 'danger, low stock, void' },
  { name: 'Neel', token: 'neel', hex: '#25396B', note: 'indigo dye' },
  { name: 'Peacock', token: 'peacock', hex: '#1D5C48', note: 'confirmed, free' },
  { name: 'Maroon', token: 'maroon', hex: '#6C1F2D', note: 'theatre' },
  { name: 'Kesari', token: 'kesari', hex: '#D4691A', note: 'festival' },
  { name: 'Stone', token: 'stone', hex: '#5B5249', note: 'other' },
  { name: 'Voided', token: 'voided', hex: '#E4DCC8', note: 'a cancelled ticket' },
];

const ICONS: IconName[] = [
  'pin',
  'clock',
  'calendar',
  'search',
  'arrow',
  'check',
  'close',
  'plus',
  'minus',
  'copy',
  'ticket',
  'chevron',
  'logout',
  'alert',
];

function Section({ no, title, children }: { no: string; title: string; children: ReactNode }) {
  const id = `sg-${no}`;
  return (
    <section aria-labelledby={id} className="mt-14">
      <header className="mb-5 flex items-baseline gap-3 border-b-[3px] border-double border-ink/55 pb-2">
        <span className="label">{no}</span>
        <h2 id={id} className="font-display text-[1.75rem] font-semibold">
          {title}
        </h2>
      </header>
      {children}
    </section>
  );
}

/** The specimen sheet for the look. Dev only: it is not part of the production build. */
export default function StyleguidePage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-24 pt-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <Wordmark />
        <p className="label">Style guide · development only</p>
      </div>

      <h1 className="mt-12 max-w-3xl font-display text-[clamp(2.6rem,7vw,5rem)] font-semibold leading-[0.95] tracking-[-0.032em]">
        Posters, fare tables
        <br />
        and the tear-off stub.
      </h1>
      <p className="mt-5 max-w-xl text-lg text-ink-2">
        One black ink on kraft paper, a few flat block-print dyes, hard shadows instead of soft
        ones. Every event is a small poster; every booking is a ticket you can hold.
      </p>

      <Section no="01" title="Colour">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          {SWATCHES.map((swatch) => (
            <li key={swatch.token} className="border-[1.5px] border-ink bg-cream">
              <div
                className="h-16 border-b-[1.5px] border-ink"
                style={{ background: `var(--color-${swatch.token})` }}
              />
              <div className="p-2">
                <p className="text-sm font-semibold">{swatch.name}</p>
                <p className="label">{swatch.hex}</p>
                <p className="mt-0.5 text-xs text-ink-2">{swatch.note}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section no="02" title="Type">
        <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
          <div className="grid gap-5">
            <div>
              <p className="label mb-1">Fraunces · display, optical size follows the text size</p>
              <p className="font-display text-[4rem] font-semibold leading-[0.9] tracking-[-0.045em]">
                Sufi Evenings
              </p>
              <p className="mt-2 font-display text-[2.25rem] font-semibold leading-none tracking-[-0.03em]">
                Bengaluru Developer Summit
              </p>
              <p className="mt-2 font-display text-[1.5rem] font-medium leading-tight tracking-[-0.02em]">
                Kolkata City Football Cup · Marathi Natak Repertory Evening
              </p>
            </div>
            <div>
              <p className="label mb-1">Instrument Sans · interface and reading text</p>
              <p className="max-w-xl text-base">
                Choose an evening, pick how many seats, and keep the stub. Booking closes the moment
                an event begins, and your seats go back on sale if you cancel before then.
              </p>
              <p className="mt-2 max-w-xl text-sm text-ink-2">
                Secondary text sits on a warm brown, never on pale grey.
              </p>
            </div>
            <div>
              <p className="label mb-1">IBM Plex Mono · references, dates, small labels</p>
              <p className="font-mono text-lg tracking-[0.1em]">EB-7K3QX9M2D4VHT8WA</p>
              <p className="label mt-1">Sat · 19 Dec · 7:30 PM · Doors 6:30 PM</p>
            </div>
          </div>
          <dl className="grid h-fit gap-2 border-[1.5px] border-ink bg-cream p-4 text-sm">
            {[
              ['Display', 'Fraunces 560–640 · 4rem / 2.25rem / 1.5rem · −0.03 to −0.045em'],
              ['Heading', 'Fraunces 560 · 1.6rem / 1.04 · balanced wrapping'],
              ['Body', 'Instrument Sans 400–600 · 1rem / 1.5'],
              ['Label', 'IBM Plex Mono 500 · 0.6875rem · caps · +0.12em'],
              ['Numerals', 'lining and tabular for prices and countdowns'],
              [
                'Countdown',
                'short on cards: 2d 4h · 11h 20m · 45m. Long in dialogs: 2 days 4 hours · 11 hours 20 minutes · 45 minutes. Two largest units only.',
              ],
            ].map(([term, text]) => (
              <div
                key={term}
                className="grid grid-cols-[5rem_1fr] gap-2 border-b border-rule pb-2 last:border-0 last:pb-0"
              >
                <dt className="label pt-0.5">{term}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      <Section no="03" title="The rupee as a typographic feature">
        <div className="flex flex-wrap items-end gap-x-12 gap-y-6">
          <Price amount="1,499" unit="per ticket" className="text-[4.5rem]" />
          <Price amount="25,000" className="text-[3rem]" />
          <Price amount="799" paise="50" className="text-[3rem]" />
          <Price amount="" free className="text-[3rem]" />
          <Price amount="199" className="text-[1.5rem]" />
        </div>
        <p className="mt-4 max-w-xl text-sm text-ink-2">
          The ₹ is set small, raised and in turmeric, like the currency mark on a printed fare
          table. It is drawn by the display font itself (Instrument Sans has no rupee glyph), and
          the numerals are tabular so a column of prices lines up.
        </p>
      </Section>

      <Section no="04" title="Buttons">
        <div className="grid gap-6">
          {(
            [
              ['Primary', 'primary'],
              ['Secondary', 'secondary'],
              ['Danger', 'danger'],
              ['Quiet', 'quiet'],
            ] as const
          ).map(([label, variant]) => (
            <div key={variant} className="flex flex-wrap items-center gap-4">
              <span className="label w-20">{label}</span>
              <Button variant={variant}>Book tickets</Button>
              <Button variant={variant} className="is-hover">
                Hover
              </Button>
              <Button variant={variant} className="is-active">
                Pressed
              </Button>
              <Button variant={variant} className="is-focus">
                Focus
              </Button>
              <Button variant={variant} loading>
                Booking
              </Button>
              <Button variant={variant} disabled>
                Disabled
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-4">
            <span className="label w-20">Small</span>
            <Button size="sm">Cancel booking</Button>
            <Button size="sm" variant="secondary">
              <Icon name="plus" size={14} /> Add seats
            </Button>
          </div>
        </div>
      </Section>

      <Section no="05" title="Tags, stamps and icons">
        <div className="flex flex-wrap items-center gap-3">
          {EVENT_CATEGORIES.map((category) => (
            <Tag key={category} pip={CATEGORY_STYLE[category].color}>
              {CATEGORY_STYLE[category].label}
            </Tag>
          ))}
          <Tag tone="peacock">
            <Icon name="check" size={12} /> Confirmed
          </Tag>
          <Tag tone="sindoor">Almost gone</Tag>
          <Tag tone="ink">2 tickets</Tag>
          <Tag tone="void">Cancelled</Tag>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-8">
          <Stamp tilt={-8}>Sold out</Stamp>
          <Stamp tone="ink" tilt={5}>
            Event started
          </Stamp>
          <Stamp tilt={-3}>Cancelled</Stamp>
        </div>
        <ul className="mt-8 flex flex-wrap gap-5">
          {ICONS.map((name) => (
            <li key={name} className="grid justify-items-center gap-1">
              <Icon name={name} size={26} />
              <span className="label text-[0.5625rem]">{name}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section no="06" title="Block prints, one for each kind of event">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {EVENT_CATEGORIES.map((category) => {
            const style = CATEGORY_STYLE[category];
            return (
              <li key={category} className="border-[1.5px] border-ink bg-cream">
                <div
                  className="relative h-28 border-b-[1.5px] border-ink [--print-1:rgb(251_245_230/0.26)] [--print-2:rgb(233_164_22/0.3)]"
                  style={{ background: style.color }}
                >
                  <BlockPrint kind={style.pattern} className="absolute inset-0 h-full w-full" />
                </div>
                <p className="p-2 text-sm font-semibold">
                  {style.label} <span className="label">· {style.pattern}</span>
                </p>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 max-w-xl text-sm text-ink-2">
          Each pattern is printed twice, the second pass in turmeric and a hair off register, the
          way a hand-block print never quite lines up. They are printed quietly, so the date tile,
          the countdown ribbon and the stamps are always the loudest things on a card.
        </p>
        <p className="label mb-4 mt-10">The SOLD OUT stamp on every print</p>
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {EVENT_CATEGORIES.map((category) => (
            <EventCardPreview key={category} state="soldout" kind={category} />
          ))}
        </div>
      </Section>

      <Section no="07" title="Event card">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          <EventCardPreview state="available" />
          <EventCardPreview state="low" />
          <EventCardPreview state="soldout" />
        </div>
        <p className="label mt-6">Available · almost gone · sold out. Hover a card to lift it.</p>
        <div className="mt-8 grid max-w-sm">
          <EventCardPreview state="started" />
        </div>
      </Section>

      <Section no="08" title="Digital ticket">
        <div className="grid gap-12">
          <div>
            <p className="label mb-4">Confirmed</p>
            <TicketPreview status="CONFIRMED" />
          </div>
          <div>
            <p className="label mb-4">Cancelled</p>
            <TicketPreview status="CANCELLED" />
          </div>
        </div>
      </Section>

      <Section no="09" title="Form controls">
        <FormControlsSpecimen />
        <dl className="mt-10 grid max-w-3xl gap-2 border-[1.5px] border-ink bg-cream p-4 text-sm">
          {[
            [
              'Field',
              'A bold label above, never a placeholder in its place. 44px tall, 16px text so a phone does not zoom.',
            ],
            [
              'Focus',
              'The ink outline every control shares, plus a flat turmeric shadow. Never a blur.',
            ],
            [
              'Error',
              'A sindoor box with a second inner line, a warning mark and the words. Colour is never the only signal.',
            ],
            [
              'Messages',
              'The server’s own wording, put next to the field it is about; the first one when there are several.',
            ],
            [
              'Alert',
              'For the whole form. An error is announced at once; a notice is announced politely.',
            ],
            ['Checklist', 'Each rule says "met" or "not met" in words as well as a tick.'],
            [
              'Slip',
              'A band of block print, the form, and a perforated tear-off strip with the way to the other form.',
            ],
          ].map(([term, text]) => (
            <div
              key={term}
              className="grid grid-cols-[5rem_1fr] gap-2 border-b border-rule pb-2 last:border-0 last:pb-0"
            >
              <dt className="label pt-0.5">{term}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
