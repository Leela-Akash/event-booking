import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { apiUrl, failure } from '../msw/handlers';
import { BACKEND_ERRORS as ERROR, BACKEND_FIELD_MESSAGES as MESSAGE } from '../msw/backendCopy';
import { makeLoginResult, makeUser } from '../msw/factories';
import { server, trackRequests } from '../msw/server';
import { AuthRoutes, UnguardedAuthRoutes } from '../utils/authApp';
import { gate } from '../utils/gate';
import { renderRoutes } from '../utils/renderApp';
import { storedSession } from '../utils/session';

const nameField = () => screen.getByLabelText('Name');
const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Password');
const createAccount = () => screen.getByRole('button', { name: /^create account/i });

type User = ReturnType<typeof renderRoutes>['user'];

const GOOD = { name: 'Meera Iyer', email: 'meera@example.com', password: 'Secret123' };

async function fillIn(user: User, values: Partial<typeof GOOD>) {
  if (values.name !== undefined) await user.type(nameField(), values.name);
  if (values.email !== undefined) await user.type(email(), values.email);
  if (values.password !== undefined) await user.type(password(), values.password);
}

async function submit(user: User, values: Partial<typeof GOOD> = GOOD) {
  await fillIn(user, values);
  await user.click(createAccount());
}

const rule = (text: string) => screen.getByText(text).closest('li')!;

describe('RegisterPage: what is on the page', () => {
  it('has a heading, labelled fields, a button and a way back to log in', () => {
    renderRoutes(<AuthRoutes />, { route: '/register' });

    expect(screen.getByRole('heading', { level: 1, name: 'Register' })).toBeInTheDocument();
    expect(nameField()).toHaveAttribute('autocomplete', 'name');
    expect(email()).toHaveAttribute('type', 'email');
    expect(email()).toHaveAttribute('autocomplete', 'username');
    expect(password()).toHaveAttribute('type', 'password');
    expect(password()).toHaveAttribute('autocomplete', 'new-password');
    expect(createAccount()).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('titles the tab', () => {
    renderRoutes(<AuthRoutes />, { route: '/register' });

    expect(document.title).toBe('Register · Event Booking');
  });

  it('shows and hides the password on request', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await user.click(screen.getByRole('button', { name: 'Show password' }));

    expect(password()).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument();
  });
});

describe('RegisterPage: the password rules, live', () => {
  it('lists the rules, none met on an empty field, in words and not only in colour', () => {
    renderRoutes(<AuthRoutes />, { route: '/register' });

    expect(rule('At least 8 characters')).toHaveTextContent('not met');
    expect(rule('Contains a letter')).toHaveTextContent('not met');
    expect(rule('Contains a digit')).toHaveTextContent('not met');
    expect(rule('At most 72 bytes')).toHaveTextContent(/^At most 72 bytes\s*met$/i);
  });

  it('ticks each rule off as the password earns it', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await user.type(password(), 'abcdefgh');
    expect(rule('At least 8 characters')).toHaveTextContent(/^At least 8 characters\s*met$/);
    expect(rule('At least 8 characters')).not.toHaveTextContent('not met');
    expect(rule('Contains a letter')).not.toHaveTextContent('not met');
    expect(rule('Contains a digit')).toHaveTextContent('not met');

    await user.type(password(), '1');
    expect(rule('Contains a digit')).not.toHaveTextContent('not met');
  });

  it('tells the field about the rules, so a screen reader hears them', () => {
    renderRoutes(<AuthRoutes />, { route: '/register' });

    expect(password()).toHaveAccessibleDescription(/at least 8 characters/i);
  });

  it('fails the byte rule for a password over 72 bytes', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await user.type(password(), `${'a'.repeat(72)}1`);

    expect(rule('At most 72 bytes')).toHaveTextContent('not met');
  });
});

