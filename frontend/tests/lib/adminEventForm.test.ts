import {
  emptyEventForm,
  eventInputFrom,
  formFromEvent,
  isUnchanged,
  validateEventForm,
  validateSeatsToAdd,
  type EventFormValues,
} from '../../src/lib/adminEventForm';
import { FORM_MESSAGES } from '../msw/adminCopy';
import { afterNow, DAY_MS, makeEvent, NOW } from '../msw/factories';

const NOW_MS = NOW.getTime();
// 15 December 2026 is 15:30 in India, where the suite runs. 20 December 19:30 is ahead.
const GOOD: EventFormValues = {
  code: 'JAZZ-01',
  name: 'Jazz Night',
  venue: 'Blue Frog, Mumbai',
  category: 'CONCERT',
  startsAt: '2026-12-20T19:30',
  ticketPriceInPaise: '499.50',
  totalSeats: '40',
};

const errorsFor = (changes: Partial<EventFormValues>, mode: 'create' | 'edit' = 'create') =>
  validateEventForm({ ...GOOD, ...changes }, mode, NOW_MS);

describe('emptyEventForm', () => {
  it('has every field empty, and no category chosen', () => {
    expect(emptyEventForm()).toEqual({
      code: '',
      name: '',
      venue: '',
      category: '',
      startsAt: '',
      ticketPriceInPaise: '',
      totalSeats: '',
    });
  });
});

describe('formFromEvent', () => {
  it('copies the text fields and the category', () => {
    const form = formFromEvent(
      makeEvent({ code: 'JAZZ-01', name: 'Jazz Night', category: 'THEATRE' }),
    );

    expect(form).toMatchObject({ code: 'JAZZ-01', name: 'Jazz Night', category: 'THEATRE' });
  });

  it("puts the start in the viewer's own time zone, as a datetime-local input holds it", () => {
    // 10:00 UTC on 20 December is 15:30 in India.
    expect(formFromEvent(makeEvent({ startsAt: afterNow(5 * DAY_MS) })).startsAt).toBe(
      '2026-12-20T15:30',
    );
  });

  it.each([
    [149_900, '1499'],
    [79_950, '799.50'],
    [100_050, '1000.50'],
    [5, '0.05'],
    [0, '0'],
    [10_000_000, '100000'],
  ])('writes %s paise as "%s" rupees', (paise, rupees) => {
    expect(formFromEvent(makeEvent({ ticketPriceInPaise: paise })).ticketPriceInPaise).toBe(rupees);
  });
});

