import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { EventCard } from '../../src/components/events/EventCard';
import { afterNow, DAY_MS, makeEvent, NOW } from '../msw/factories';

const HOUR = 3_600_000;
const MINUTE = 60_000;

// 19 Dec 2026, 7:30 PM in India.
const SHOW_TIME = '2026-12-19T14:00:00.000Z';

const book = () => screen.getByRole('button', { name: /book|sold out|event started/i });

describe('EventCard: what it shows', () => {
  it('shows the name as a heading, with the venue and the start time with its zone', () => {
    render(<EventCard event={makeEvent({ startsAt: SHOW_TIME })} />);

    expect(
      // Level 2: the Events page has an h1 and the cards come straight under it, so an h3 skipped a level.
      screen.getByRole('heading', { level: 2, name: 'Winter Indie Night (Demo)' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Jio World Garden, Mumbai')).toBeInTheDocument();
    expect(screen.getByText('7:30 PM IST')).toBeInTheDocument();
  });

  it('shows the date as a tile: day, month and weekday', () => {
    render(<EventCard event={makeEvent({ startsAt: SHOW_TIME })} />);

    expect(screen.getByText('19')).toBeInTheDocument();
    expect(screen.getByText(/Dec/)).toHaveTextContent('Dec · Sat');
  });

  it('names the category in words', () => {
    render(<EventCard event={makeEvent({ category: 'THEATRE' })} />);

    expect(screen.getByText('Theatre')).toBeInTheDocument();
  });

  it('shows the price in rupees, as one readable amount for a screen reader', () => {
    render(<EventCard event={makeEvent({ ticketPriceInPaise: 149_900 })} />);

    expect(screen.getByText('₹1,499')).toBeInTheDocument();
    expect(screen.getByText(/per ticket/i)).toBeInTheDocument();
  });

  it('shows paise when the price has them, and "Free" for nothing to pay', () => {
    const { rerender } = render(<EventCard event={makeEvent({ ticketPriceInPaise: 79_950 })} />);
    expect(screen.getByText('₹799.50')).toBeInTheDocument();

    rerender(<EventCard event={makeEvent({ ticketPriceInPaise: 0 })} />);
    // The Price part prints the word once for a screen reader and once to be seen.
    expect(screen.getAllByText('Free').length).toBeGreaterThan(0);
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
  });

  it('says how many seats are left, of how many', () => {
    render(<EventCard event={makeEvent({ totalSeats: 500, seatsAvailable: 358 })} />);

    expect(screen.getAllByText('358 of 500 seats left').length).toBeGreaterThan(0);
    expect(screen.queryByText('Almost gone')).not.toBeInTheDocument();
  });

  it('says how long until the event starts, in the short style', () => {
    render(
      <EventCard event={makeEvent({ startsAt: afterNow(2 * DAY_MS + 4 * HOUR + 30 * MINUTE) })} />,
    );

    expect(screen.getByText('Starts in')).toBeInTheDocument();
    expect(screen.getByText('2d 4h')).toBeInTheDocument();
  });
});

describe('EventCard: booking', () => {
  it('has a Book button, named for its event so a page of them can be told apart', () => {
    render(<EventCard event={makeEvent({ name: 'Jazz Night' })} />);

    const button = screen.getByRole('button', { name: 'Book tickets for Jazz Night' });
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent('Book tickets');
  });

  it('hands the event to onBook when pressed', async () => {
    const onBook = vi.fn();
    const event = makeEvent();
    render(<EventCard event={event} onBook={onBook} />);

    await userEvent.setup().click(book());

    expect(onBook).toHaveBeenCalledTimes(1);
    expect(onBook).toHaveBeenCalledWith(event);
  });
});

describe('EventCard: low on seats', () => {
  it('says "Almost gone", with the seat count in words, and still lets you book', () => {
    render(<EventCard event={makeEvent({ totalSeats: 500, seatsAvailable: 12 })} />);

    expect(screen.getByText('Almost gone')).toBeInTheDocument();
    expect(screen.getAllByText('Only 12 of 500 seats left').length).toBeGreaterThan(0);
    expect(book()).toBeEnabled();
  });

  it('is low at 10 seats and at 10% of the capacity, and not above', () => {
    const { rerender } = render(
      <EventCard event={makeEvent({ totalSeats: 500, seatsAvailable: 50 })} />,
    );
    expect(screen.getByText('Almost gone')).toBeInTheDocument();

    rerender(<EventCard event={makeEvent({ totalSeats: 500, seatsAvailable: 51 })} />);
    expect(screen.queryByText('Almost gone')).not.toBeInTheDocument();
  });

  it('says "1 seat" for the last one', () => {
    render(<EventCard event={makeEvent({ totalSeats: 500, seatsAvailable: 1 })} />);

    expect(screen.getAllByText('Only 1 of 500 seats left').length).toBeGreaterThan(0);
  });
});

describe('EventCard: sold out', () => {
  const soldOut = () => makeEvent({ totalSeats: 500, seatsAvailable: 0 });

  it('stamps it SOLD OUT, says no seats are left, and shows no "Almost gone"', () => {
    render(<EventCard event={soldOut()} />);

    expect(screen.getAllByText('Sold out').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No seats left').length).toBeGreaterThan(0);
    expect(screen.queryByText('Almost gone')).not.toBeInTheDocument();
  });

  it('disables the Book button, and does not call onBook', async () => {
    const onBook = vi.fn();
    render(<EventCard event={soldOut()} onBook={onBook} />);

    expect(book()).toBeDisabled();
    await userEvent.setup().click(book());

    expect(onBook).not.toHaveBeenCalled();
  });

  it('still says when it starts', () => {
    render(<EventCard event={soldOut()} />);

    expect(screen.getByText('Starts in')).toBeInTheDocument();
  });
});

describe('EventCard: started', () => {
  const started = () => makeEvent({ startsAt: afterNow(-MINUTE), seatsAvailable: 120 });

  it('stamps it EVENT STARTED, says booking is closed, and shows no countdown', () => {
    render(<EventCard event={started()} />);

    expect(screen.getAllByText('Event started').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Booking closed').length).toBeGreaterThan(0);
    expect(screen.queryByText('Starts in')).not.toBeInTheDocument();
  });

  it('disables the Book button, and does not call onBook', async () => {
    const onBook = vi.fn();
    render(<EventCard event={started()} onBook={onBook} />);

    expect(book()).toBeDisabled();
    await userEvent.setup().click(book());

    expect(onBook).not.toHaveBeenCalled();
  });

  it('is "started" and not "sold out" when it is both', () => {
    render(<EventCard event={makeEvent({ startsAt: afterNow(-MINUTE), seatsAvailable: 0 })} />);

    expect(screen.getAllByText('Booking closed').length).toBeGreaterThan(0);
    expect(screen.queryByText('No seats left')).not.toBeInTheDocument();
  });
});

describe('EventCard: counting down live', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('updates the countdown as time passes', () => {
    render(<EventCard event={makeEvent({ startsAt: afterNow(61 * MINUTE) })} />);
    expect(screen.getByText('1h 1m')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(MINUTE);
    });

    expect(screen.getByText('1h')).toBeInTheDocument();
  });

  it('closes booking at the moment the event starts, without a reload', () => {
    render(<EventCard event={makeEvent({ startsAt: afterNow(10_000) })} />);
    expect(book()).toBeEnabled();
    expect(screen.getByText('Starting soon')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(9_000);
    });
    expect(book()).toBeEnabled();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(book()).toBeDisabled();
    expect(screen.getAllByText('Event started').length).toBeGreaterThan(0);
    expect(screen.queryByText('Starts in')).not.toBeInTheDocument();
  });

  it('leaves no timer behind when the card goes away', () => {
    const before = vi.getTimerCount();
    const { unmount } = render(<EventCard event={makeEvent()} />);
    expect(vi.getTimerCount()).toBe(before + 1);

    unmount();

    expect(vi.getTimerCount()).toBe(before);
  });
});

describe('EventCard: one card is one region', () => {
  it('keeps everything about one event inside one article', () => {
    render(<EventCard event={makeEvent({ name: 'Jazz Night' })} />);

    const article = screen.getByRole('article');
    expect(within(article).getByRole('heading', { name: 'Jazz Night' })).toBeInTheDocument();
    expect(within(article).getByRole('button')).toBeInTheDocument();
  });
});
