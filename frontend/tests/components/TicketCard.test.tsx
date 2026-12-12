import { render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { TicketCard } from '../../src/components/booking/TicketCard';
import { makeBooking } from '../msw/factories';

// The real QR is a picture of the reference; the test needs the text it was asked to draw.
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} />,
}));

const REFERENCE = 'EB-7K3QX9M2D4VHT8WA';
// 19 Dec 2026, 7:30 PM in India.
const SHOW_TIME = '2026-12-19T14:00:00.000Z';

const event = {
  id: '00000000-0000-4000-8000-0000000000aa',
  code: 'DEMO-MUM-01',
  name: 'Winter Indie Night (Demo)',
  venue: 'Jio World Garden, Mumbai',
  category: 'CONCERT' as const,
  startsAt: SHOW_TIME,
};

const ticket = () => screen.getByRole('article');

describe('TicketCard: what it shows', () => {
  it('is one article, labelled with the reference and the status', () => {
    render(<TicketCard booking={makeBooking({ event })} />);

    expect(ticket()).toHaveAccessibleName(`Ticket ${REFERENCE}, confirmed`);
    expect(ticket()).toHaveAttribute('data-status', 'CONFIRMED');
  });

  it('shows the event name as a heading, with its category in words', () => {
    render(<TicketCard booking={makeBooking({ event: { ...event, category: 'THEATRE' } })} />);

    expect(
      within(ticket()).getByRole('heading', { level: 3, name: 'Winter Indie Night (Demo)' }),
    ).toBeInTheDocument();
    expect(within(ticket()).getByText('Theatre')).toBeInTheDocument();
  });

  it('shows the date, the time with its zone, and the venue', () => {
    render(<TicketCard booking={makeBooking({ event })} />);

    expect(screen.getByText('Sat, 19 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('7:30 PM IST')).toBeInTheDocument();
    expect(screen.getByText('Jio World Garden, Mumbai')).toBeInTheDocument();
  });

  it('says how many tickets, in the singular for one', () => {
    const { rerender } = render(<TicketCard booking={makeBooking({ event, tickets: 2 })} />);
    expect(screen.getByText('2 tickets')).toBeInTheDocument();

    rerender(<TicketCard booking={makeBooking({ event, tickets: 1 })} />);
    expect(screen.getByText('1 ticket')).toBeInTheDocument();
    expect(screen.queryByText('1 tickets')).not.toBeInTheDocument();
  });

  it('shows what was paid: the booking total, in rupees, labelled "Paid"', () => {
    render(<TicketCard booking={makeBooking({ event, tickets: 2, unitPriceInPaise: 149_900 })} />);

    expect(screen.getByText('Paid')).toBeInTheDocument();
    expect(screen.getByText('₹2,998')).toBeInTheDocument();
  });

  it('shows the price the booking was made at, with its paise, not the event as it is now', () => {
    render(<TicketCard booking={makeBooking({ event, tickets: 3, unitPriceInPaise: 79_950 })} />);

    expect(screen.getByText('₹2,398.50')).toBeInTheDocument();
  });

  it('says "Free" for a booking that cost nothing', () => {
    render(<TicketCard booking={makeBooking({ event, tickets: 2, unitPriceInPaise: 0 })} />);

    expect(screen.getAllByText('Free').length).toBeGreaterThan(0);
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
  });

  it('prints the booking reference as readable text, labelled "Booking reference"', () => {
    render(<TicketCard booking={makeBooking({ event })} />);

    expect(screen.getByText('Booking reference')).toBeInTheDocument();
    expect(screen.getByText(REFERENCE)).toBeInTheDocument();
  });

  it('makes no promise about entry: it does not say scan, admit, entry or valid', () => {
    render(<TicketCard booking={makeBooking({ event })} />);

    expect(within(ticket()).queryByText(/scan|admit|entry|valid/i)).not.toBeInTheDocument();
  });
});

describe('TicketCard: the QR code', () => {
  it('draws one QR code whose content is the booking reference and nothing else', () => {
    render(<TicketCard booking={makeBooking({ event })} />);

    const codes = screen.getAllByTestId('qr');
    expect(codes).toHaveLength(1);
    // Exactly the reference: no address, no JSON, no event name.
    expect(codes[0]).toHaveAttribute('data-value', REFERENCE);
  });

  it('follows the booking it is given', () => {
    const { rerender } = render(<TicketCard booking={makeBooking({ event })} />);
    expect(screen.getByTestId('qr')).toHaveAttribute('data-value', REFERENCE);

    rerender(
      <TicketCard booking={makeBooking({ event, bookingReference: 'EB-0000000000000000' })} />,
    );

    expect(screen.getByTestId('qr')).toHaveAttribute('data-value', 'EB-0000000000000000');
  });

  it('labels it "Booking ref"', () => {
    render(<TicketCard booking={makeBooking({ event })} />);

    expect(screen.getByText('Booking ref')).toBeInTheDocument();
  });

  it('keeps the picture away from screen readers, because the reference is printed as text', () => {
    render(<TicketCard booking={makeBooking({ event })} />);

    expect(screen.getByTestId('qr').closest('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('TicketCard: a cancelled booking', () => {
  const cancelled = () =>
    makeBooking({ event, status: 'CANCELLED', cancelledAt: '2026-12-14T10:00:00.000Z' });

  it('says so in its name and in a stamp, and is marked cancelled for the styles', () => {
    render(<TicketCard booking={cancelled()} />);

    expect(ticket()).toHaveAccessibleName(`Ticket ${REFERENCE}, cancelled`);
    expect(ticket()).toHaveAttribute('data-status', 'CANCELLED');
    expect(within(ticket()).getByText('Cancelled')).toBeInTheDocument();
  });

  it('keeps the reference and the event readable', () => {
    render(<TicketCard booking={cancelled()} />);

    expect(screen.getByText(REFERENCE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Winter Indie Night (Demo)' })).toBeInTheDocument();
  });

  it('calls the QR "Void" instead of "Booking ref"', () => {
    render(<TicketCard booking={cancelled()} />);

    expect(screen.getByText('Void')).toBeInTheDocument();
    expect(screen.queryByText('Booking ref')).not.toBeInTheDocument();
  });

  it('does not print in with the entrance movement a new ticket has', () => {
    const { rerender } = render(<TicketCard booking={makeBooking({ event })} />);
    expect(ticket()).toHaveAttribute('data-entrance', 'true');

    rerender(<TicketCard booking={cancelled()} />);

    expect(ticket()).toHaveAttribute('data-entrance', 'false');
  });

  it('is the only kind of ticket that says "Cancelled"', () => {
    render(<TicketCard booking={makeBooking({ event })} />);

    expect(screen.queryByText('Cancelled')).not.toBeInTheDocument();
    expect(screen.queryByText('Void')).not.toBeInTheDocument();
  });
});