describe('validateEventForm', () => {
  it('finds nothing wrong with a good form, to create or to edit', () => {
    expect(errorsFor({})).toEqual({});
    expect(errorsFor({}, 'edit')).toEqual({});
  });

  it("asks for everything on an empty form to create, in the backend's words where it has them", () => {
    expect(validateEventForm(emptyEventForm(), 'create', NOW_MS)).toEqual({
      code: FORM_MESSAGES.codeRequired.message,
      name: FORM_MESSAGES.nameRequired.message,
      venue: FORM_MESSAGES.venueRequired.message,
      category: 'Choose a category',
      startsAt: 'Start time is required',
      ticketPriceInPaise: 'Price is required',
      totalSeats: FORM_MESSAGES.seatsWhole.message,
    });
  });

  it('does not ask an edit for a seat count: seats change only by adding', () => {
    const errors = validateEventForm({ ...emptyEventForm(), totalSeats: '' }, 'edit', NOW_MS);

    expect(errors).not.toHaveProperty('totalSeats');
    expect(errors).toHaveProperty('code');
  });

  describe('code', () => {
    it('is trimmed before it is checked, and any letter case will do', () => {
      expect(errorsFor({ code: '  demo_01  ' })).toEqual({});
    });

    it.each([
      ['   ', FORM_MESSAGES.codeRequired.message],
      ['ab', FORM_MESSAGES.codeShort.message],
      ['A'.repeat(33), FORM_MESSAGES.codeLong.message],
      ['-ab', FORM_MESSAGES.codeChars.message],
      ['jazz night', FORM_MESSAGES.codeChars.message],
      ['jazz.01', FORM_MESSAGES.codeChars.message],
    ])('"%s" is refused: %s', (code, message) => {
      expect(errorsFor({ code })).toEqual({ code: message });
    });

    it('allows exactly 3 and exactly 32 characters', () => {
      expect(errorsFor({ code: 'ABC' })).toEqual({});
      expect(errorsFor({ code: 'A'.repeat(32) })).toEqual({});
    });
  });

  describe('name and venue', () => {
    it('refuse a name or venue of only spaces', () => {
      expect(errorsFor({ name: '   ', venue: ' ' })).toEqual({
        name: FORM_MESSAGES.nameRequired.message,
        venue: FORM_MESSAGES.venueRequired.message,
      });
    });

    it('allow 150 and 200 characters and refuse one more', () => {
      expect(errorsFor({ name: 'n'.repeat(150), venue: 'v'.repeat(200) })).toEqual({});
      expect(errorsFor({ name: 'n'.repeat(151), venue: 'v'.repeat(201) })).toEqual({
        name: FORM_MESSAGES.nameLong.message,
        venue: FORM_MESSAGES.venueLong.message,
      });
    });
  });

  describe('start', () => {
    it('must be after now: the very minute is refused, the next minute is fine', () => {
      expect(errorsFor({ startsAt: '2026-12-15T15:30' })).toEqual({
        startsAt: FORM_MESSAGES.startsInPast.message,
      });
      expect(errorsFor({ startsAt: '2026-12-15T15:31' })).toEqual({});
    });

    it('refuses a date in the past, which is what editing an event that has started shows', () => {
      expect(errorsFor({ startsAt: '2026-12-10T19:30' }, 'edit')).toEqual({
        startsAt: FORM_MESSAGES.startsInPast.message,
      });
    });
  });

  describe('price, typed in rupees', () => {
    it.each(['0', '0.00', '499', '499.5', '499.50', ' 499 ', '100000', '100000.00'])(
      '"%s" is fine',
      (price) => {
        expect(errorsFor({ ticketPriceInPaise: price })).toEqual({});
      },
    );

    it.each(['abc', '1e3', '499.', '.5', '4 99', '₹499', '1,499'])(
      '"%s" is not a number of rupees',
      (price) => {
        expect(errorsFor({ ticketPriceInPaise: price })).toEqual({
          ticketPriceInPaise: 'Price must be a number of rupees, like 499 or 499.50',
        });
      },
    );

    it("refuses a negative price in the backend's words", () => {
      expect(errorsFor({ ticketPriceInPaise: '-5' })).toEqual({
        ticketPriceInPaise: FORM_MESSAGES.priceNegative.message,
      });
    });

    it('refuses a fraction of a paisa', () => {
      expect(errorsFor({ ticketPriceInPaise: '499.505' })).toEqual({
        ticketPriceInPaise: 'Price can have at most 2 decimal places',
      });
    });

    it("refuses more than the backend's limit of 10000000 paise, said in rupees", () => {
      expect(errorsFor({ ticketPriceInPaise: '100000.01' })).toEqual({
        ticketPriceInPaise: `Price must be at most ${FORM_MESSAGES.priceLimitPaise.message}`,
      });
    });
  });

  describe('total seats', () => {
    it.each([
      ['', FORM_MESSAGES.seatsWhole.message],
      ['abc', FORM_MESSAGES.seatsWhole.message],
      ['1.5', FORM_MESSAGES.seatsWhole.message],
      ['1e3', FORM_MESSAGES.seatsWhole.message],
      ['0', FORM_MESSAGES.seatsAtLeastOne.message],
      ['-3', FORM_MESSAGES.seatsAtLeastOne.message],
      ['1000001', FORM_MESSAGES.seatsMost.message],
    ])('"%s" is refused: %s', (seats, message) => {
      expect(errorsFor({ totalSeats: seats })).toEqual({ totalSeats: message });
    });

    it('allows 1, 1000000 and a number with spaces around it', () => {
      expect(errorsFor({ totalSeats: '1' })).toEqual({});
      expect(errorsFor({ totalSeats: '1000000' })).toEqual({});
      expect(errorsFor({ totalSeats: ' 40 ' })).toEqual({});
    });
  });

  it('reports every field that is wrong at once, not only the first', () => {
    const errors = errorsFor({ code: 'a', name: '', ticketPriceInPaise: 'x', totalSeats: '0' });

    expect(Object.keys(errors).sort()).toEqual([
      'code',
      'name',
      'ticketPriceInPaise',
      'totalSeats',
    ]);
  });
});

