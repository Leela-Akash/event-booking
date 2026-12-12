import { render, screen } from '@testing-library/react';
import App from '../src/App';
import { makeAdmin } from './msw/factories';
import { seedSession } from './utils/session';

describe('App: the admin route', () => {
  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('shows an administrator the events table, not a placeholder', async () => {
    seedSession({ user: makeAdmin() });
    window.history.pushState({}, '', '/admin');

    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'Admin' })).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'All events' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New event' })).toBeInTheDocument();
    expect(screen.queryByText(/built in a later step/i)).not.toBeInTheDocument();
  });
});
