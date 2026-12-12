import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { http, HttpResponse } from 'msw';
import { AuthProvider, useAuth } from '../../src/context/AuthContext';
import type { ApiError } from '../../src/services/apiError';
import { apiUrl, failure } from '../msw/handlers';
import { BACKEND_ERRORS as ERROR } from '../msw/backendCopy';
import { makeLoginResult, makeUser } from '../msw/factories';
import { server, trackRequests } from '../msw/server';
import { storedSession } from '../utils/session';

const NEW_ACCOUNT = { name: 'Meera Iyer', email: 'meera@example.com', password: 'Secret123' };

function Probe() {
  const auth = useAuth();
  const [outcome, setOutcome] = useState('not tried');
  return (
    <div>
      <p>{auth.user ? `signed in as ${auth.user.name}` : 'anonymous'}</p>
      <p>{`outcome: ${outcome}`}</p>
      <button
        onClick={() =>
          auth
            .register(NEW_ACCOUNT)
            .then((result) => setOutcome(result.loggedIn ? 'logged in' : 'created, not logged in'))
            .catch((error: ApiError) => setOutcome(`failed: ${error.code}`))
        }
      >
        register
      </button>
    </div>
  );
}

const renderProbe = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );

async function recorded(requests: ReturnType<typeof trackRequests>['requests']) {
  return Promise.all(
    requests.map(async (r) => ({
      path: r.url.pathname,
      body: JSON.parse((await r.body()) || 'null'),
    })),
  );
}

describe('AuthContext.register', () => {
  it('creates the account, then signs in with the same email and password', async () => {
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json({ data: makeLoginResult({ user: makeUser({ name: 'Meera Iyer' }) }) }),
      ),
    );
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'register' }));

    expect(await screen.findByText('outcome: logged in')).toBeInTheDocument();
    expect(screen.getByText('signed in as Meera Iyer')).toBeInTheDocument();
    expect(await recorded(requests)).toEqual([
      { path: '/api/auth/register', body: NEW_ACCOUNT },
      {
        path: '/api/auth/login',
        body: { email: NEW_ACCOUNT.email, password: NEW_ACCOUNT.password },
      },
    ]);
    expect(storedSession()).not.toBeNull();
  });

  it('still signs in when the server created the account but its reply is not the shape we expected', async () => {
    // The account exists the moment the server answers 201. Calling that a failure would send
    // the user back to a form whose retry says "already registered".
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/auth/register'), () => HttpResponse.json({ data: {} }, { status: 201 })),
    );
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json({ data: makeLoginResult({ user: makeUser({ name: 'Meera Iyer' }) }) }),
      ),
    );
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'register' }));

    expect(await screen.findByText('outcome: logged in')).toBeInTheDocument();
    expect(requests.map((r) => r.url.pathname)).toEqual(['/api/auth/register', '/api/auth/login']);
  });

  it('says the account exists but nobody is signed in when the sign-in that follows fails', async () => {
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        failure(500, ERROR.internal.code, ERROR.internal.message),
      ),
    );
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'register' }));

    expect(await screen.findByText('outcome: created, not logged in')).toBeInTheDocument();
    expect(requests.map((r) => r.url.pathname)).toEqual(['/api/auth/register', '/api/auth/login']);
    expect(screen.getByText('anonymous')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('rejects, and does not try to sign in, when the account cannot be created', async () => {
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/auth/register'), () =>
        failure(409, ERROR.emailTaken.code, ERROR.emailTaken.message),
      ),
    );
    renderProbe();

    await userEvent.setup().click(screen.getByRole('button', { name: 'register' }));

    expect(
      await screen.findByText('outcome: failed: EMAIL_ALREADY_REGISTERED'),
    ).toBeInTheDocument();
    expect(requests.map((r) => r.url.pathname)).toEqual(['/api/auth/register']);
    expect(screen.getByText('anonymous')).toBeInTheDocument();
  });
});
