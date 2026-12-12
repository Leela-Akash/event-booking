import { fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { apiUrl, failure, unauthorized } from '../msw/handlers';
import { BACKEND_ERRORS as ERROR, BACKEND_FIELD_MESSAGES as MESSAGE } from '../msw/backendCopy';
import { makeLoginResult, makeUser } from '../msw/factories';
import { server, trackRequests } from '../msw/server';
import { AuthRoutes, UnguardedAuthRoutes } from '../utils/authApp';
import { gate } from '../utils/gate';
import { renderRoutes } from '../utils/renderApp';
import { seedSession, storedSession } from '../utils/session';

const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Password');
const logIn = () => screen.getByRole('button', { name: /^log in/i });

type User = ReturnType<typeof renderRoutes>['user'];

async function fillIn(user: User, values: { email?: string; password?: string }) {
  if (values.email !== undefined) await user.type(email(), values.email);
  if (values.password !== undefined) await user.type(password(), values.password);
}

async function submit(user: User, values = { email: 'asha@example.com', password: 'Secret123' }) {
  await fillIn(user, values);
  await user.click(logIn());
}

describe('LoginPage: what is on the page', () => {
  it('has a heading, labelled fields, a log in button and a way to the register page', () => {
    renderRoutes(<AuthRoutes />, { route: '/login' });

    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(email()).toHaveAttribute('type', 'email');
    expect(email()).toHaveAttribute('autocomplete', 'username');
    expect(password()).toHaveAttribute('type', 'password');
    expect(password()).toHaveAttribute('autocomplete', 'current-password');
    expect(logIn()).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
  });

  it('titles the tab', () => {
    renderRoutes(<AuthRoutes />, { route: '/login' });

    expect(document.title).toBe('Log in · Event Booking');
  });

  it('shows and hides the password on request, without losing what was typed', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });
    await user.type(password(), 'Secret123');

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password()).toHaveAttribute('type', 'text');
    expect(password()).toHaveValue('Secret123');
    // The name changes with the state, so it must not also be a pressed-state toggle: a screen
    // reader would say "Hide password, pressed", which reads as the opposite of what is true.
    expect(screen.getByRole('button', { name: 'Hide password' })).not.toHaveAttribute(
      'aria-pressed',
    );

    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password()).toHaveAttribute('type', 'password');
  });

  it('shows no message and no notice on a fresh visit', () => {
    renderRoutes(<AuthRoutes />, { route: '/login' });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('LoginPage: mistakes caught before anything is sent', () => {
  it('says what the API says for an empty form, marks both fields and puts the cursor on the first', async () => {
    const { requests } = trackRequests();
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });

    await user.click(logIn());

    expect(email()).toHaveAttribute('aria-invalid', 'true');
    expect(email()).toHaveAccessibleDescription(MESSAGE.emailInvalid);
    expect(password()).toHaveAttribute('aria-invalid', 'true');
    expect(password()).toHaveAccessibleDescription(MESSAGE.passwordRequired);
    expect(email()).toHaveFocus();
    expect(requests).toHaveLength(0);
  });

  it('puts the cursor on the password when only that is missing', async () => {
    const { requests } = trackRequests();
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });

    await fillIn(user, { email: 'asha@example.com' });
    await user.click(logIn());

    expect(email()).not.toHaveAttribute('aria-invalid', 'true');
    expect(password()).toHaveAccessibleDescription(MESSAGE.passwordRequired);
    expect(password()).toHaveFocus();
    expect(requests).toHaveLength(0);
  });

  it('has a polite live region waiting in each field, so a message that appears while the cursor is already there is still read out', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });
    const slots = [email(), password()].map((field) => {
      const slot = field.closest('.field')!.querySelector('[aria-live="polite"]');
      expect(slot).toBeInTheDocument();
      expect(slot).toBeEmptyDOMElement();
      return slot!;
    });

    // Enter from the email field: the cursor is already in the field that gets the message.
    await user.type(email(), 'not-an-email{Enter}');

    // The same node, now holding the message: a region added together with its text is not announced.
    expect(slots[0]).toBeInTheDocument();
    expect(slots[0]).toHaveTextContent(MESSAGE.emailInvalid);
    expect(slots[1]).toBeInTheDocument();
    expect(slots[1]).toHaveTextContent(MESSAGE.passwordRequired);
    expect(email()).toHaveAccessibleDescription(MESSAGE.emailInvalid);
  });

  it('takes a message away as soon as the user edits that field', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });
    await user.click(logIn());
    expect(email()).toHaveAttribute('aria-invalid', 'true');

    await user.type(email(), 'a');

    expect(email()).not.toHaveAttribute('aria-invalid', 'true');
    expect(password()).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('LoginPage: logging in', () => {
  it('sends the email without the spaces around it and the password exactly as typed', async () => {
    const { requests } = trackRequests();
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });

    await submit(user, { email: '  asha@example.com ', password: ' Secret 123 ' });

    await screen.findByRole('heading', { name: 'Events page' });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url.pathname).toBe('/api/auth/login');
    expect(JSON.parse(await requests[0]!.body())).toEqual({
      email: 'asha@example.com',
      password: ' Secret 123 ',
    });
  });

  it('still logs in an email typed with spaces and capitals, as the backend trims and lowercases it', async () => {
    // The fake login does what the backend does (AuthService: email.trim().toLowerCase()) and
    // knows only the account akash@example.com, so this passes only if the page really lets
    // " Akash@Example.COM " through and ends up logged in, whatever the page sends exactly.
    let received: { email: string; password: string } | undefined;
    server.use(
      http.post(apiUrl('/auth/login'), async ({ request }) => {
        received = (await request.json()) as { email: string; password: string };
        if (received.email.trim().toLowerCase() !== 'akash@example.com') {
          return failure(401, ERROR.invalidCredentials.code, ERROR.invalidCredentials.message);
        }
        return HttpResponse.json({
          data: makeLoginResult({ token: 'fresh-token', user: makeUser({ name: 'Akash' }) }),
        });
      }),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });

    await submit(user, { email: ' Akash@Example.COM ', password: 'Secret123' });

    await screen.findByRole('heading', { name: 'Events page' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(storedSession()).toMatchObject({ token: 'fresh-token' });
    expect(received?.password).toBe('Secret123');
  });

  it('signs in and, through the guard, lands on the events', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json({
          data: makeLoginResult({ token: 'fresh-token', user: makeUser({ name: 'Asha Rao' }) }),
        }),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });

    await submit(user);

    expect(await screen.findByRole('heading', { name: 'Events page' })).toBeInTheDocument();
    expect(screen.getByText('at /events')).toBeInTheDocument();
    expect(storedSession()).toMatchObject({ token: 'fresh-token', user: { name: 'Asha Rao' } });
  });

  it('goes back to the page the visitor was trying to reach', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/bookings' });
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();

    await submit(user);

    expect(await screen.findByRole('heading', { name: 'Bookings page' })).toBeInTheDocument();
    expect(screen.getByText('at /bookings')).toBeInTheDocument();
  });

  it('does not move the user itself: sending them on is the guard’s job', async () => {
    const { user } = renderRoutes(<UnguardedAuthRoutes />, { route: '/login' });

    await submit(user);

    await vi.waitFor(() => expect(storedSession()).not.toBeNull(), { timeout: 5000 });
    // Give a page that did decide to move itself the time to do it.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(screen.getByText('at /login')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Events page' })).not.toBeInTheDocument();
  });

  it('cannot be submitted twice while the first try is under way', async () => {
    const { requests } = trackRequests();
    const reply = gate();
    server.use(
      http.post(apiUrl('/auth/login'), async () => {
        await reply.opened;
        return HttpResponse.json({ data: makeLoginResult() });
      }),
    );
    const { user } = renderRoutes(<UnguardedAuthRoutes />, { route: '/login' });
    await fillIn(user, { email: 'asha@example.com', password: 'Secret123' });

    await user.click(logIn());
    expect(logIn()).toBeDisabled();
    expect(logIn()).toHaveAttribute('aria-busy', 'true');
    await user.click(logIn());
    reply.open();

    await vi.waitFor(() => expect(storedSession()).not.toBeNull(), { timeout: 5000 });
    expect(requests).toHaveLength(1);
  });
});

