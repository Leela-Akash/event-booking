import { render, screen, within } from '@testing-library/react';
import App from '../src/App';
import { makeAdmin } from './msw/factories';
import { seedSession } from './utils/session';

// The style guide is a separate chunk, loaded on demand; under a busy test run it needs longer than
// Testing Library's default one second to arrive.
const CHUNK_LOAD = { timeout: 5000 };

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

  it.each([
    ['/login', null, 'Log in · Event Booking'],
    ['/events', 'user', 'Events · Event Booking'],
    ['/admin', 'user', 'No access · Event Booking'],
    ['/no-such-page', null, 'Page not found · Event Booking'],
  ])(
    'titles the tab for %s, so a screen reader and the history list say where you are',
    (path, who, title) => {
      if (who) seedSession();
      window.history.pushState({}, '', path);

      render(<App />);

      expect(document.title).toBe(title);
    },
  );

  it('never describes the ticket as an entry pass, and labels the stub with the booking reference', async () => {
    window.history.pushState({}, '', '/styleguide');

    render(<App />);

    await screen.findByRole('heading', { level: 1, name: /posters, fare tables/i }, CHUNK_LOAD);
    expect(screen.queryByText(/scan|entry|admit/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Booking ref')).toHaveLength(1);
  });

  it('keeps the booking reference on a cancelled ticket and marks the QR as void', async () => {
    window.history.pushState({}, '', '/styleguide');

    render(<App />);

    const cancelled = await screen.findByRole(
      'article',
      { name: /ticket eb-7k3qx9m2d4vht8wa, cancelled/i },
      CHUNK_LOAD,
    );
    expect(within(cancelled).getByText('EB-7K3QX9M2D4VHT8WA')).toBeInTheDocument();
    expect(within(cancelled).getByText('Void')).toBeInTheDocument();
  });

  it('serves the style guide in development, with the ticket QR holding the reference only', async () => {
    window.history.pushState({}, '', '/styleguide');

    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: /posters, fare tables/i }, CHUNK_LOAD),
    ).toBeInTheDocument();
    for (const section of ['Colour', 'Type', 'Buttons', 'Event card', 'Digital ticket']) {
      expect(screen.getByRole('heading', { level: 2, name: section })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('article', { name: /ticket eb-7k3qx9m2d4vht8wa/i })).toHaveLength(2);
  });
});
