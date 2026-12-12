import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import App from '../src/App';
import { seedSession } from './utils/session';

// The real QR is a picture; the ticket only needs to be found.
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} />,
}));

describe('App: the My bookings route', () => {
  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('shows the signed-in user their bookings as tickets, not a placeholder', async () => {
    seedSession();
    window.history.pushState({}, '', '/bookings');

    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'My bookings' })).toBeInTheDocument();
    expect(await screen.findByRole('article', { name: /^Ticket EB-/ })).toBeInTheDocument();
    expect(screen.queryByText(/built in a later step/i)).not.toBeInTheDocument();
  });

  it('sends a signed-out visitor to the login page instead', () => {
    window.history.pushState({}, '', '/bookings');

    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });
});