describe('LoginPage: a second submit that arrives before the first is answered', () => {
  it('is ignored: pressing Enter twice sends one request (the disabled button is not what stops it)', async () => {
    const { requests } = trackRequests();
    const reply = gate();
    server.use(
      http.post(apiUrl('/auth/login'), async () => {
        await reply.opened;
        return HttpResponse.json({ data: makeLoginResult() });
      }),
    );
    const { user } = renderRoutes(<UnguardedAuthRoutes />, { route: '/login' });
    await fillIn(user, { email: 'asha@example.com', password: 'Secret123' });
    const form = logIn().closest('form')!;

    // Submitted straight at the form, twice, as two quick presses of Enter would: no button is clicked.
    fireEvent.submit(form);
    fireEvent.submit(form);
    reply.open();

    await vi.waitFor(() => expect(storedSession()).not.toBeNull(), { timeout: 5000 });
    expect(requests).toHaveLength(1);
  });
});

describe('LoginPage: when logging in fails', () => {
  async function failWith(status: number, entry: { code: string; message: string }) {
    server.use(http.post(apiUrl('/auth/login'), () => failure(status, entry.code, entry.message)));
    const rendered = renderRoutes(<AuthRoutes />, { route: '/login' });
    await submit(rendered.user);
    return rendered;
  }

  it.each([
    ['a wrong email or password', 401, ERROR.invalidCredentials],
    ['too many attempts', 429, ERROR.rateLimited],
    ['a server failure', 500, ERROR.internal],
  ] as const)('shows %s in the API’s own words, as an alert', async (_what, status, entry) => {
    await failWith(status, entry);

    expect(await screen.findByRole('alert')).toHaveTextContent(entry.message);
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('puts the cursor back in the password field, so the keyboard user is not left at the top of the page', async () => {
    // The button the user pressed is disabled while the request runs; a browser then drops focus
    // to the page. A failure with no field of its own moves it to where the next try starts.
    await failWith(401, ERROR.invalidCredentials);

    await screen.findByRole('alert');
    expect(password()).toHaveFocus();
  });

  it('does not call a wrong password an expired session', async () => {
    await failWith(401, ERROR.invalidCredentials);

    await screen.findByRole('alert');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText(/expired/i)).not.toBeInTheDocument();
  });

  it('keeps what was typed and lets the user try again', async () => {
    const { user } = await failWith(429, ERROR.rateLimited);
    await screen.findByRole('alert');

    expect(email()).toHaveValue('asha@example.com');
    expect(password()).toHaveValue('Secret123');
    expect(logIn()).toBeEnabled();

    server.use(
      http.post(apiUrl('/auth/login'), () => HttpResponse.json({ data: makeLoginResult() })),
    );
    await user.click(logIn());

    expect(await screen.findByRole('heading', { name: 'Events page' })).toBeInTheDocument();
  });

  it('removes the alert when the user submits again', async () => {
    const { user } = await failWith(401, ERROR.invalidCredentials);
    await screen.findByRole('alert');
    const reply = gate();
    server.use(
      http.post(apiUrl('/auth/login'), async () => {
        await reply.opened;
        return failure(401, ERROR.invalidCredentials.code, ERROR.invalidCredentials.message);
      }),
    );

    await user.click(logIn());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    reply.open();
    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR.invalidCredentials.message);
  });

  it('says so, in plain words, when the server cannot be reached', async () => {
    server.use(http.post(apiUrl('/auth/login'), () => HttpResponse.error()));
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not reach the server. Check your connection and try again.',
    );
  });

  it('puts a message the server gives for a field next to that field', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        failure(400, ERROR.validationFailed.code, ERROR.validationFailed.message, [
          { field: 'email', message: MESSAGE.emailInvalid },
        ]),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });

    await submit(user, { email: 'asha@example.com', password: 'Secret123' });

    await vi.waitFor(() => expect(email()).toHaveAttribute('aria-invalid', 'true'), {
      timeout: 5000,
    });
    expect(email()).toHaveAccessibleDescription(MESSAGE.emailInvalid);
    expect(email()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the general message when the server complains about something the form does not have', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        failure(400, ERROR.validationFailed.code, ERROR.validationFailed.message, [
          { field: 'role', message: MESSAGE.unknownField },
        ]),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/login' });

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR.validationFailed.message);
  });
});