describe('eventInputFrom', () => {
  it('builds the create request: trimmed text, the start as an instant, the price in paise, the seats', () => {
    const body = eventInputFrom(
      {
        ...GOOD,
        code: ' jazz-01 ',
        name: ' Jazz Night ',
        venue: ' Blue Frog ',
        totalSeats: ' 40 ',
      },
      'create',
    );

    expect(body).toEqual({
      code: 'jazz-01',
      name: 'Jazz Night',
      venue: 'Blue Frog',
      category: 'CONCERT',
      startsAt: '2026-12-20T14:00:00.000Z',
      ticketPriceInPaise: 49_950,
      totalSeats: 40,
    });
  });

  it('builds the edit request with no seat count: the server refuses a body that has one', () => {
    const body = eventInputFrom(GOOD, 'edit');

    expect(body).not.toHaveProperty('totalSeats');
    expect(body).not.toHaveProperty('seatsAvailable');
    expect(body).toMatchObject({ code: 'JAZZ-01', ticketPriceInPaise: 49_950 });
  });

  it.each([
    ['19.99', 1999],
    ['1.10', 110],
    ['0.07', 7],
    ['0', 0],
    ['100000', 10_000_000],
    ['2.3', 230],
  ])('turns "%s" rupees into exactly %s paise, with no rounding drift', (rupees, paise) => {
    expect(eventInputFrom({ ...GOOD, ticketPriceInPaise: rupees }, 'edit').ticketPriceInPaise).toBe(
      paise,
    );
  });

  it('gives back the event it was filled in from', () => {
    const event = makeEvent({
      code: 'JAZZ-01',
      name: 'Jazz Night',
      venue: 'Blue Frog',
      category: 'FESTIVAL',
      startsAt: afterNow(5 * DAY_MS),
      ticketPriceInPaise: 79_950,
    });

    expect(eventInputFrom(formFromEvent(event), 'edit')).toEqual({
      code: event.code,
      name: event.name,
      venue: event.venue,
      category: event.category,
      startsAt: event.startsAt,
      ticketPriceInPaise: event.ticketPriceInPaise,
    });
  });
});