describe('RegisterPage: mistakes caught before anything is sent', () => {
  it('says what the API says for an empty form, marks every field and puts the cursor on the first', async () => {
    const { requests } = trackRequests();
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await user.click(createAccount());

    expect(nameField()).toHaveAccessibleDescription(MESSAGE.nameRequired);
    expect(email()).toHaveAccessibleDescription(MESSAGE.emailInvalid);
    expect(password()).toHaveAccessibleDescription(new RegExp(MESSAGE.passwordTooShort));
    for (const field of [nameField(), email(), password()]) {
      expect(field).toHaveAttribute('aria-invalid', 'true');
    }
    expect(nameField()).toHaveFocus();
    expect(requests).toHaveLength(0);
  });

  it.each([
    ['too short', 'abc12', MESSAGE.passwordTooShort],
    ['without a digit', 'abcdefgh', MESSAGE.passwordNeedsDigit],
    ['without a letter', '12345678', MESSAGE.passwordNeedsLetter],
  ])('refuses a password %s with the API’s message', async (_what, typed, message) => {
    const { requests } = trackRequests();
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user, { ...GOOD, password: typed });

    expect(password()).toHaveAccessibleDescription(new RegExp(message));
    expect(password()).toHaveFocus();
    expect(requests).toHaveLength(0);
  });

  it('refuses a name of only spaces', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user, { ...GOOD, name: '   ' });

    expect(nameField()).toHaveAccessibleDescription(MESSAGE.nameRequired);
    expect(nameField()).toHaveFocus();
  });

  it('takes a message away as soon as the user edits that field', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });
    await user.click(createAccount());

    await user.type(nameField(), 'M');

    expect(nameField()).not.toHaveAttribute('aria-invalid', 'true');
    expect(email()).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('RegisterPage: creating the account', () => {
  it('sends exactly the name, the email and the password, and nothing else, then logs in with them', async () => {
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json({ data: makeLoginResult({ user: makeUser({ name: 'Meera Iyer' }) }) }),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user, {
      name: '  Meera Iyer ',
      email: ' meera@example.com ',
      password: ' Secret123 ',
    });

    await screen.findByRole('heading', { name: 'Events page' });
    expect(requests.map((r) => `${r.method} ${r.url.pathname}`)).toEqual([
      'POST /api/auth/register',
      'POST /api/auth/login',
    ]);
    const registerBody = JSON.parse(await requests[0]!.body()) as Record<string, string>;
    expect(registerBody).toEqual({
      name: 'Meera Iyer',
      email: 'meera@example.com',
      password: ' Secret123 ',
    });
    expect(Object.keys(registerBody).sort()).toEqual(['email', 'name', 'password']);
    expect(JSON.parse(await requests[1]!.body())).toEqual({
      email: 'meera@example.com',
      password: ' Secret123 ',
    });
  });

  it('signs the new user in and, through the guard, lands on the events', async () => {
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user);

    expect(await screen.findByRole('heading', { name: 'Events page' })).toBeInTheDocument();
    expect(screen.getByText('at /events')).toBeInTheDocument();
    expect(storedSession()).not.toBeNull();
  });

  it('does not move the user itself when it succeeds: the guard does that', async () => {
    const { user } = renderRoutes(<UnguardedAuthRoutes />, { route: '/register' });

    await submit(user);

    await vi.waitFor(() => expect(storedSession()).not.toBeNull(), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(screen.getByText('at /register')).toBeInTheDocument();
  });

  it('cannot be submitted twice while the first try is under way', async () => {
    const { requests } = trackRequests();
    const reply = gate();
    server.use(
      http.post(apiUrl('/auth/register'), async () => {
        await reply.opened;
        return HttpResponse.json({ data: { user: makeUser() } }, { status: 201 });
      }),
    );
    const { user } = renderRoutes(<UnguardedAuthRoutes />, { route: '/register' });
    await fillIn(user, GOOD);

    await user.click(createAccount());
    expect(createAccount()).toBeDisabled();
    expect(createAccount()).toHaveAttribute('aria-busy', 'true');
    await user.click(createAccount());
    reply.open();

    await vi.waitFor(() => expect(storedSession()).not.toBeNull(), { timeout: 5000 });
    expect(requests.filter((r) => r.url.pathname === '/api/auth/register')).toHaveLength(1);
  });
});