describe('LoginPage: notices from before', () => {
  it('tells a visitor whose session ended on its own why they are here', async () => {
    server.use(http.get(apiUrl('/bookings/me'), () => unauthorized()));
    seedSession();
    const { user } = renderRoutes(<AuthRoutes />, { route: '/events' });

    await user.click(screen.getByRole('button', { name: 'load bookings' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your session has expired. Please log in again.',
    );
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('says the account was made, not that the session expired, when someone whose session ended registers and the sign-in after it fails', async () => {
    server.use(
      http.get(apiUrl('/bookings/me'), () => unauthorized()),
      http.post(apiUrl('/auth/login'), () =>
        failure(500, ERROR.internal.code, ERROR.internal.message),
      ),
    );
    seedSession();
    const { user } = renderRoutes(<AuthRoutes />, { route: '/events' });
    await user.click(screen.getByRole('button', { name: 'load bookings' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Your session has expired');

    await user.click(screen.getByRole('link', { name: 'Create an account' }));
    await user.type(screen.getByLabelText('Name'), 'Meera Iyer');
    await user.type(screen.getByLabelText('Email'), 'meera@example.com');
    await user.type(screen.getByLabelText('Password'), 'Secret123');
    await user.click(screen.getByRole('button', { name: /^create account/i }));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your account was created, but we could not log you in. Please log in.',
    );
    expect(screen.queryByText(/expired/i)).not.toBeInTheDocument();
  });

  it('says the account was made when the user is sent here after registering', () => {
    renderRoutes(<AuthRoutes />, { route: { pathname: '/login', state: { registered: true } } });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Your account was created, but we could not log you in. Please log in.',
    );
  });
});

describe('LoginPage: switching to the other form does not forget where the visitor was going', () => {
  async function fillRegister(user: User) {
    await user.type(screen.getByLabelText('Name'), 'Meera Iyer');
    await user.type(screen.getByLabelText('Email'), 'meera@example.com');
    await user.type(screen.getByLabelText('Password'), 'Secret123');
    await user.click(screen.getByRole('button', { name: /^create account/i }));
  }

  async function sentToLoginFrom(route: string) {
    const rendered = renderRoutes(<AuthRoutes />, { route });
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    return rendered;
  }

  it('lands on the page they were going to after they register instead of logging in', async () => {
    const { user } = await sentToLoginFrom('/bookings');

    await user.click(screen.getByRole('link', { name: 'Create an account' }));
    await fillRegister(user);

    expect(await screen.findByRole('heading', { name: 'Bookings page' })).toBeInTheDocument();
    expect(screen.getByText('at /bookings')).toBeInTheDocument();
  });

  it('lands there too after going to register and back to log in', async () => {
    const { user } = await sentToLoginFrom('/bookings');

    await user.click(screen.getByRole('link', { name: 'Create an account' }));
    await user.click(screen.getByRole('link', { name: 'Log in' }));
    await submit(user);

    expect(await screen.findByRole('heading', { name: 'Bookings page' })).toBeInTheDocument();
  });

  it('still lands there when the sign-in right after registering failed and they log in by hand', async () => {
    const { user } = await sentToLoginFrom('/bookings');
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        failure(500, ERROR.internal.code, ERROR.internal.message),
      ),
    );

    await user.click(screen.getByRole('link', { name: 'Create an account' }));
    await fillRegister(user);
    expect(await screen.findByRole('status')).toHaveTextContent('Your account was created');
    server.use(
      http.post(apiUrl('/auth/login'), () => HttpResponse.json({ data: makeLoginResult() })),
    );
    await submit(user, { email: 'meera@example.com', password: 'Secret123' });

    expect(await screen.findByRole('heading', { name: 'Bookings page' })).toBeInTheDocument();
  });
});
