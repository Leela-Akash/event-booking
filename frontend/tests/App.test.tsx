import { render, screen } from '@testing-library/react';
import App from '../src/App';
import { makeAdmin } from './msw/factories';
import { seedSession } from './utils/session';

describe('App', () => {
  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('sends a signed-out visitor from the front door to the login page', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });

  it('sends a signed-in user from the front door to the events', () => {
    seedSession();

    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'Events' })).toBeInTheDocument();
  });

  it('keeps a signed-in regular user out of the admin page, with an explanation', () => {
    seedSession();
    window.history.pushState({}, '', '/admin');

    render(<App />);

    expect(
      screen.getByRole('heading', { level: 1, name: /don.t have access/i }),
    ).toBeInTheDocument();
  });

  it('lets an administrator in, and shows the admin link', () => {
    seedSession({ user: makeAdmin() });
    window.history.pushState({}, '', '/admin');

    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });

  it('says so for an address that does not exist', () => {
    window.history.pushState({}, '', '/no-such-page');

    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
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