describe('editing with the event being edited', () => {
  const ahead = makeEvent({
    code: 'JAZZ-01',
    name: 'Jazz Night',
    venue: 'Blue Frog, Mumbai',
    category: 'CONCERT',
    startsAt: afterNow(5 * DAY_MS),
    ticketPriceInPaise: 49_950,
  });
  // Started two days ago, and not touched in the form.
  const started = { ...ahead, startsAt: afterNow(-2 * DAY_MS) };

  it('does not check a start that was not changed: it can be in the past', () => {
    // The same past start is an error when it is not known to be the event's own.
    expect(validateEventForm(formFromEvent(started), 'edit', NOW_MS)).toHaveProperty('startsAt');
    expect(validateEventForm(formFromEvent(started), 'edit', NOW_MS, started)).toEqual({});
  });

  it('still checks a start that was changed', () => {
    const changed = { ...formFromEvent(started), startsAt: '2026-12-10T19:30' };

    expect(validateEventForm(changed, 'edit', NOW_MS, started)).toEqual({
      startsAt: FORM_MESSAGES.startsInPast.message,
    });
  });

  it('checks every other field as before, whether or not the start was changed', () => {
    const wrong = { ...formFromEvent(started), name: '  ' };

    expect(validateEventForm(wrong, 'edit', NOW_MS, started)).toEqual({
      name: FORM_MESSAGES.nameRequired.message,
    });
  });

  it('without the event, an edit checks the start as it always did', () => {
    expect(validateEventForm(formFromEvent(started), 'edit', NOW_MS)).toEqual({
      startsAt: FORM_MESSAGES.startsInPast.message,
    });
  });

  it('sends the start exactly as the event has it when it was not changed, seconds and all', () => {
    const precise = { ...ahead, startsAt: '2026-12-20T10:00:30.123Z' };

    const body = eventInputFrom(formFromEvent(precise), 'edit', precise);

    expect(body.startsAt).toBe('2026-12-20T10:00:30.123Z');
  });

  it('sends the new start as an instant when it was changed', () => {
    const changed = { ...formFromEvent(ahead), startsAt: '2026-12-22T19:30' };

    expect(eventInputFrom(changed, 'edit', ahead).startsAt).toBe('2026-12-22T14:00:00.000Z');
  });

  it('still sends all six fields: the server wants every one of them on an update', () => {
    const body = eventInputFrom({ ...formFromEvent(ahead), name: 'Jazz Night II' }, 'edit', ahead);

    expect(body).toEqual({
      code: 'JAZZ-01',
      name: 'Jazz Night II',
      venue: 'Blue Frog, Mumbai',
      category: 'CONCERT',
      startsAt: ahead.startsAt,
      ticketPriceInPaise: 49_950,
    });
  });
});

describe('isUnchanged', () => {
  const event = makeEvent({
    code: 'JAZZ-01',
    name: 'Jazz Night',
    venue: 'Blue Frog, Mumbai',
    category: 'CONCERT',
    startsAt: afterNow(5 * DAY_MS),
    ticketPriceInPaise: 49_950,
  });

  it('is true for the form the event itself fills in', () => {
    expect(isUnchanged(formFromEvent(event), event)).toBe(true);
  });

  it.each([
    ['name', { name: 'Jazz Night II' }],
    ['venue', { venue: 'Elsewhere' }],
    ['category', { category: 'THEATRE' as const }],
    ['start', { startsAt: '2026-12-22T19:30' }],
    ['price', { ticketPriceInPaise: '500' }],
    ['code', { code: 'JAZZ-02' }],
  ])('is false when only the %s is different', (_field, change) => {
    // The same form without the change is "unchanged", so a function that says false to everything fails here.
    expect(isUnchanged(formFromEvent(event), event)).toBe(true);
    expect(isUnchanged({ ...formFromEvent(event), ...change }, event)).toBe(false);
  });

  it('ignores spaces around text, and the letter case of the code, as the server does', () => {
    const typed = { ...formFromEvent(event), name: ' Jazz Night ', code: ' jazz-01 ' };

    expect(isUnchanged(typed, event)).toBe(true);
  });

  it('counts the same price written another way as unchanged: 499.50 and 499.5', () => {
    expect(isUnchanged({ ...formFromEvent(event), ticketPriceInPaise: '499.5' }, event)).toBe(true);
  });
});

describe('validateSeatsToAdd', () => {
  it.each([
    ['', FORM_MESSAGES.addWhole.message],
    ['abc', FORM_MESSAGES.addWhole.message],
    ['1.5', FORM_MESSAGES.addWhole.message],
    ['0', FORM_MESSAGES.addAtLeastOne.message],
    ['-2', FORM_MESSAGES.addAtLeastOne.message],
    ['100001', FORM_MESSAGES.addMost.message],
  ])('"%s" is refused: %s', (text, message) => {
    expect(validateSeatsToAdd(text)).toBe(message);
  });

  it.each(['1', '50', ' 50 ', '100000'])('"%s" is fine', (text) => {
    expect(validateSeatsToAdd(text)).toBeNull();
  });
});