describe('RegisterPage: a second submit that arrives before the first is answered', () => {
  it('is ignored: pressing Enter twice creates the account once (the disabled button is not what stops it)', async () => {
    const { requests } = trackRequests();
    const reply = gate();
    server.use(
      http.post(apiUrl('/auth/register'), async () => {
        await reply.opened;
        return HttpResponse.json({ data: { user: makeUser() } }, { status: 201 });
      }),
    );
    const { user } = renderRoutes(<UnguardedAuthRoutes />, { route: '/register' });
    await fillIn(user, GOOD);
    const form = createAccount().closest('form')!;

    fireEvent.submit(form);
    fireEvent.submit(form);
    reply.open();

    await vi.waitFor(() => expect(storedSession()).not.toBeNull(), { timeout: 5000 });
    expect(requests.filter((r) => r.url.pathname === '/api/auth/register')).toHaveLength(1);
  });
});

describe('RegisterPage: when creating the account fails', () => {
  it('puts "this email is already registered" on the email field and sends nobody anywhere', async () => {
    const { requests } = trackRequests();
    server.use(
      http.post(apiUrl('/auth/register'), () =>
        failure(409, ERROR.emailTaken.code, ERROR.emailTaken.message),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user);

    await vi.waitFor(() => expect(email()).toHaveAttribute('aria-invalid', 'true'), {
      timeout: 5000,
    });
    expect(email()).toHaveAccessibleDescription(ERROR.emailTaken.message);
    expect(email()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(requests.map((r) => r.url.pathname)).toEqual(['/api/auth/register']);
    expect(storedSession()).toBeNull();
    expect(screen.getByRole('heading', { name: 'Register' })).toBeInTheDocument();
  });

  it('puts each message from the server next to its field, and the cursor on the first field in the form', async () => {
    server.use(
      http.post(apiUrl('/auth/register'), () =>
        failure(400, ERROR.validationFailed.code, ERROR.validationFailed.message, [
          { field: 'password', message: MESSAGE.passwordNeedsLetter },
          { field: 'name', message: MESSAGE.nameTooLong },
        ]),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user);

    await vi.waitFor(() => expect(nameField()).toHaveAttribute('aria-invalid', 'true'), {
      timeout: 5000,
    });
    expect(nameField()).toHaveAccessibleDescription(MESSAGE.nameTooLong);
    expect(password()).toHaveAccessibleDescription(new RegExp(MESSAGE.passwordNeedsLetter));
    expect(email()).not.toHaveAttribute('aria-invalid', 'true');
    expect(nameField()).toHaveFocus();
  });

  it('shows the general message when the server refuses a field the form does not have', async () => {
    server.use(
      http.post(apiUrl('/auth/register'), () =>
        failure(400, ERROR.validationFailed.code, ERROR.validationFailed.message, [
          { field: 'role', message: MESSAGE.unknownField },
        ]),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR.validationFailed.message);
  });

  it.each([
    ['too many attempts', 429, ERROR.rateLimited],
    ['a server failure', 500, ERROR.internal],
  ] as const)(
    'shows %s in the API’s own words and keeps what was typed',
    async (_what, status, entry) => {
      server.use(
        http.post(apiUrl('/auth/register'), () => failure(status, entry.code, entry.message)),
      );
      const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

      await submit(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(entry.message);
      expect(nameField()).toHaveValue(GOOD.name);
      expect(email()).toHaveValue(GOOD.email);
      expect(password()).toHaveValue(GOOD.password);
      expect(createAccount()).toBeEnabled();
    },
  );

  it('puts the cursor in the first field after a failure that is not about a field, so the keyboard user is not left at the top of the page', async () => {
    server.use(
      http.post(apiUrl('/auth/register'), () =>
        failure(500, ERROR.internal.code, ERROR.internal.message),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user);

    await screen.findByRole('alert');
    expect(nameField()).toHaveFocus();
  });

  it('says so, in plain words, when the server cannot be reached', async () => {
    server.use(http.post(apiUrl('/auth/register'), () => HttpResponse.error()));
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not reach the server. Check your connection and try again.',
    );
  });
});

describe('RegisterPage: the account is made but the automatic sign-in fails', () => {
  it('sends the user to log in, saying that the account exists', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        failure(500, ERROR.internal.code, ERROR.internal.message),
      ),
    );
    const { user } = renderRoutes(<AuthRoutes />, { route: '/register' });

    await submit(user);

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByText('at /login')).toBeInTheDocument();
    expect(
      within(screen.getByRole('status')).getByText(
        'Your account was created, but we could not log you in. Please log in.',
      ),
    ).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });
});
