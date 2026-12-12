import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { BookingDialog } from '../../src/components/booking/BookingDialog';
import { TicketCard } from '../../src/components/booking/TicketCard';
import { acceptBookings } from '../msw/bookingHandlers';
import { makeBooking, makeEvent, NOW } from '../msw/factories';
import { server } from '../msw/server';
import { seedSession } from '../utils/session';

// The real QR is a picture; these tests are about the button beside the reference.
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} />,
}));

const REFERENCE = 'EB-7K3QX9M2D4VHT8WA';
const SECOND = 1000;

const ticket = () => screen.getByRole('article');
const copyButton = () => within(ticket()).getByRole('button', { name: 'Copy booking reference' });
/** The one place the ticket says how copying went: always there, empty until there is news. */
const feedback = () => within(ticket()).getByRole('status');

/** A clipboard the test controls, installed after userEvent's own (which `setup()` puts on `navigator`). */
function useClipboard(writeText: (text: string) => Promise<void>) {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  return user;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('TicketCard: copying the booking reference', () => {
  it('has a button for it, inside the ticket, named in words', () => {
    render(<TicketCard booking={makeBooking()} />);

    expect(copyButton()).toBeEnabled();
  });

  it('copies the reference and nothing else', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = useClipboard(writeText);
    render(<TicketCard booking={makeBooking()} />);

    await user.click(copyButton());

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(REFERENCE);
  });

  it('copies the reference of a cancelled booking too, so it can still be quoted', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = useClipboard(writeText);
    render(<TicketCard booking={makeBooking({ status: 'CANCELLED' })} />);

    await user.click(copyButton());

    expect(writeText).toHaveBeenCalledWith(REFERENCE);
  });

  it('says nothing until it is used, then says "Copied" where a screen reader will announce it', async () => {
    const user = useClipboard(vi.fn().mockResolvedValue(undefined));
    render(<TicketCard booking={makeBooking()} />);
    expect(feedback()).toBeEmptyDOMElement();

    await user.click(copyButton());

    expect(feedback()).toHaveTextContent('Copied');
    // A polite live region that was in the page before it had anything to say, so it is announced.
    expect(feedback()).toHaveAttribute('aria-live', 'polite');
  });

  it('does not say "Copied" before the clipboard has agreed', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const user = useClipboard(() => pending);
    render(<TicketCard booking={makeBooking()} />);

    await user.click(copyButton());
    expect(feedback()).toBeEmptyDOMElement();

    await act(async () => {
      finish();
    });
    expect(feedback()).toHaveTextContent('Copied');
  });

  it('takes the word back after three seconds, so a later look at the ticket is not misleading', async () => {
    const user = useClipboard(vi.fn().mockResolvedValue(undefined));
    render(<TicketCard booking={makeBooking()} />);
    await user.click(copyButton());

    act(() => {
      vi.advanceTimersByTime(3 * SECOND - 1);
    });
    expect(feedback()).toHaveTextContent('Copied');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(feedback()).toBeEmptyDOMElement();
  });

  it('copying again starts the three seconds again', async () => {
    const user = useClipboard(vi.fn().mockResolvedValue(undefined));
    render(<TicketCard booking={makeBooking()} />);
    await user.click(copyButton());
    act(() => {
      vi.advanceTimersByTime(2 * SECOND);
    });

    await user.click(copyButton());
    act(() => {
      vi.advanceTimersByTime(2 * SECOND);
    });

    expect(feedback()).toHaveTextContent('Copied');
  });

  it('leaves no timer behind when the ticket goes away', async () => {
    const user = useClipboard(vi.fn().mockResolvedValue(undefined));
    const { unmount } = render(<TicketCard booking={makeBooking()} />);
    await user.click(copyButton());
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps one ticket\'s "Copied" off the others on the page', async () => {
    const user = useClipboard(vi.fn().mockResolvedValue(undefined));
    render(
      <>
        <TicketCard booking={makeBooking({ bookingReference: 'EB-AAAAAAAAAAAAAAAA' })} />
        <TicketCard booking={makeBooking({ bookingReference: 'EB-BBBBBBBBBBBBBBBB' })} />
      </>,
    );
    const [first, second] = screen.getAllByRole('article');

    await user.click(within(first!).getByRole('button', { name: 'Copy booking reference' }));

    expect(within(first!).getByRole('status')).toHaveTextContent('Copied');
    expect(within(second!).getByRole('status')).toBeEmptyDOMElement();
  });
});

describe('TicketCard: when copying does not work', () => {
  const FAILED = 'Could not copy. Select the reference and copy it yourself.';

  it('says so, and tells the person what to do, when the browser refuses', async () => {
    const user = useClipboard(vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError')));
    render(<TicketCard booking={makeBooking()} />);

    await user.click(copyButton());

    expect(feedback()).toHaveTextContent(FAILED);
    expect(feedback()).not.toHaveTextContent('Copied');
  });

  it('says so when there is no clipboard at all, as on a page that is not served securely', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<TicketCard booking={makeBooking()} />);

    await user.click(copyButton());

    expect(feedback()).toHaveTextContent(FAILED);
  });

  it('says so when the clipboard throws at once instead of rejecting', async () => {
    const user = useClipboard(() => {
      throw new Error('blocked');
    });
    render(<TicketCard booking={makeBooking()} />);

    await user.click(copyButton());

    expect(feedback()).toHaveTextContent(FAILED);
  });

  it('leaves the reference on the ticket as plain text to select, and the button usable to try again', async () => {
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error('blocked'))
      .mockResolvedValueOnce(undefined);
    const user = useClipboard(writeText);
    render(<TicketCard booking={makeBooking()} />);

    await user.click(copyButton());
    expect(within(ticket()).getByText(REFERENCE)).toBeInTheDocument();
    expect(copyButton()).toBeEnabled();

    await user.click(copyButton());
    expect(feedback()).toHaveTextContent('Copied');
    expect(feedback()).not.toHaveTextContent('Could not copy');
  });

  it('keeps the advice up long enough to read: still there after three seconds, gone by ten', async () => {
    const user = useClipboard(vi.fn().mockRejectedValue(new Error('blocked')));
    render(<TicketCard booking={makeBooking()} />);
    await user.click(copyButton());

    act(() => {
      vi.advanceTimersByTime(3 * SECOND);
    });
    expect(feedback()).toHaveTextContent(FAILED);

    act(() => {
      vi.advanceTimersByTime(7 * SECOND);
    });
    expect(feedback()).toBeEmptyDOMElement();
  });
});

describe('TicketCard: the copy button after a booking', () => {
  it('is on the ticket the dialog shows once the booking is made', async () => {
    seedSession({ token: 'book-token' });
    const event = makeEvent();
    server.use(acceptBookings(event));
    const user = useClipboard(vi.fn().mockResolvedValue(undefined));
    render(<BookingDialog event={event} onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));

    const made = await screen.findByRole('article');
    expect(within(made).getByRole('button', { name: 'Copy booking reference' })).toBeEnabled();
  });
});
