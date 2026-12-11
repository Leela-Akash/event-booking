import { render, screen } from '@testing-library/react';
import App from '../src/App';

describe('App shell', () => {
  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('renders the product name as the main heading', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: /event booking/i })).toBeInTheDocument();
  });

  it('serves the style guide in development, with the ticket QR holding the reference only', async () => {
    window.history.pushState({}, '', '/styleguide');

    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: /posters, fare tables/i }),
    ).toBeInTheDocument();
    for (const section of ['Colour', 'Type', 'Buttons', 'Event card', 'Digital ticket']) {
      expect(screen.getByRole('heading', { level: 2, name: section })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('article', { name: /ticket eb-7k3qx9m2d4vht8wa/i })).toHaveLength(2);
  });
});
