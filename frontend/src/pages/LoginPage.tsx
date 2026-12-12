import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { Alert } from '../components/ui/Alert';
import { AuthCard } from '../components/ui/AuthCard';
import { Button } from '../components/ui/Button';
import { PasswordField } from '../components/ui/PasswordField';
import { TextField } from '../components/ui/TextField';
import { useAuth } from '../context/AuthContext';
import { formErrorsFrom, type FormErrors } from '../lib/formErrors';
import { keepReturnTo } from '../lib/returnTo';
import { useFocusRequest } from '../lib/useFocusRequest';
import { usePageTitle } from '../lib/usePageTitle';
import { validateLogin } from '../lib/validation';

const FIELDS = ['email', 'password'] as const;
type Field = (typeof FIELDS)[number];
const NO_ERRORS: FormErrors<Field> = { form: null, fields: {} };

/**
 * The login form. It never navigates after a login: the guard around this route sees the new
 * session and sends the user on, to the page they were going to or to the events.
 */
export default function LoginPage() {
  usePageTitle('Log in');
  const { login, sessionNotice } = useAuth();
  const location = useLocation();
  const justRegistered = (location.state as { registered?: boolean } | null)?.registered === true;

  const form = useRef<HTMLFormElement>(null);
  const focusField = useFocusRequest(form);
  const inFlight = useRef(false);
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState(NO_ERRORS);
  const [busy, setBusy] = useState(false);

  const edit = (field: Field) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    // A message about a field is out of date the moment the field changes.
    setErrors((current) => {
      if (!current.fields[field]) return current;
      const fields = { ...current.fields };
      delete fields[field];
      return { ...current, fields };
    });
  };

  const show = (next: FormErrors<Field>) => {
    setErrors(next);
    // A failure about a field goes to that field. One about the whole form (wrong password, too
    // many attempts, no connection) has no field, and the button that was pressed is disabled while
    // the request runs, so a browser drops focus to the page: put it where the next try starts with the password.
    const first =
      FIELDS.find((field) => next.fields[field]) ?? (next.form ? 'password' : undefined);
    if (first) focusField(first);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;

    // The API trims an email and never a password; the client sends the same.
    const email = values.email.trim();
    const mistakes = validateLogin({ email, password: values.password });
    if (Object.keys(mistakes).length > 0) {
      show({ form: null, fields: mistakes });
      return;
    }

    inFlight.current = true;
    setErrors(NO_ERRORS);
    setBusy(true);
    try {
      await login(email, values.password);
    } catch (error) {
      show(formErrorsFrom(error, { fields: FIELDS }));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthCard
      eyebrow="Welcome back"
      title="Log in"
      intro="Log in to see what is on and to keep your tickets."
      dye="var(--color-neel)"
      pattern="kolam"
      footer={
        <>
          New here?{' '}
          <Link to="/register" state={keepReturnTo(location.state)}>
            Create an account
          </Link>
        </>
      }
    >
      {/* The newer news first: an account made a moment ago matters more than a session that ended before it. */}
      {justRegistered ? (
        <div className="mt-5">
          <Alert tone="info" icon="check">
            Your account was created, but we could not log you in. Please log in.
          </Alert>
        </div>
      ) : sessionNotice === 'expired' ? (
        <div className="mt-5">
          <Alert tone="info" icon="clock">
            Your session has expired. Please log in again.
          </Alert>
        </div>
      ) : null}

      <form
        ref={form}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="mt-6 grid gap-5"
      >
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          value={values.email}
          onChange={edit('email')}
          error={errors.fields.email}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          value={values.password}
          onChange={edit('password')}
          error={errors.fields.password}
        />
        {errors.form ? <Alert>{errors.form}</Alert> : null}
        <Button type="submit" loading={busy}>
          Log in
        </Button>
      </form>
    </AuthCard>
  );
}
